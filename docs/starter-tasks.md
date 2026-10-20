# Small starting points

These are contribution ideas grounded in the current source, not promises of defects or an active
roadmap. Check existing issues before starting.

| Task                                                 | Starting point                                                             | Useful completion evidence                                                                                 |
| ---------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Improve a remaining bilingual UI string              | `src/i18n/`, `src/components/game-shell/`, `src/components/pet-adventure/` | One focused translation/copy fix, desktop/narrow view and unchanged state behavior.                        |
| Improve a documented setup error                     | `scripts/setup-local-backend.mjs`, `docs/quickstart.md`                    | A reproduced contributor configuration failure and an actionable error, with a no-network regression test. |
| Add asset provenance metadata                        | `docs/assets.md`, existing asset credits                                   | Exact original source/license/modification record and file hashes; no rights assumed from a root MIT file. |
| Add a deterministic regression for a small game rule | `shared/goldieQuests*`, `data/petAdventure/*`, `convex/campusDiscovery*`   | A meaningful boundary or duplicate-action case using synthetic data; no paid requests or schema redesign.  |

Large framework upgrades, engine replacements and broader gameplay redesign need a proposal first.
Keep PRs independently reviewable.
