# Pingmark message monitor

Open [127.0.0.1:8787](http://127.0.0.1:8787/) on this PC. No ngrok tunnel is needed. The web service is single-user, loopback-only and has no separate login. Anyone with access to this PC could see sensitive messages or the QR. Keep the machine private and never forward the port or share the QR.

1. Check **n8n · Connected**. Try **Run test → Deadline → Run preview**. Preview requests call the actual classifier but cannot send WhatsApp messages.
2. **Connection → Connect WhatsApp** starts monitoring a saved account or shows a rotating QR. Scan in WhatsApp under **Linked devices → Link a device**. Only use a consenting test account. [Baileys is unofficial](https://baileys.wiki/production) and account restrictions remain possible. Wait for **Connected**.
3. Have a different participant send **deadline tomorrow** in a test chat, then **no deadline**. Under **Live only**, expect a normal alert and a suppressed decision. Check Message Yourself for exactly one alert and check lock-screen behavior separately. Submitted means the library returned a message ID. It does not prove receipt or a push.
4. **Stop monitoring** closes the socket and clears the feed. Closing the tab alone does not stop monitoring. Revoke the device on the phone to unlink. If disconnected, connect again manually. See [session storage and reset](SELF_CHAT.md#session-safety-and-recovery). Do not run the terminal pairing commands concurrently.

If WhatsApp rejects a saved login as logged out, Pingmark archives the closed database under a private `whatsapp.sqlite.revoked-*` name in the session folder and requests a fresh QR. These backups contain sensitive keys. Keep them private. If the phone unlinks while monitoring, or the QR expires, select **Connect WhatsApp** again. Ordinary network interruptions preserve the login.

## Monitor and inspector

Select a row to inspect masked activity, sender code, decision and outcome. Replay animates the recorded decision path, without resending. On small screens use Back to return to the list. Clear removes the in-memory feed. The [connection page](http://127.0.0.1:8787/#connection) contains pairing and service status. The [test page](http://127.0.0.1:8787/#test) submits a real preview. Live self-chat alerts, deletion notices and CLI checks start with (Pingmark). Internal WAAP storage paths, headers and n8n IDs remain stable.

## What runs

The Windows Node process receives Baileys notify batches. It processes incoming direct and group plain or extended text only. History, unsupported content, outgoing messages, alerts starting with `(Pingmark)` or the previous `(WAAA)` and repeats of the last 2,000 chat/message keys per connection are skipped. Chat names and mute/archive flags depend on available sync updates. Missing flags default to false, so scoped VIP matches may be missed. Matching uses sender identifiers, enabled rules and suppression phrases. Explicit relative times such as “in 30 minutes” can trigger immediate critical alerts. No calendar or absolute-time parser yet.

The server posts to the authenticated local `/webhook/waap-portal` endpoint. [WAAP • Classify portal text](http://localhost:5678/workflow/WaapPortalFlow01) returns category, severity and formatted alert. Only the bridge can send to its own linked identity. Recent previews and live results share a 50-entry memory buffer. No durable queue or automatic retry exists. Failed requests and uncertain sends appear in the feed. The portal checks the workflow every minute with synthetic text.

## FreeModel classification

Before starting the portal on a new Windows installation, run `./scripts/install-pii.ps1` from the repository root using PowerShell and 64-bit Python 3.11. The script installs into ignored .local directories on the project drive and downloads the pinned GLiNER weights and DeBERTa tokenizer. Allow several GB for packages and caches. Re-run after moving the project. Wait for **PII · Ready** after launching the portal. A cold start can take several minutes.

The [Guardrails PII package](https://guardrailsai.com/hub/validator/guardrails/guardrails_pii) supplies its GLiNERRecognizer. The Python worker uses this component directly for English names, locations, phone and card spans. It adds structured patterns for email, links and identifiers. The worker uses offline inference over a private pipe and replaces spans with ***. We skip the full Guard wrapper and its additional default NLP model. Temporal words are useful for classification so date/time is excluded from the entity labels.

The authenticated local webhook receives original text and sender IDs for local keyword and VIP matching plus a separate masked field from the trusted bridge. Execution saving is disabled. Never give third parties the webhook secret. The Privacy gate blocks suspected credentials and messages over 4,000 characters. It checks for obvious residual identifiers and unsupported characters. Isolate masked text emits just the model input. No original-text fallback to FreeModel is allowed. FreeModel receives the masked sentence and a fixed classifier prompt. Detection is imperfect, especially for names, sensitive context or mixed languages. Keep sensitive conversations off this prototype.

Health checks, explicit imminent matches, suppressed decisions, unavailable or busy workers, input longer than 600 characters or 100 words and failed masking use local processing. Some other texts also stay local when output checks fail. Keyword matches for meeting, interview and deadline use word boundaries and simple negation checks. Enabled WAAA Rules extend the list. A small offline action rule recognizes requests such as “please upload”. Model classification handles broader intent. The model can miss intent that depends on the masked detail. Match specific identities using local contact rules.

The portal retains conservative masked previews. For live alerts only, the bridge builds a (Pingmark) header from the validated decision and appends the original in-memory text directly at the Message Yourself send step. No lookup table, reversible encoding or model reconstruction is needed. This copies personal details into WhatsApp and potentially its linked devices and notification previews. Deletion notices never restore content. Keep the embedded privacy function in sync with the bridge test.

The model supplies a category and severity only. Local code formats the masked preview, enforces contact and keyword minimum priority and restricts delivery to the linked owner. If FreeModel fails, times out after 20 seconds or returns an invalid decision, n8n sends only the same masked text and fixed questions to NVIDIA Perplexity Decider v1.3. An urgency score of at least 0.8 means critical. Otherwise an action score of at least 0.5 means normal. Lower scores mean routine. Contact and keyword minimum priorities still apply. Missing or invalid scores, NVIDIA errors and its 11 second timeout fall back to local rules. Activity identifies FreeModel, NVIDIA or Local fallback. Model decisions can vary. The workflow does not schedule reminders.

Set NVIDIA_API_KEY in the ignored .env file before running the installer to configure WAAP NVIDIA. An existing n8n credential is reused if omitted. Keep the file private. For FreeModel installation or key rotation, set `FREEMODEL_API_KEY` in the installing process before running the installer, then clear it. Reinstalling without the variable assumes the credential already exists. The installer binds the HTTP Header Auth credential **WAAP FreeModel** by ID. You can also rotate it in n8n Credentials using header name `Authorization` and value `Bearer <new key>`. Never put the key in workflow JSON.

## Startup

On this configured PC, after a restart run these commands from the repo root with Docker Desktop open.

```powershell
docker compose up -d --wait
npm --prefix bridge run portal
```

For a fresh install, first follow [local setup](LOCAL.md), install dependencies with `npm --prefix bridge ci --ignore-scripts`, then follow steps 1–2 of [table setup](../n8n/README.md). Run `./scripts/install-portal.ps1` once before starting the portal. This creates a private key file under ignored `.local`, imports a header credential and the portal classifier, publishes it and restarts n8n. Reinstalling replaces that workflow. Keep the key private and do not commit raw exports. The three legacy drafts are unnecessary.

The optional integration check uses local n8n, real FreeModel requests with possible NVIDIA fallback and a simulated phone with deterministic masking fixtures. Test the real Python worker separately with .local/pii/Scripts/python bridge/test/check_pii.py or through a portal preview.

```powershell
$env:WAAP_INTEGRATION='1'
node --test bridge/test/pipeline.test.mjs
```

## Alert rules

Open [Alert rules](http://127.0.0.1:8787/#rules) to manage the portal. Changes save immediately for new messages. There is no need to restart n8n. The preview represents a muted group with a fictional sender. Use fictional text to test keyword changes.

- **Keywords** starts with deadline and meeting at normal priority, interview and cancelled at critical. Add phrases of up to 64 characters. Select a row to edit minimum priority or scope, then save changes. Custom keywords can also be renamed. Pause any rule or remove a custom one. The portal overrides matching local n8n keyword patterns, including pauses. Other n8n rules remain independent. A pause removes the keyword priority floor. Other matches and AI decisions may still alert.
- **Contacts** accepts a number including country code or one of the last 50 sender codes seen this session. Check the code in Activity. WhatsApp may supply only an opaque ID, in which case use the sender picker. The list clears when monitoring stops. New contacts start at critical in muted or archived chats.
- **Learned** requires the corresponding connected account. Approve at normal or critical, change active priority, dismiss, undo, restore or forget. Forget removes the evidence and lets this account learn the preference again.

Manual settings persist across connections and accounts in the ignored .local/rules.sqlite file. It stores keyword text, keyed contact hashes and masked labels. Protect the machine and the portal secret. Changing that secret breaks saved contact matching. Each type supports up to 100 entries including paused rules. All chats, groups, direct chats and muted or archived chats are supported. If rules overlap, the highest priority wins. Privacy blocks and local suppression checks still apply.

FreeModel uses the gateway route **gpt-6.2-astra** with the existing credential. Only masked message text goes into the classifier request alongside fixed instructions. The manual rule list and sender IDs stay local. Model availability varies. NVIDIA is the secondary provider. Local decisions remain available if both providers fail.

## Learned priority contacts

Open [Alert rules → Learned](http://127.0.0.1:8787/#learned) with WhatsApp connected. **Learning Insights** refreshes about every two seconds. Each group code represents one sender in one group. Match the code to the Sender field in Activity.

1. In a muted or archived group, use WhatsApp’s Reply action on a new text within ten minutes of Pingmark receiving it. The first qualifying reply shows **1/3**. Select the row to see how many more replies you need.
2. Reply to two other messages from the same sender in that group. The ten-minute window applies separately to each message. Repeated quotes of one message count once. Previews, unquoted replies and blocked messages do not count.
3. At **3/3**, open **Ready for review** to see why the sender was suggested. Choose Normal or Critical and approve to apply that minimum priority in this muted or archived group. Counts stop at three. A suggestion alone never changes alerts.

Dismiss or undo to disable priority and prevent repeated prompts. **Forget** clears the count at any stage so learning can start again. Progress survives restarts. Evidence and decisions use keyed hashes scoped to the linked account in priorities.sqlite beside the local WhatsApp database. No names or message text are stored there. Changing the portal secret resets matching. Missing chat flags, missed sync events or reconnecting between a message and its reply can prevent evidence capture.

## Deletion notices

The bridge uses local Baileys updates without forwarding deletion data to FreeModel. A read status, live chat unread count clearing or owner quote counts as marked read, including manual mark-as-read. A revoke by another participant for a cached owner group post is inferred to be admin removal. The original content is never included in a deletion notice. Only live records in the last 2,000 keys of this connection qualify. Missing sync events and stale chat counts can cause missed or inaccurate alerts.
