# Optional self-hosting with real authentication

The quickstart is for loopback development. For a service used by other people, create your own
isolated backend, frontend, domains, identity-provider application, provider credentials and
backups. The original hosted service is ending; its configuration and player data are not included.

1. Create your Clerk application and its Convex JWT template. Configure `CLERK_JWT_ISSUER_DOMAIN` on
   the backend and `VITE_CLERK_PUBLISHABLE_KEY` in the frontend. Configure your own supported
   school/email policy and administrator allowlist.
2. Use `TTOWN_ENV=preview` or `production`. Disable `TTOWN_ALLOW_SIMULATED_IDENTITY`,
   `TTOWN_ALLOW_ANONYMOUS_IDENTITY`, `VITE_TTOWN_ALLOW_SIMULATED_AUTH`, all `TTOWN_LOCAL_*` QA
   switches and any test artifact flag. Existing protected-environment validation must pass; do not
   loosen it to deploy.
3. Set your backend/site/frontend public URLs, HTTPS, allowed origins, websocket forwarding and
   redirects. Never expose the Convex admin key, dashboard, metrics or management endpoints to
   public clients. `deploy/self-hosted-production/Caddyfile` is a sanitized security-boundary
   example, not a completed deployment for your domain.
4. Configure your webhook signing secret and real deletion/email behavior. The application verifies
   signatures before privileged account changes. Optional transactional-email sending requires your
   provider configuration, quota review and tested delivery. The development shadow setting does not
   prove email delivery. Before enabling invitation emails, set `TTOWN_INVITE_ENTRY_URL` to your
   instance's HTTPS entry URL without credentials, a query string or a fragment. Missing configuration
   fails delivery before contacting the email provider.
5. Deploy backend/schema changes deliberately, initialize only a fresh instance, then build the
   frontend with your public browser settings. Preserve consistent database/storage backups and test
   restore/rollback before changing a used instance.
6. Test real sign-up/login/verification, returning users, access denial, privacy, deletion/webhooks,
   mobile input and network interruption with your own test accounts. Recheck provider budgets,
   logging, abuse limits and production-shaped load.

The local launcher deliberately rejects cloud endpoints/keys and real-auth configuration. Use the
Convex CLI and your own deployment procedure for a real service; do not repurpose development
identity for public access. No public CI workflow holds deployment credentials or runs a deployment.
