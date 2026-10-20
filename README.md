# T-Town

[简体中文](README.zh-CN.md) · [Quickstart](docs/quickstart.md) ·
[Architecture](docs/architecture.md) · [Contribute](CONTRIBUTING.md)

T-Town is a pixel-art campus game where you explore a shared world, talk with AI residents, meet
other players, and send pets on adventures. It grew from
[AI Town](https://github.com/a16z-infra/ai-town) into a game with quests, social features, a town
newspaper, and its own visual identity.

**Project status:** this is a community source release. The original hosted service and regular
maintenance are ending. Forks, contributions and self-hosted experiments are welcome; a continuously
operated public demo is not promised.

## A look around town

![T-Town overview](docs/media/overview.gif)

[Watch the 60–90 second gameplay video](https://github.com/ShanedevPro/T-Town/releases/download/v0.1.0/T-Town-v0.1.0-gameplay.mp4).

| Conversations                                                            | Pet adventures                                      |
| ------------------------------------------------------------------------ | --------------------------------------------------- |
| ![Fictional resident conversation](docs/media/feature-conversations.gif) | ![Companion adventure](docs/media/feature-pets.gif) |

| World                                         | Conversations                                     | Quests                                     |
| --------------------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| ![Shared campus](docs/media/01-world.png)     | ![Resident chat](docs/media/02-conversations.png) | ![Goldie quests](docs/media/03-quests.png) |
| Social                                        | Newspaper                                         | Pets                                       |
| ![Signal and Forum](docs/media/04-social.png) | ![Town newspaper](docs/media/05-newspaper.png)    | ![Pet companion](docs/media/06-pets.png)   |

Dialogue and newspaper examples are prepared fictional demonstration data. AI responses vary with
the instance's provider and settings. Media-specific credits accompany the files.

## What you can do

- Explore the shared THU campus, with direct day/night changes and nearby residents.
- Follow Goldie's introductory quests and collect server-verified rewards.
- Chat privately with residents, use Contacts, and meet fictional or real participants on a
  self-hosted instance through Signal and Forum.
- Read the bilingual town newspaper and Night Chat, grounded in the instance's eligible sources and
  consent rules.
- Adopt a companion, prepare supplies and a mission, and follow its six-stage adventure and
  homecoming.

The local game uses real provider calls configured by you. THU is the open world; other school
profiles may enter it, while PKU and other separate worlds remain closed/coming soon.

## Run locally

You need **Node 22 LTS**, npm, **Docker with Docker Compose**, and your own OpenAI-compatible chat
credentials. Memory embeddings require a **1024-dimensional** model, through a compatible endpoint
or local Ollama. Provider charges are yours.

```sh
git clone https://github.com/ShanedevPro/T-Town.git
cd T-Town
nvm use
npm ci
cp .env.example .env.local
# Edit .env.local: LLM_API_URL, LLM_API_KEY, LLM_MODEL and embedding settings.
npm run demo:start
```

Open **http://127.0.0.1:5173/ai-town/**. The launcher starts a dedicated local Docker backend,
imports the school registry, initializes a new world, and runs Vite and the backend watcher. Local
identity is explicitly simulated for development; it does not send verification email. Use a
fictional address at a configured school domain, e.g. `alex@mails.tsinghua.edu.cn`, and create a
fresh character. No production accounts or saved conversations are included.

The named Docker volume preserves your save. Stopping the launcher does not delete it. See
[quickstart](docs/quickstart.md) for stop/restart commands, ports and troubleshooting. Set up real
authentication before exposing an instance to other people: [self-hosting](docs/self-hosting.md).

## Develop

```sh
npm test -- --runInBand
npm run typecheck
npm run lint:ui
npm run build
```

These checks do not require a provider key. Browser and live-AI checks are separate and require a
running, disposable local instance. See [testing](docs/testing.md). Public CI has read-only
repository permissions, uses no owner secrets, and has no deployment step.

## Documentation

[Configuration](docs/configuration.md) · [Architecture](docs/architecture.md) ·
[Self-hosting and real auth](docs/self-hosting.md) · [Known limits](docs/limits.md) ·
[Starter contributions](docs/starter-tasks.md) · [Security](SECURITY.md) ·
[Asset credits](docs/assets.md)

## License and acknowledgement

Code is [MIT licensed](LICENSE), retaining the original **2023 a16z-infra** notice and the **2026
T-Town contributors** notice. T-Town builds on AI Town's Convex simulation, realtime shared state
and Pixi rendering foundation.

Artwork has its own attribution and redistribution conditions. Entrance adaptations of Soramimi's
Great Auditorium photograph are **CC BY-SA 4.0**, with the source, modifications and license in
[their credits](public/assets/entry-intro/v1/CREDITS.md). See [asset inventory](docs/assets.md)
before reusing art. A character depiction, school name or sample project does not imply endorsement.
Owner contacts, QR codes, promotional posters and historical player data are omitted from this
release.

The separately supplied Convex backend has its own
[FSL-1.1-Apache-2.0 license](https://github.com/convex/convex-backend/blob/c0cb7ae17f54e14846c243c5332a8a5e6d0e19d4/LICENSE.md). It is
not covered by T-Town's MIT grant. Other dependencies retain their respective licenses; see
[third-party notices](THIRD_PARTY_NOTICES.md).
