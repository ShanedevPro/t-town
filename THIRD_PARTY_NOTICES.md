# Third-party notices

- **AI Town:** copyright 2023 a16z-infra, MIT. The original copyright and permission notice remain
  in `LICENSE`; T-Town retains its Convex simulation/realtime/Pixi foundation. Source:
  https://github.com/a16z-infra/ai-town.
- **Convex backend:** the separately downloaded self-hosted Docker backend retains its own vendor
  license. Current official source:
  [FSL-1.1-Apache-2.0](https://github.com/convex/convex-backend/blob/c0cb7ae17f54e14846c243c5332a8a5e6d0e19d4/LICENSE.md), including its
  future Apache grant and additional conditions. T-Town's MIT license does not relicense the
  backend. The exact image digest is in `docker-compose.yml`; review the license for that vendor
  version before redistributing/modifying it.
- **Node/Debian containers and npm dependencies:** independently supplied components retain their
  own notices and terms. `package-lock.json` records the exact JavaScript dependency tree; package
  distributions contain their license texts. This repository does not replace those with the T-Town
  code license.
- **Artwork/media:** see `docs/assets.md`, `docs/asset-inventory.json`, the entrance `CREDITS.md`,
  and credits accompanying release media. In particular, the specified Soramimi photo adaptations
  are CC BY-SA 4.0, separate from MIT code. Upstream pixel-art attribution is retained. Known
  unestablished font/audio/meme/legacy-GUI permissions were handled by excluding those originals and
  using neutral code/CSS/vector fallbacks.

No endorsement by an upstream author, university, depicted character/person or third-party brand is
implied.
