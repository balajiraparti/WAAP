# WAAP local setup and delivery plan

For the current milestone go directly to [self-chat registration](SELF_CHAT.md). These instructions manage n8n separately.

Use this guide for the December 18 local cutover. The older cloud setup, MCP session, execution IDs and proposed tunnel belong to the previous environment.

## Daily use

On a **new checkout with a fresh volume only**, create the ignored encryption key once from the repository root. The command refuses to replace an existing file. For an existing database restore its original key instead.

```powershell
node -e "require('fs').writeFileSync('.env','N8N_ENCRYPTION_KEY='+require('crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx'})"
```

After starting n8n, see [restoring the workflow snapshots](../n8n/README.md).

Run these commands from D:\Projects\WAAP with Docker Desktop running.

```powershell
docker compose up -d --wait
docker compose ps
Invoke-RestMethod http://localhost:5678/healthz/readiness
node simulator/triage.test.mjs
docker compose stop
```

The last command is only for shutdown. Open [the editor](http://localhost:5678) and finish owner registration on first use. The instance uses SQLite, India time, localhost only and restart unless stopped. Docker and the PC must stay awake to receive events and run scheduled jobs. Plan a retry queue at the source for outages.

Keep the generated .env key and a stopped snapshot of the waap_n8n_data volume in separate, protected backups. Never use down -v to restart. A fresh empty deployment needs a new key and a separate data import. Building the Dockerfile alone installs the pinned runtime. Rebuilding against the existing volume preserves the database. See [n8n Docker installation](https://docs.n8n.io/hosting/installation/docker/).

## Connect an assistant

1. As owner, open Instance settings → Instance-level MCP → Enable MCP access → Connect. Choose OAuth. Start with a synthetic test workflow and review the granted tools. Leave personal message data and delivery credentials out of test inputs. [n8n access controls](https://docs.n8n.io/advanced-ai/accessing-n8n-mcp-server/) apply across connected clients.
2. For local Codex, this project's .codex/config.toml points to http://localhost:5678/mcp-server/http. The example in n8n/ documents the same entry. From the trusted project run `codex mcp login waap_n8n`, approve the browser prompt, then reopen the project and verify tool discovery. A successful `codex mcp get waap_n8n` only proves config discovery. [Codex MCP guide](https://developers.openai.com/codex/mcp/)
3. For ChatGPT web, use a custom MCP app or plugin if enabled for your workspace. Select a [Secure MCP Tunnel or reachable HTTPS endpoint](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt-beta), configure OAuth and verify discovery and callbacks. A localhost URL alone cannot work from ChatGPT web. Keep the editor private. No public route has been configured.

## What can supply WhatsApp events?

See the [Baileys integration review](BAILEYS.md) for account selection, event handling, tested priorities and a live validation plan.

| Source | Useful coverage | Decision |
|---|---|---|
| Local simulator | Repeatable VIP, keyword, edit, deletion and time fixtures | Build HTTP tests first. The current offline tests exercise only the exported triage function. |
| [Baileys](https://baileys.wiki/introduction) | Linked-device messages and chat changes | Closest prototype fit. Unofficial client with account risk. Use only a separate test account and consenting test group. Verify mute, archive, ID mapping, edits and revocations before assuming coverage. |
| [WhatsApp Business Groups API](https://docs.360dialog.com/docs/messaging/groups) | Business-created, invitation-based groups in addition to business messaging | Useful for business workflows. Does not unlock existing personal college groups. |
| [Android notification listener](https://developer.android.com/reference/android/service/notification/NotificationListenerService) | Notifications the OS actually posts | Possible reduced scope. Cannot rely on it for silent chats, full history or deletion attribution. |

## Recommended build order

1. **Validate WhatsApp self-chat only.** Follow [the registration guide](SELF_CHAT.md). Keep the earlier multi-channel n8n drafts unpublished. Pairing and one explicit test run locally without any n8n credentials.
2. **Fix delivery state before live traffic.** WF-1 currently caches a match as dispatched before SUB-1 returns. Persist a pending job, acknowledge acceptance, and record self-chat submission separately. Deduplicate by source, chat, message and event revision. Test disconnection and ambiguous outcomes without sending duplicates. Measure the PRD's 500 ms acknowledgement separately from the 3 s delivery goal. Use stable sender IDs for VIPs because display names can overlap.
3. **Test one incoming source.** First use a synthetic event. Later run the bridge privately alongside n8n with Docker service names. Replace the old SUB-1 and WF-ERR delivery paths before publication. Verify reconnect replay, self-message loops and muted groups.
4. **Add time and retention.** Parse times relative to the original message in Asia/Kolkata. Test 59, 60 and 61 minutes, changes and cancellations. Reconcile missed sweeps after sleep. Implement cache expiry before collecting real chats. Execution pruning does not remove Data Table rows. Keep deletion handling opt-in and report unknown when the original text, reader or deleting actor cannot be established.
5. **Add learning last.** Keep Pattern A+ as suggestions after three distinct signals. Require authenticated confirmation via POST, retain undo and never let incoming chat text authorize changes. Avoid state-changing GET links that notification previews could trigger.
