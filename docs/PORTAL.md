# WAAP message monitor

Open [127.0.0.1:8787](http://127.0.0.1:8787/) on this PC. No ngrok tunnel is needed. The web service is single-user, loopback-only and has no separate login. Anyone with access to this PC could see sensitive messages or the QR. Keep the machine private and never forward the port or share the QR.

1. Check **n8n · Connected**. Try **Deadline tomorrow → Run test**. Preview requests call the actual classifier but cannot send WhatsApp messages.
2. **Connect WhatsApp** starts monitoring a saved account or shows a rotating QR. Scan in WhatsApp under **Linked devices → Link a device**. Only use a consenting test account. [Baileys is unofficial](https://baileys.wiki/production) and account restrictions remain possible. Wait for **Connected**.
3. Have a different participant send **deadline tomorrow** in a test chat, then **no deadline**. Under **Live only**, expect a normal alert and a suppressed decision. Check Message Yourself for exactly one alert and check lock-screen behavior separately. Submitted means the library returned a message ID. It does not prove receipt or a push.
4. **Stop monitoring** closes the socket and clears the feed. Closing the tab alone does not stop monitoring. Revoke the device on the phone to unlink. If disconnected, connect again manually. See [session storage and reset](SELF_CHAT.md#session-safety-and-recovery). Do not run the terminal pairing commands concurrently.

## What runs

The Windows Node process receives Baileys notify batches. It processes incoming direct and group plain or extended text only. History, unsupported content, outgoing messages, alerts starting with `(WAAA)` and repeats of the last 2,000 chat/message keys per connection are skipped. Chat names and mute/archive flags depend on available sync updates. Missing flags default to false, so scoped VIP matches may be missed. Matching uses sender identifiers, enabled rules and suppression phrases. Explicit relative times such as “in 30 minutes” can trigger immediate critical alerts. No calendar or absolute-time parser yet.

The server posts to the authenticated local `/webhook/waap-portal` endpoint. [WAAP • Classify portal text](http://localhost:5678/workflow/WaapPortalFlow01) returns category, severity and formatted alert. Only the bridge can send to its own linked identity. Recent previews and live results share a 50-entry memory buffer. No durable queue or automatic retry exists. Failed requests and uncertain sends appear in the feed. The portal checks the workflow every minute with synthetic text.

## FreeModel classification

The authenticated local webhook receives raw text and sender IDs for local rule matching. Execution saving is disabled. The Privacy gate blocks likely secrets, long digit sequences and messages over 4,000 characters. It replaces unknown tokens with *** and keeps these messages local. Only normalized words from the fixed English vocabulary in bridge/src/privacy.mjs can reach FreeModel (deepseek-v4.1-flash-1017). The health check and explicit imminent matches skip inference. The portal and self-chat use masked content. Unknown languages lose context. A name that is also a permitted word or sensitive meaning conveyed by common words can still pass. This is a conservative local JavaScript policy, with no Guardrails AI dependency. Keep the embedded function in sync with the bridge test.

The model supplies a category and severity only. Local code formats masked text, enforces contact and keyword minimum priority and restricts delivery to the linked owner. Invalid responses, provider errors and model requests exceeding the 9.5 second timeout use the existing local rules. Look for **FreeModel**, **FreeModel + VIP** or **Local fallback** in Activity. Model decisions can vary. The workflow does not schedule reminders.

For first installation or key rotation, set `FREEMODEL_API_KEY` in the installing process before running the installer, then clear it. Reinstalling without the variable assumes the credential already exists. The installer binds the HTTP Header Auth credential **WAAP FreeModel** by ID. You can also rotate it in n8n Credentials using header name `Authorization` and value `Bearer <new key>`. Never put the key in workflow JSON.

## Startup

On this configured PC, after a restart run these commands from the repo root with Docker Desktop open.

```powershell
docker compose up -d --wait
npm --prefix bridge run portal
```

For a fresh install, first follow [local setup](LOCAL.md), install dependencies with `npm --prefix bridge ci --ignore-scripts`, then follow steps 1–2 of [table setup](../n8n/README.md). Run `./scripts/install-portal.ps1` once before starting the portal. This creates a private key file under ignored `.local`, imports a header credential and the portal classifier, publishes it and restarts n8n. Reinstalling replaces that workflow. Keep the key private and do not commit raw exports. The three legacy drafts are unnecessary.

Run the optional integration check with a simulated phone while local n8n is online.

```powershell
$env:WAAP_INTEGRATION='1'
node --test bridge/test/pipeline.test.mjs
```

## Priority contacts

Three distinct live quoted owner replies within ten minutes of each corresponding incoming text in the same muted or archived group suggest that sender. Compare the code in Activity with the suggestion. Approve once to apply the VIP floor in that group, or dismiss. Undo disables the priority and prevents repeated prompts. Evidence and decisions use keyed hashes scoped to the linked account in priorities.sqlite beside the local WhatsApp database. No names or message text are stored there. Changing the portal secret resets matching. Missing chat flags, missed sync events or reconnects can prevent evidence capture. No alert is automatically suppressed.

## Deletion notices

The bridge uses local Baileys updates without forwarding deletion data to FreeModel. A read status, live chat unread count clearing or owner quote counts as marked read, including manual mark-as-read. A revoke by another participant for a cached owner group post is inferred to be admin removal. The original content is never included in a deletion notice. Only live records in the last 2,000 keys of this connection qualify. Missing sync events and stale chat counts can cause missed or inaccurate alerts.
