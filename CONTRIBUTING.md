# Contributing

Forks and focused pull requests are welcome. Regular maintenance and the original hosted service are
ending; review may be intermittent.

1. Read the README, architecture and known limits. Choose one small problem or discuss a material
   gameplay/API/schema change in an issue first.
2. Run Node 22 and the documented local setup using your own provider credentials and fictional test
   accounts. Preserve your existing saves.
3. Follow current TypeScript/React/Convex conventions and use the simplest complete solution. Keep
   public game APIs and saved-data compatibility stable unless a migration is explicitly planned.
4. Run affected tests, both type checks, UI lint and build. For UI changes, include a useful
   desktop/narrow screenshot or a short synthetic reproduction. A real-AI change needs bounded,
   redacted evidence and its cost—not a claimed result from a provider mock.
5. Explain the user-visible problem, resulting behavior, verification and material limits in the PR.
   Do not include keys, exports, real chats, private operational records or machine-specific paths.

Only contribute artwork/code you may redistribute; include provenance and asset-specific license
notices. Preserve AI Town attribution and CC BY-SA entrance credits. See `docs/starter-tasks.md` for
grounded small tasks. Report vulnerabilities privately using `SECURITY.md`.
