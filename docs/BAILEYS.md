# Baileys integration review

December 18, 2026 · [Register one local test account](SELF_CHAT.md). WhatsApp self-chat is the only destination. No live account was paired during development.

## Choose the account by the conversations you need

For the original WAAP goal, test a linked device using [Baileys](https://baileys.wiki/introduction). It runs as a Node.js process and receives messages for the account that authorizes it. A regular WhatsApp account is sufficient for the experiment. The library also documents [linked WhatsApp Business accounts](https://baileys.wiki/features/business). A second number can see only its own conversations and groups it joins. A successful test in a new group does not give that number access to an existing private group.

For a product monitoring messages sent directly to a registered business number, prefer Meta Cloud API. Meta publishes a [received text webhook example](https://www.postman.com/meta/whatsapp-business-platform/request/cy6hnq7/received-text-message) and [webhook validation examples](https://github.com/fbsamples/whatsapp-api-examples). Subscribe to messages, verify the public HTTPS callback and signed requests, extract each inbound message from the messages array and send it privately to WF-1. Keep delivery statuses separate from new messages. Do not expose the n8n editor. A business can receive a direct message from an ordinary WhatsApp user.

The [Business App coexistence flow](https://360dialog.com/blog/whatsapp-coexistence-setup/) can sync eligible one-to-one history with permission. Existing app groups stay outside that sync. The [Groups API](https://docs.360dialog.com/docs/messaging/groups) lets eligible businesses create invite-only groups and receive replies. Switching an existing personal account to the Business App does not solve muted personal group monitoring. Outbound business alerts to a separate recipient must follow [WhatsApp messaging policy](https://business.whatsapp.com/policy), including opt-in and approved templates for business-initiated messages outside the service window.

## Proposed bridge for the local Docker setup

1. The first milestone uses the local Node CLI with pinned Baileys 7.2.4 and SQLite auth. Later move the long-running socket to a private Compose service. Keep [markOnlineOnConnect: false](https://baileys.wiki/concepts/socket-config) and never mark messages read on receipt.
2. Start with a test group and direct chat allowlist. Record the minimum identifiers and message content needed. Do not collect view-once media. Keep history sync out of live alerts. Wait for chat state before applying muted-only rules. Track unknown separately from false until sync completes.
3. Normalize into [IngestEvent](API_AND_WEBHOOK_CONTRACTS.md) with source `baileys_bridge`. POST to `http://n8n:5678/webhook/waaa-ingest` over Compose with the `x-waaa-secret` credential. The production webhook requires the configured and published WF-1. No inbound internet route is needed for Baileys.
4. Persist pending events before posting. Retry timeouts and transient failures with backoff, flag invalid payloads and authentication failures, and deduplicate on account, chat, message, event type and revision. Record processing and per-channel notification outcomes separately. A crash after a send can leave an unknown outcome. Avoid blindly repeating a critical call.
5. Send only to the linked owner via [sock.sendMessage](https://baileys.wiki/messaging/sending-messages). A future internal POST /send must require authentication and derive the destination from the socket. Track outbound IDs and exclude echoes. Verify lock-screen behavior separately.

### Events to handle

| Signal | WAAP handling |
|---|---|
| [messages.upsert](https://baileys.wiki/concepts/events) | Iterate every item in a notify batch. Process live text and captions. Exclude append backfill from notifications. Preserve the original timestamp. |
| [messaging-history.set, chats.upsert, chats.update](https://baileys.wiki/concepts/app-state) | Merge initial and partial mute/archive state, persist across restarts and re-evaluate mute expiry. A missing property in a patch does not clear it. |
| [Sender identifiers](https://baileys.wiki/concepts/jids) | In groups distinguish the chat ID from the participant. Preserve alternate participant or direct IDs to resolve phone/LID differences. A display-name substring alone should never identify a critical VIP. |
| [messages.update](https://baileys.wiki/concepts/events) | Re-evaluate edits against the original key. Inspect delete-for-everyone updates. A messages.delete event can be a local deletion and does not establish an admin action. |
| [Read state and receipts](https://baileys.wiki/messaging/receipts) | Separate a linked owner's read of an incoming message from someone else's receipt for an outgoing message. Test direct and group behavior separately. Keep unknown reads and actors unknown. Only a previously cached, permitted copy can supply deleted text. |

## Severity and routing

WF-1 returns none, normal or critical. SUB-1 accepts the two alerting levels. The six categories are VIP contact, keyword, one-hour event, deletion after read, admin deletion of an owner post and skill update. Categories label the cause. They do not control phone priority.

Observed using the exported [WF-1](../n8n/workflows/wf-1-ingest-and-triage-whatsapp-events.json) Code node and [seed data](../n8n/schemas/data-tables.json), without network calls or delivery.

| Synthetic input | Observed result |
|---|---|
| Guest greeting, or Prof. Sharma greeting outside muted/archive scope | none |
| Prof. Sharma greeting in a muted group | critical VIP |
| Dr. Mehta greeting in an archived group | normal VIP |
| “deadline tomorrow” | normal keyword |
| “coupon deadline” or “No interview” | none |
| “interview next month” or “cancelled” | critical keyword |
| “Meeting in 30 minutes” | none, event parsing pending |
| Muted Prof. Sharma with “deadline”, or archived Dr. Mehta with “interview” | critical VIP, two matches coalesced |

The [dispatcher draft](../n8n/workflows/sub-1-dispatch-waaa-alert.json) tries email after both Telegram success and failure. WF-1 passes the same channel settings at both levels. The current cache flag records the decision to alert before delivery succeeds.

**Proposed policy for review**

- **None** — no notification. Still store a future event if identified.
- **Normal** — one self-chat alert. Defer routine notifications during 23:30–07:00 Asia/Kolkata.
- **Critical** — one immediate self-chat alert, even during quiet hours. No other channel or automatic fallback.
- Keep manually selected critical VIP overrides. Treat broad interview and cancellation keywords as candidates for time parsing. For an explicit distant time, send a normal notice and schedule a reminder. For an unknown time, preserve configured priority without claiming a one-hour deadline. Assess cancellation against the original event time and cancel stale reminders.
- Use the PRD's inclusive 0–60 minutes and label it “within 60 min”. Recheck every five minutes and on startup. Test 59, 60 and 61 minutes, reschedules, expired reminders and duplicate updates.

## Pilot decision

Start with [the self-chat phone checks](SELF_CHAT.md). Later use a consenting test group. Test reconnect and duplicates, then verify failures are recorded locally. Test deletion and owner-read cases separately before enabling retention.

Baileys is unofficial. [Its maintainers](https://baileys.wiki/production) describe session persistence, protocol changes and ban risk. For a business deployment requiring official support, narrow scope to approved business conversations. For either design, a sleeping PC cannot provide always-on alerts.
