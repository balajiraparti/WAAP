# WAAP project workflow

- Keep development on `dev` in the private repository `balajiraparti/WAAP`. Check the branch and working tree before a feature. Preserve unrelated changes. Reserve `main` for the completed project after the owner requests the release. Never force-push.
- Work in small, testable increments. WhatsApp Message Yourself is the sole alert destination. Keep the old multi-channel drafts inactive.
- At each work session, add a dated entry to `docs/PROJECT_STATUS.md` with the change, verification, remaining limitations and next step. Use Git history for exact commit IDs. Never store raw conversations or private messages in the log.
- Include reviewed n8n JSON whenever a workflow changes. Follow `n8n/README.md`. Keep credentials, real contacts, runtime state, raw exports, WhatsApp keys, QR codes and execution data out of Git.
- After each successful feature build, review and stage only the intended files including the session note. Run `./scripts/publish-dev.ps1 -Message "type: concise feature description"` from PowerShell. This validates, commits, pushes and verifies `origin/dev`. Also run any checks specific to the feature. Report the commit and test outcomes. If tests fail, fix them before publication. If a push fails, retain the commit, resolve the issue and verify the remote before starting the next build.
