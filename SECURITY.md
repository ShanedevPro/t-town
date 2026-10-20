# Security reports

Report a suspected vulnerability privately through
[GitHub private vulnerability reporting](https://github.com/ShanedevPro/T-Town/security/advisories/new).
Include the affected commit, a minimal synthetic reproduction, impact and any proposed fix. Never
attach provider keys, admin credentials, production exports or a real player's conversation.

Private reporting must be enabled by the repository owner when the new repository is created. If the
reporting form is unavailable, open an issue requesting a private reporting channel without
disclosing exploit details or personal data. There is no guaranteed response time or maintained
security-support window.

The local development identity is deliberately simulated and must stay on loopback. Protected
deployments require verified real identity and existing authorization checks. Public CI uses
read-only permissions and owner-secret-free checks; it does not deploy. A self-hosted operator owns
patching, provider budgets, access controls, deletion/retention, consistent backups and restoration.
