# Asset credits and redistribution inventory

The root MIT notice covers project code. Asset-specific terms below take precedence for their files;
an asset appearing in a repository does not by itself establish its underlying rights. Preserve the
original AI Town copyright and permission notice in `LICENSE`.

## Entrance photograph adaptations

The six Auditorium/lawn/reveal WebP derivatives listed in
[entrance credits](../public/assets/entry-intro/v1/CREDITS.md) adapt Soramimi's 2015 photograph.
They are **CC BY-SA 4.0**, with source, photographer, modifications and license links retained in
that file. Do not relabel them as MIT. The unrelated fictional classroom and project egg artwork are
outside that photograph's license scope.

## AI Town foundation and upstream artwork

[AI Town](https://github.com/a16z-infra/ai-town) supplies the MIT application/simulation foundation.
Its [original credits](https://github.com/a16z-infra/ai-town#stack) identify the following external
art sources:

| Source / credited creator                                                                     | Source terms / scope                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [16x16 Game Assets — George Bailey](https://opengameart.org/content/16x16-game-assets)        | CC BY 4.0. Credit George Bailey and retain the source link for this material.                                                                                                                       |
| [16x16 RPG Tileset — hilau](https://opengameart.org/content/16x16-rpg-tileset)                | The source offers CC BY-SA 3.0 / GPL 3.0. The art attribution uses the CC BY-SA 3.0 option; retain that asset license for applicable derivatives, separately from MIT code.                         |
| [Tiny RPG Forest — ansimuz](https://opengameart.org/content/tiny-rpg-forest)                  | CC0 artwork by Luis Zuno / ansimuz; retain this provenance credit. Music accompanying the source pack has separate terms and is not bundled here.                                                                                                        |
| [Pixel Art GUI Elements — Mounir Tohami](https://mounirtohami.itch.io/pixel-art-gui-elements) | Legacy GUI artwork is excluded because its exact grant/mapping was not established in this release. The small `assets/ui/*.svg` compatibility panels are newly authored neutral geometry under MIT. |

The machine-readable [runtime inventory](asset-inventory.json) records hashes and provenance
categories. A byte match to an upstream Git blob establishes origin, not every underlying asset
permission. School names, public/historical character depictions and trademarks do not imply
endorsement.

## T-Town artwork

The campus map/night treatment, resident presentation assets, Goldie, pets/items/postcards and UI
scenery were developed for T-Town using reviewed project references and generation/packing
workflows. Project-original artwork is part of the owner's MIT release grant except where a
third-party source or the entrance credits specify otherwise. The inventory records the available
provenance, rather than claiming that generated or adapted material has no underlying source
obligations. New contributions need an explicit source/license record.

## Excluded material

- The two previously bundled fonts and optional background MP3 lack an included redistribution
  record. This release uses local system font fallbacks and omits the default audio request.
- Operator community/author QR images, sponsor logos and promotional posters are omitted. Example
  contacts use reserved `.invalid` domains and original neutral SVGs.
- The panda-head sample was reused byte-for-byte in the historical pack without an established
  redistribution grant. Its images are omitted; stored catalog IDs render their textual meanings.
  Ordinary original stickers remain.
- Historical artwork experiments, unneeded masters, operational screenshots and private player
  content are not release assets.

Media captures must use fictional records and carry the applicable art credits. Before adding a new
image, record creator, original URL, license, modifications and affected file names; include
required notices with the distributed files.
