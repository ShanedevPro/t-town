from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]

TILE = 32
MAP_TILES = 40
MAP_PX = TILE * MAP_TILES
TILESET_ROWS = MAP_TILES + 1
COLLISION_GID = MAP_TILES * MAP_TILES + 1
BLOCKED_FRACTION_THRESHOLD = 0.08

SOURCE_NAMES = {
    "base": "full-image.png",
    "block": "block.png",
}


@dataclass(frozen=True)
class CampusMapConfig:
    campus: str
    source_dir: Path
    asset_dir: Path
    clean_tileset: Path
    review_tileset: Path
    collision_preview: Path
    normal_tmj: Path
    review_tmj: Path
    game_js: Path
    tileset_url: str
    tileset_tiled_path: str
    review_tileset_tiled_path: str
    tileset_name: str
    map_version: str


def campus_config(campus: str, version: str = "v1") -> CampusMapConfig:
    configs = {
        ("thu", "v1"): CampusMapConfig(
            campus="thu",
            source_dir=ROOT / "docs" / "map-assets" / "tsinghua" / "source",
            asset_dir=ROOT / "public" / "assets" / "tsinghua",
            clean_tileset=ROOT / "public" / "assets" / "tsinghua" / "tsinghua_core_tileset.png",
            review_tileset=ROOT / "public" / "assets" / "tsinghua" / "tsinghua_core_tileset_review.png",
            collision_preview=ROOT / "public" / "assets" / "tsinghua" / "tsinghua_collision_preview.png",
            normal_tmj=ROOT / "data" / "tsinghua_core_map_v1.tmj",
            review_tmj=ROOT / "data" / "tsinghua_core_map_v1_review.tmj",
            game_js=ROOT / "data" / "tsinghua_core_map_v1.js",
            tileset_url="/ai-town/assets/tsinghua/tsinghua_core_tileset.png",
            tileset_tiled_path="../public/assets/tsinghua/tsinghua_core_tileset.png",
            review_tileset_tiled_path="../public/assets/tsinghua/tsinghua_core_tileset_review.png",
            tileset_name="tsinghua_core_tileset",
            map_version="tsinghua_core_map_v1",
        ),
        ("pku", "v1"): CampusMapConfig(
            campus="pku",
            source_dir=ROOT / "docs" / "map-assets" / "pku" / "source",
            asset_dir=ROOT / "public" / "assets" / "pku",
            clean_tileset=ROOT / "public" / "assets" / "pku" / "pku_core_tileset.png",
            review_tileset=ROOT / "public" / "assets" / "pku" / "pku_core_tileset_review.png",
            collision_preview=ROOT / "public" / "assets" / "pku" / "pku_collision_preview.png",
            normal_tmj=ROOT / "data" / "pku_core_map_v1.tmj",
            review_tmj=ROOT / "data" / "pku_core_map_v1_review.tmj",
            game_js=ROOT / "data" / "pku_core_map_v1.js",
            tileset_url="/ai-town/assets/pku/pku_core_tileset.png",
            tileset_tiled_path="../public/assets/pku/pku_core_tileset.png",
            review_tileset_tiled_path="../public/assets/pku/pku_core_tileset_review.png",
            tileset_name="pku_core_tileset",
            map_version="pku_core_map_v1",
        ),
        ("pku", "v2"): CampusMapConfig(
            campus="pku",
            source_dir=ROOT / "docs" / "map-assets" / "pku" / "v2" / "source",
            asset_dir=ROOT / "public" / "assets" / "pku" / "v2",
            clean_tileset=ROOT / "public" / "assets" / "pku" / "v2" / "pku_core_tileset.png",
            review_tileset=ROOT
            / "public"
            / "assets"
            / "pku"
            / "v2"
            / "pku_core_tileset_review.png",
            collision_preview=ROOT
            / "public"
            / "assets"
            / "pku"
            / "v2"
            / "pku_collision_preview.png",
            normal_tmj=ROOT / "data" / "pku_core_map_v2.tmj",
            review_tmj=ROOT / "data" / "pku_core_map_v2_review.tmj",
            game_js=ROOT / "data" / "pku_core_map_v2.js",
            tileset_url="/ai-town/assets/pku/v2/pku_core_tileset.png",
            tileset_tiled_path="../public/assets/pku/v2/pku_core_tileset.png",
            review_tileset_tiled_path="../public/assets/pku/v2/pku_core_tileset_review.png",
            tileset_name="pku_core_tileset_v2",
            map_version="pku_core_map_v2",
        ),
    }
    try:
        return configs[(campus, version)]
    except KeyError as error:
        supported = [f"{campus_id}:{map_version}" for campus_id, map_version in sorted(configs)]
        raise ValueError(
            f"Unsupported campus/version {campus!r}:{version!r}; choose one of {supported}",
        ) from error


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Rebuild a campus map from a full base image and a block layer.",
    )
    parser.add_argument(
        "--campus",
        choices=["thu", "pku"],
        default="thu",
        help="Campus map pack to generate.",
    )
    parser.add_argument(
        "--version",
        choices=["v1", "v2"],
        default="v1",
        help="Versioned campus map target. PKU supports v1 and v2; THU currently supports v1.",
    )
    parser.add_argument(
        "--source-dir",
        type=Path,
        default=None,
        help="Override folder containing full-image.png and block.png.",
    )
    return parser.parse_args()


