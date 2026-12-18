# Versioned n8n files

The three legacy product drafts and the new [portal classifier](workflows/portal.json) are stored as inactive templates. The [manual setup helper](setup/seed-defaults.json) creates the seven [tables](schemas/data-tables.json) with five sample rules and four sample playbook records. Example phone numbers are fictional. See [portal installation](../docs/PORTAL.md) to publish only the classifier.

**Leave WF-1, SUB-1 and WF-ERR inactive.** These legacy drafts reference the former Telegram and email design. The portal and standalone [self-chat test](../docs/SELF_CHAT.md) do not call them.

## Restore into an empty local instance

1. Follow [local setup](../docs/LOCAL.md). Import the manual setup helper into a fresh n8n project. Running the helper again may overwrite matching seed rows.
2. Run it manually once. Save the single output object from **Table IDs** as `.local/ids.json` under the repository root. The keys are stable schema identifiers and the values are the new local table IDs. Create the ignored `.local` folder if needed.
3. Run `node scripts/workflows.mjs --prepare-import` at the repository root. This writes `.local/waap-import.json` with updated table references. It does not write to the database.
4. On a fresh instance only, use n8n's CLI importer. Importing into an existing instance with matching workflow IDs can overwrite changes. Verify the Execute Workflow link from WF-1 to SUB-1 and bind credentials locally only when needed.

```powershell
docker compose cp .local/waap-import.json n8n:/tmp/waap-import.json
docker compose exec -T n8n n8n import:workflow --input=/tmp/waap-import.json
```

## Save changes back to Git

Export only the changed workflow as JSON to the ignored `.local` directory. Compare against the checked-in copy. Preserve workflow IDs and graph logic, set active to false, map instance-specific table IDs back to their schema keys and remove credentials, webhook IDs, project metadata, pinned samples and runtime state. Inspect expressions, examples, headers and URLs manually for private content. Never export credentials to Git.

Update the corresponding snapshot, setup helper and schema together when their structure changes. Run `node scripts/workflows.mjs` to verify links and seed consistency. This structural check cannot detect every embedded secret. Review the diff before committing.
