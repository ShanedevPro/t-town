# Tests and evidence

Run the maintained non-network checks with Node 22:

```sh
npm ci
npm test -- --runInBand
npm run typecheck
npm run lint:ui
npm run build
```

Jest covers deterministic gameplay, admission/authorization, privacy, quotas, source/lease
accounting, pet timing/settlement, rewards and UI state helpers. It uses synthetic records and
provider stubs, not production exports or owner credentials. Type checks cover frontend and backend.
UI lint is the maintained focused lint configuration; the broader historic `lint` command is not the
release gate.

Browser journeys are a separate layer. Install Playwright's browser only when needed, start a
disposable local instance or the relevant synthetic fixture, and choose an appropriate spec/config.
Do not run live specs against a used or public instance. Some retained older specs expect an
explicitly prepared fixture, so a generic `playwright test` invocation is not a clean-install
acceptance claim.

The release coordinator records clean-install entry, movement, representative feature access,
reload, missing-key behavior and a bounded real-AI smoke separately. AI cost/accounting must be
coordinated; do not run a broad prose-quality sweep. Prefer one reproducible failing case, a
specific hypothesis and affected retests.