def load_source(source_dir: Path, key: str) -> Image.Image:
    path = source_dir / SOURCE_NAMES[key]
    if not path.exists():
        raise FileNotFoundError(f"Missing {key} source image: {path}")
    return Image.open(path).convert("RGBA")


def normalize_map_image(image: Image.Image, resample: int = Image.Resampling.NEAREST) -> Image.Image:
    if image.size == (MAP_PX, MAP_PX):
        return image.copy()
    return image.resize((MAP_PX, MAP_PX), resample)


def is_walkable_marker(r: int, g: int, b: int, alpha: int) -> bool:
    if alpha == 0:
        return True
    return r >= 180 and b >= 120 and g <= 130 and r - g >= 70 and b - g >= 45


def clean_block_layer(block_image: Image.Image) -> Image.Image:
    cleaned = normalize_map_image(block_image)
    pixels = []
    for r, g, b, alpha in cleaned.getdata():
        if is_walkable_marker(r, g, b, alpha):
            pixels.append((0, 0, 0, 0))
        else:
            pixels.append((0, 0, 0, 255))
    cleaned.putdata(pixels)
    return cleaned


def create_tileset(config: CampusMapConfig, base_image: Image.Image) -> None:
    normalized = normalize_map_image(base_image, Image.Resampling.LANCZOS)
    tileset = Image.new("RGBA", (MAP_PX, TILE * TILESET_ROWS), (0, 0, 0, 0))
    tileset.alpha_composite(normalized, (0, 0))
    tileset.save(config.clean_tileset)


def build_collision(block_layer: Image.Image) -> list[list[bool]]:
    blocked = [[False for _ in range(MAP_TILES)] for _ in range(MAP_TILES)]
    for y in range(MAP_TILES):
        for x in range(MAP_TILES):
            crop = block_layer.crop((x * TILE, y * TILE, (x + 1) * TILE, (y + 1) * TILE))
            pixels = list(crop.getdata())
            opaque_fraction = sum(1 for *_, alpha in pixels if alpha > 0) / len(pixels)
            blocked[y][x] = opaque_fraction >= BLOCKED_FRACTION_THRESHOLD
    return blocked


def create_review_tileset(config: CampusMapConfig) -> None:
    image = Image.open(config.clean_tileset).convert("RGBA")
    draw = ImageDraw.Draw(image)
    draw.rectangle(
        (0, MAP_PX, TILE - 1, MAP_PX + TILE - 1),
        fill=(255, 0, 0, 180),
        outline=(190, 0, 0, 255),
    )
    image.save(config.review_tileset)


def write_preview(config: CampusMapConfig, reference: Image.Image, blocked: list[list[bool]]) -> None:
    preview = normalize_map_image(reference, Image.Resampling.LANCZOS)
    overlay = Image.new("RGBA", preview.size, (0, 0, 0, 0))
    red = Image.new("RGBA", (TILE, TILE), (255, 0, 0, 112))
    for y, row in enumerate(blocked):
        for x, is_blocked in enumerate(row):
            if is_blocked:
                overlay.alpha_composite(red, (x * TILE, y * TILE))
    preview.alpha_composite(overlay)
    preview.save(config.collision_preview)


