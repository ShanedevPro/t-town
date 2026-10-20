# Configuration

`.env.example` is the public template; `.env.local` contains your private values. Backend values are
synchronized during local setup. Vite variables beginning `VITE_` are public browser configuration:
never put a secret there.

| Settings                                                                         | Meaning                                                                                                                                                |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL`                                        | Your OpenAI-compatible chat provider root, credential and model. The root omits `/v1`; the code adds endpoint paths.                                   |
| `LLM_FAST_MODEL`, `LLM_COMPLEX_MODEL`                                            | Optional purpose-specific choices. Leave blank to inherit the main model.                                                                              |
| `LLM_EMBEDDING_API_URL`, `LLM_EMBEDDING_API_KEY`, `LLM_EMBEDDING_MODEL`          | Optional separate embedding route. The current schema and validator require exactly **1024 dimensions**.                                               |
| `OLLAMA_HOST`, `OLLAMA_EMBEDDING_MODEL`                                          | Local embedding fallback when no cloud embedding model is selected. Docker needs a host reachable from its container, commonly `host.docker.internal`. |
| `PORT`, `SITE_PROXY_PORT`, `FRONTEND_PORT`                                       | Local backend, backend HTTP actions and frontend ports. Defaults: 3210, 3211, 5173.                                                                    |
| `TTOWN_COMPOSE_PROJECT`, `INSTANCE_NAME`, `INSTANCE_SECRET`                      | Dedicated local volume/project identity. Setup generates the secret once. Keep it with the saved data.                                                 |
| `TTOWN_ENV`, `TTOWN_ALLOW_SIMULATED_IDENTITY`, `VITE_TTOWN_ALLOW_SIMULATED_AUTH` | The quickstart uses development-only identity. Protected preview/production environments reject this identity.                                         |
| `TTOWN_PET_ADVENTURE_ENABLED`, `VITE_TTOWN_PET_ADVENTURE`                        | Both enable the pet interface and server functionality. Normal timing is eight hours.                                                                  |
| `TOWN_DAILY_ENABLED`                                                             | Enables scheduled Daily work. Generation uses the provider and the existing bounded stage/lease/consent checks.                                        |

The built-in optional Token Plan routing remains available in the source; its credentials and
billing choice are yours. The public example uses generic custom-provider routing and has no
automatic switch to an owner's paid account. NPC public search, moderation, streaming and structured
JSON require matching provider capabilities; a compatible chat endpoint does not establish support
for every optional feature.

Choose models and budgets before leaving a backend active. Autonomy, private chats, newspaper
generation and pet narration can consume credits. Never reset saved quota/request history to hide
usage. Logs/issues should contain only redacted provider failures and synthetic reproduction data.

Contact information and partner content in the public source are neutral examples. Configure your
own contacts and lawfully reusable assets before hosting for other people. Reserved `.invalid`
domains are intentional placeholders.
