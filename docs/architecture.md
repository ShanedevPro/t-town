# Architecture

T-Town retains AI Town's TypeScript/React, Pixi and Convex foundation. The frontend renders a shared
campus, while Convex owns durable state, authorization, game inputs, rewards and scheduled jobs.

| Folder           | Responsibility                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/`           | React entry/account flows, Pixi world and DOM panels for Contacts, Signal, Forum, Daily, quests and pets.                    |
| `convex/`        | Database schema, public/internal functions, simulation engine, authorization, quotas, scheduled AI and provider integration. |
| `data/`          | School/map/character definitions, fictional resident souls, sprite metadata and pet catalogs.                                |
| `shared/`        | Common game contracts and deterministic rules used by frontend/backend.                                                      |
| `public/assets/` | Curated runtime artwork. Check `docs/assets.md` and per-folder credits before reuse.                                         |
| `scripts/`       | Scoped local setup/startup and maintained asset/build utilities.                                                             |
| `tests/`         | Synthetic browser fixtures and regression journeys; provider-dependent tests require their own disposable instance.          |

## State boundaries

Entry resolves a verified identity in real-auth hosting, or an explicitly simulated development
identity. School registration and admission lead to a campus profile. Only THU has an open shared
world. A school profile and a separate campus world's availability are different concepts.

World changes enter the existing authorized input/engine path. Presence and movement are
deduplicated/rate-limited. Goldie rewards and pet settlement use server facts and duplicate
protection. AI prose cannot grant rewards or perform arbitrary game actions.

Private resident chats and Contacts are owner/participant scoped. Forum posts and consented
disclosures may become eligible Daily sources. Daily stages retain source ownership, withdrawal
handling, bounded request counters, deadlines and lease fences. NPC literary consistency is
advisory; privacy/player attribution and usable data remain enforced.

Pets retain the current save schema: normal eight-hour timing, six decisions, recorded events,
wallet/stock reservations, return and exactly-once settlement. An accelerated disposable QA journey
is not proof of an uninterrupted normal eight-hour session.

## Local processes

Docker runs a pinned self-hosted Convex backend and persistent volume. Node 22 runs setup, the
Convex CLI watcher and Vite. The browser talks to the loopback backend; backend AI calls use only
the configured provider. The public source includes no private deployment selection, production
export or owner key.

The checked-in generated Convex types must match `convex/`. Local setup regenerates them through the
existing CLI. Preserve gameplay APIs and schema when fixing release packaging; plan migrations
separately.
