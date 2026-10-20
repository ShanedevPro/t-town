# Local quickstart

Install Node 22 LTS and Docker with the Compose plugin. On Windows, use WSL2. A native dependency
may need Python 3 and a C++ build toolchain (`python3 make g++` on Debian/Ubuntu, Command Line Tools
on macOS).

1. Clone the repository and run `npm ci` with Node 22.
2. Copy `.env.example` to `.env.local` and fill your chat provider root, API key and model. Provider
   roots omit the `/v1` suffix. Configure compatible 1024-dimensional embeddings or a reachable
   local Ollama embedding model.
3. Start Docker, then run `npm run demo:start`.
4. Open `http://127.0.0.1:5173/ai-town/`. Use a fictional school address under a supported registry
   domain, such as `alex@mails.tsinghua.edu.cn`. Development identity does not prove mailbox
   ownership. Create a new character and companion.

`npm run setup:backend` runs the Docker/bootstrap portion only. The launcher runs that setup, then
Vite and `convex dev` against the explicit self-hosted loopback backend. Re-running setup imports
the reviewed school registry and performs the existing idempotent world initialization. It does not
import production saves, seed operator promotions or stop other Docker projects.

## Saves and stopping

The default Docker project is `ttown-community`. Its named data volume and generated instance
secret/admin key belong together. `.env.local` is ignored and written with restricted permissions.
Preserve this configuration along with a consistent database/storage backup if the save matters.

Ctrl-C stops the frontend/watcher. The local backend remains in Docker. Stop that backend with:

```sh
docker compose -p ttown-community --env-file .env.local stop backend
```

Restart with `npm run demo:start`. Do not remove the Docker data volume to troubleshoot an existing
save. To try a fresh world, copy the example to a separate ignored env file, select a unique
`TTOWN_COMPOSE_PROJECT`, `INSTANCE_NAME`, empty `INSTANCE_SECRET`, and three unused ports; pass
`--env=path/to/file` to the launcher. Keep each environment file paired with its project volume.

## Troubleshooting

- Missing configuration: the launcher names the missing AI variables before starting Docker. No
  owner key is bundled.
- `docker compose` unavailable: install/configure the Compose plugin supplied by your Docker
  distribution. `docker info` must reach a running daemon.
- Port conflict: choose free backend/site/frontend ports in your own env file. The launcher does not
  stop an unrelated process or save.
- Chat/provider errors: check the provider root/model, quota and feature support. Search and
  moderation endpoints vary by provider. Never post secrets in an issue.
- Embedding length error: this save schema expects 1024 values. Changing embedding dimensions or a
  saved embedding model requires an explicitly planned data migration/new isolated save.
- Blank page after a custom port: use the frontend URL printed by Vite. Backend/site must use the
  matching port pair.
- First initialization may download public Docker images and call the configured AI provider. Stop
  unused backends to avoid background usage.
