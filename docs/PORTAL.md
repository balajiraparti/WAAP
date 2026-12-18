# WAAP message monitor

Open [127.0.0.1:8787](http://127.0.0.1:8787/) on this PC. No ngrok tunnel is needed. The web service is single-user, loopback-only and has no separate login. Anyone with access to this PC could see sensitive messages or the QR. Keep the machine private and never forward the port or share the QR.

1. Check **n8n · Connected**. Try **Deadline tomorrow → Run test**. Preview requests call the actual classifier but cannot send WhatsApp messages.
2. **Connect WhatsApp** starts monitoring a saved account or shows a rotating QR. Scan in WhatsApp under **Linked devices → Link a device**. Only use a consenting test account. [Baileys is unofficial](https://baileys.wiki/production) and account restrictions remain possible. Wait for **Connected**.
3. Have a different participant send **deadline tomorrow** in a test chat, then **no deadline**. Under **Live only**, expect a normal alert and a suppressed decision. Check Message Yourself for exactly one alert and check lock-screen behavior separately. Submitted means the library returned a message ID. It does not prove receipt or a push.
4. **Stop monitoring** closes the socket and clears the feed. Closing the tab alone does not stop monitoring. Revoke the device on the phone to unlink. If disconnected, connect again manually. See [session storage and reset](SELF_CHAT.md#session-safety-and-recovery). Do not run the terminal pairing commands concurrently.

## What runs

The Windows Node process receives Baileys notify batches. It processes incoming direct and group plain or extended text only. History, unsupported content, outgoing messages, alerts starting with `(WAAA)` and repeats of the last 2,000 chat/message keys per connection are skipped. Chat names and mute/archive flags depend on available sync updates. Missing flags default to false, so scoped VIP matches may be missed. Matching uses sender identifiers, enabled rules and suppression phrases. No event-time extraction yet.

The server posts to the authenticated local `/webhook/waap-portal` endpoint. [WAAP • Classify portal text](http://localhost:5678/workflow/WaapPortalFlow01) returns category, severity and formatted alert. Only the bridge can send to its own linked identity. Recent previews and live results share a 50-entry memory buffer. No durable queue or automatic retry exists. Failed requests and uncertain sends appear in the feed. The portal checks the workflow every minute with synthetic text.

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