def base_tmj(config: CampusMapConfig) -> dict:
    bg_data = [y * MAP_TILES + x + 1 for y in range(MAP_TILES) for x in range(MAP_TILES)]
    return {
        "compressionlevel": -1,
        "height": MAP_TILES,
        "infinite": False,
        "layers": [
            {
                "data": bg_data,
                "height": MAP_TILES,
                "id": 1,
                "name": "bgtiles",
                "opacity": 1,
                "type": "tilelayer",
                "visible": True,
                "width": MAP_TILES,
                "x": 0,
                "y": 0,
            },
            {
                "data": [0] * (MAP_TILES * MAP_TILES),
                "height": MAP_TILES,
                "id": 2,
                "name": "objmap",
                "opacity": 1,
                "type": "tilelayer",
                "visible": True,
                "width": MAP_TILES,
                "x": 0,
                "y": 0,
            },
        ],
        "nextlayerid": 3,
        "nextobjectid": 1,
        "orientation": "orthogonal",
        "renderorder": "right-down",
        "tiledversion": "1.11.2",
        "tileheight": TILE,
        "tilewidth": TILE,
        "tilesets": [
            {
                "columns": MAP_TILES,
                "firstgid": 1,
                "image": config.tileset_tiled_path,
                "imageheight": TILE * TILESET_ROWS,
                "imagewidth": MAP_PX,
                "margin": 0,
                "name": config.tileset_name,
                "spacing": 0,
                "tilecount": MAP_TILES * TILESET_ROWS,
                "tileheight": TILE,
                "tilewidth": TILE,
            }
        ],
        "type": "map",
        "version": "1.10",
        "width": MAP_TILES,
    }


def write_tmj_pair(config: CampusMapConfig, blocked: list[list[bool]]) -> None:
    tiled_map = base_tmj(config)
    obj_data = [
        COLLISION_GID if blocked[y][x] else 0
        for y in range(MAP_TILES)
        for x in range(MAP_TILES)
    ]
    for layer in tiled_map["layers"]:
        if layer["name"] == "objmap":
            layer["data"] = obj_data
    config.normal_tmj.write_text(json.dumps(tiled_map, indent=2) + "\n", encoding="utf-8")

    review = json.loads(json.dumps(tiled_map))
    review["tilesets"][0]["image"] = config.review_tileset_tiled_path
    config.review_tmj.write_text(json.dumps(review, indent=2) + "\n", encoding="utf-8")


def convert_layer_data(layer_data: list[int], width: int, height: int) -> list[list[list[int]]]:
    converted: list[list[int]] = []
    for x in range(width):
        column: list[int] = []
        for y in range(height):
            column.append(layer_data[y * width + x] - 1)
        converted.append(column)
    return [converted]


def write_game_js(config: CampusMapConfig) -> None:
    tiled_map = json.loads(config.normal_tmj.read_text(encoding="utf-8"))
    lines = [
        "// Map generated by scripts/build_campus_map_pack.py",
        "",
        f'export const tilesetpath = "{config.tileset_url}";',
        f"export const tiledim = {tiled_map['tilewidth']};",
        f"export const screenxtiles = {tiled_map['width']};",
        f"export const screenytiles = {tiled_map['height']};",
        f"export const tilesetpxw = {MAP_PX};",
        f"export const tilesetpxh = {TILE * TILESET_ROWS};",
        "",
    ]
    for layer in tiled_map["layers"]:
        converted = convert_layer_data(layer["data"], layer["width"], layer["height"])
        lines.append(f"export const {layer['name']} = {json.dumps(converted)};")
    lines.extend(
        [
            "export const animatedsprites = [",
            "",
            "];",
            f"export const mapwidth = {tiled_map['width']};",
            f"export const mapheight = {tiled_map['height']};",
            "",
        ]
    )
    config.game_js.write_text("\n".join(lines), encoding="utf-8")


def build_map_pack(config: CampusMapConfig, source_dir: Path) -> None:
    config.asset_dir.mkdir(parents=True, exist_ok=True)
    base_image = load_source(source_dir, "base")
    block = load_source(source_dir, "block")

    create_tileset(config, base_image)
    block_layer = clean_block_layer(block)
    blocked = build_collision(block_layer)
    create_review_tileset(config)
    write_preview(config, base_image, blocked)
    write_tmj_pair(config, blocked)
    write_game_js(config)

    blocked_count = sum(1 for row in blocked for value in row if value)
    print(f"campus={config.campus}")
    print(f"source_dir={source_dir}")
    print(f"map_version={config.map_version}")
    print(f"blocked_tiles={blocked_count}")
    print(f"wrote={config.clean_tileset.relative_to(ROOT)}")
    print(f"wrote={config.normal_tmj.relative_to(ROOT)}")
    print(f"wrote={config.review_tmj.relative_to(ROOT)}")
    print(f"wrote={config.game_js.relative_to(ROOT)}")
    print(f"wrote={config.collision_preview.relative_to(ROOT)}")


def main() -> None:
    args = parse_args()
    config = campus_config(args.campus, args.version)
    build_map_pack(config, args.source_dir or config.source_dir)


if __name__ == "__main__":
    main()
