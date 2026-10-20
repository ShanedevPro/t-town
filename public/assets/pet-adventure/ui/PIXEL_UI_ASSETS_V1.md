# Pet UI raster assets V1

Generated with the built-in image-generation tool on 2026-09-27, then mechanically cropped and normalized with Sharp. No application code was changed. Original artwork is preserved in `pixel-ui-atlas-v1.png`, `ground-source-v1.png`, and `ring-source-v1.png`.

The approved V6 desktop home reference was visually inspected for palette, icon subjects, thick dark outlines, and small-display readability. The sprite artwork is newly generated rather than extracted from the mockup.

## Consumption

- `energy.png`, `mood.png`, `knowledge.png`, `charm.png`, `creativity.png`, `train.png`, `wallet.png`, `clock.png`, `moon.png`, `chat.png`, `edit.png`, `sun.png`: 128 × 128 RGBA; artwork fits 112 × 112 with 8px additional padding. Display at approximately 24–32 CSS pixels, using `image-rendering: pixelated` where appropriate.
- `ground.png`: 720 × 180 RGBA; display at about 240 × 60 CSS pixels underneath the pet.
- `ring.png`: 288 × 96 RGBA; display at about 44–60px wide, anchored to the pet's feet. Preserve smooth alpha glow; do not stretch into a circle.
- `coin.png`: 128 × 128 RGBA, matching icon padding and crisp edges; replaces the remaining preparation coin vector.
- `naming-rays.png`: 512 × 512 RGBA, pale translucent circular halo with sparse pixel sparkles/rays. Layer behind the pet, not as a foreground icon. Additional cream-background review is `output/pet-ui-assets/additional-proof-sheet.png`.
- `pixel-ui-manifest-v1.json`: raw atlas cell locations and all alpha crop bounds. Atlas dimensions1448 × 1086, 4 columns × 3 rows, uniform362 × 362 cells. Individual assets are recommended instead of using the raw atlas because generated subjects are not precisely centered within cells.

All normalized outputs were inspected together against a cream background in `output/pet-ui-assets/proof-sheet.png`. Transparent alpha was verified by reading raw image data. Ground's original preview appears hazy against black; its actual composited alpha is clean. Its crop uses the opaque silhouette, without recoloring or redrawing it. The ring retains its soft transparent glow.

## Generation prompts

### Icon atlas

Use case: stylized-concept. Production game UI sprite atlas on a genuinely transparent background, no labels, no text, no grid lines. EXACTLY 4 columns by 3 rows in a 1024 wide by 768 high image, uniform 256x256 invisible cells. Every icon centered within its cell, all icons contained within a central 160x160 square leaving minimum 48px fully transparent margins. The art is warm cozy pixel-art, tiny 24-32px RPG game UI icons scaled up with crisp stair-stepped pixel edges, thick nearly-black brown 2-pixel-equivalent outlines, 3-4 flat tonal shades, little white highlight, readable simple silhouettes, no blurred shadows and no photorealism. Row 1 left to right: golden yellow energy lightning bolt; coral red mood heart; sapphire blue closed knowledge book with lighter blue cover highlight; golden five-point charm star. Row 2 left to right: lavender purple artist palette with 3 tiny paint dots and thumb opening; small front-facing mint-green and ivory subway train with dark windshield, two warm headlights and dark wheels; emerald green tied coin pouch with gold knot and small golden coin emblem; pale ice-blue circular clock with black outline and hands. Row 3 left to right: golden yellow crescent moon edged deep indigo; ivory chat bubble with three dark square dots; diagonal black pencil with pale wooden nib and small gold tip; simple flat golden sun with eight short square pixel rays, no face, no black outline on this sun. Absolutely no extras, backgrounds, captions, UI panels, checkerboard pattern or contact sheet lines. Actual transparent alpha outside each icon. Uniform icon artwork scale across grid.

The tool returned1448 × 1086 rather than the requested1024 × 768; cells were measured and recorded from the real output.

### Ground, initial generation

Use case: stylized-concept. A single game sprite asset on genuine transparent alpha background. Cozy pixel-art pale sage grass ground platform on which a cute pet character can stand. Wide shallow oval seen at a slightly downward RPG camera angle. A tiny simple 3-leaf sprout at the far left and far right, muted sage green patch with a subtly darker small ellipse at center. Simple flat 2-3 shades, deliberately chunky crisp stairstep pixel edges, restrained warm cream-game palette. No black border. No character, objects, text, interface, horizon, sky, white background or checkerboard. Shape proportion width to height about 4:1. Centered isolated asset with generous transparent margins around all sides. The final sprite will render at 240 CSS pixels wide and60pixels high beneath a large pet; very simple readable art, no detailed realistic grass.

### Ground, selected revision

Edit this grass sprite: completely remove the diffuse glow and hazy halo outside the pixelated grass patch. Make all grass and sprouts fully opaque, flat pastel sage green. Keep only the small clean crisp flat oval grass patch and tiny left/right sprout, centered, with genuinely fully transparent background and sharply defined pixel edges. No lighting, no glow, no blur, no shadow outside the silhouette. Simplify interior to two large pale-green flat shapes, no little grass texture. Keep the wide shallow shape. This is a UI decorative flat pixel-art ground beneath a pet, not a magical platform.

### Foot ring

Use case: stylized-concept. Single sprite for an RPG game: a small warm golden luminous elliptical ring on the ground, viewed at downward 3/4 angle, its width 3 times its height. Thin pale yellow luminous outline with soft restrained amber outer glow. Hollow center is transparent. No filled disc, no pedestal, no symbols, no sparks, no characters, no surrounding scene, no text. Only one ellipse, no concentric circles. True transparent alpha outside and inside the ring. Generous transparent outer margin. The ring sits under a small pet and must be simple and readable when displayed 44px wide by16px high on a night city map. Subtle pixel-art edge on the crisp ring core with smooth soft alpha glow fading to fully transparent.

### Coin

Use case: stylized-concept. One isolated small golden coin icon for a cozy pixel-art RPG UI, genuinely transparent background. Thick very dark brown crisp stair-stepped pixel outline, upright circular coin in slight three-quarter view, warm golden yellow face and orange bevel, small simple embossed oval center, tiny pale yellow shine. No currency symbol, no letters, no numbers. Readable at 24 CSS pixels, deliberately simple 24x24-pixel-style art scaled up with crisp pixel edges and only four shades. The icon occupies central two thirds of a square canvas, centered with transparent margin. No glow, no shadows outside silhouette, no floor, no background, no text, no extra coins.

### Naming rays

Use case: stylized-concept. Transparent decorative pixel-art background asset for a cozy game's first-meeting pet naming screen. Square canvas. A very pale translucent warm golden circular halo occupying central65percent of canvas, with a softly fading transparent center and pale cream-gold edge. Around the outside sparse little gold square pixel sparkles, 4 tiny plus-shaped sparkles and 8 short simple gold rectangular rays pointing outward around circle. Airy minimalist decoration, not a solid sun icon, no face, no dark outline. The center will be covered by a large pet character in the UI, so leave central50percent quiet and unobstructed. All outside circle genuinely transparent alpha; halo itself also very subtle translucent pale warm yellow, no solid cream background. Warm honey gold accents with deliberately crisp stair-stepped pixel shapes, restrained cute Japanese RPG style. No character, no object, no ground, no text, no UI panels. Plenty of transparent margin. Make it a sparse background decoration rather than a bright emblem.
