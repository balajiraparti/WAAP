# API & Webhook Contracts: WAAA

> **Current scope** — [WhatsApp self-chat only](SELF_CHAT.md). This design reference includes earlier proposals. Other channels, public endpoints and hosted onboarding are deferred. Keep the old workflows unpublished.

**Version:** `1.0`
**Related Specs:** [PRD.md](./PRD.md) | [ARCHITECTURE.md](./ARCHITECTURE.md)
**Scope:** Canonical wire contracts, auth headers, error envelopes, normalized payloads, Bridge REST API, Meta Cloud API mapping, `SUB-1` interface, and the `WAAA_SKILL.md` harness mutation API.

---

## 1. Global Conventions, Auth & Error Envelopes

### 1.1 Authentication
- **Shared Secret Header (`x-waaa-secret`):** Required on all non-public n8n webhook endpoints (`WF-1`, `WF-3`, `WF-4` API routes) and protected Bridge endpoints (`GET /qr`, `POST /send`).
- **One-Time Action Token (`token` query param):** Used exclusively on `GET /webhook/waaa-revision` email links so `x-waaa-secret` never appears in URLs or browser history.
- **Public / Minimal Endpoints:** `GET /health` (Bridge, zero PII) and `GET /webhook/waaa-dashboard` (serves HTML shell; mutating actions from the UI prompt for or attach `x-waaa-secret`).

### 1.2 Standard Error Envelopes
Every API-shaped n8n workflow (`webhook` + `respondToWebhook`) and Bridge route returns structured JSON with matching HTTP status codes:

| HTTP Status | `error` Code | When Returned |
|---|---|---|
| `400` | `validation_error` | Missing required field, invalid enum, or schema mismatch |
| `401` | `unauthorized` | Missing or mismatched `x-waaa-secret` or invalid `token` |
| `404` | `not_found` | Unknown `revisionId`, `ruleKey`, or `eventId` |
| `409` | `version_conflict` / `already_processed` | Stale `expectedVersion` on `WAAA_SKILL.md` edit, or revision already resolved |
| `500` | `internal_error` | Unhandled workflow or Data Table execution failure |
| `502` | `upstream_error` | Downstream notification provider (Telegram/SMTP/Meta) rejected call |
| `503` | `bridge_unavailable` | Local Baileys socket is not `open` (triggers Telegram/Email failover in `SUB-1`) |

**Canonical `400` Validation Error Shape:**
```json
{
  "error": "validation_error",
  "message": "Invalid ingestion payload",
  "details": [
    { "field": "eventType", "issue": "must be one of: message, edit, read_receipt, delete" }
  ],
  "required_schema": {
    "source": "string",
    "eventType": "message | edit | read_receipt | delete",
    "messageId": "string",
    "chatId": "string",
    "timestamp": "ISO-8601 string"
  }
}
```

**Canonical `401` / `409` / `5xx` Error Shape:**
```json
{
  "error": "version_conflict",
  "message": "expectedVersion 4 does not match current WAAA_SKILL.md version 5",
  "retryable": true
}
```

---

## 2. Core Ingestion Webhook (`POST /webhook/waaa-ingest` — `WF-1`)

Single unified endpoint receiving normalized WhatsApp lifecycle events from the **Baileys v7 Bridge**, **Demo Simulator (`WF-4`)**, or **Meta Cloud API Adapter (`WF-META`)**.

- **Auth:** `x-waaa-secret: <WAAA_WEBHOOK_SECRET>`
- **Content-Type:** `application/json`
- **Processing Mode:** Synchronous triage and `200 OK` JSON response.
- **Idempotency:** Deduplicates on composite `(messageId, eventType)` in `WAAA Message Cache`. Repeated deliveries return `200 OK` with `"deduplicated": true` and emit zero duplicate alerts.

### 2.1 Normalized Request Schema (`IngestEvent`)

```typescript
export interface IngestEvent {
  source: 'baileys_bridge' | 'simulator' | 'meta_cloud_api' | 'android_listener';
  eventType: 'message' | 'edit' | 'read_receipt' | 'delete';
  messageId: string;                  // Unique upstream message ID (wamid / Baileys key.id)
  chatId: string;                     // JID (@g.us, @s.whatsapp.net, @lid) or simulator ID
  chatName: string;                   // Group subject or contact display name
  isGroup: boolean;
  isMuted: boolean;                   // True when muteEndTime === -1 or muteEndTime > now
  isArchived: boolean;
  senderId: string;                   // Primary sender JID/LID or phone
  senderAlt?: string | null;          // Alternate PNJID/LIDJID (Baileys participantAlt/remoteJidAlt)
  senderName: string;
  isFromMe: boolean;
  body?: string | null;               // Unwrapped text or media caption; null for read_receipt/delete
  mediaType?: 'none' | 'image' | 'video' | 'audio' | 'document' | 'sticker';
  quotedMessageId?: string | null;
  timestamp: string;                  // ISO-8601 with timezone offset
  // Delete-specific fields (required when eventType === 'delete')
  originalMessageId?: string | null;  // Target message ID being revoked
  deletedBy?: string | null;          // Revoking actor JID/LID
  deletedByAlt?: string | null;       // Alternate PN/LID of revoking actor
  deletedByAdmin?: boolean;           // True when group admin revoked another user's post
}
```

### 2.2 Required Fields by `eventType`
| `eventType` | Additional Required Fields | Validation Action on Missing |
|---|---|---|
| `message` | `senderId`, `senderName`, `isGroup`, `isFromMe` (plus `body` OR non-`none` `mediaType`) | `400 validation_error` |
| `edit` | `originalMessageId`, `body`, `senderId` | `400 validation_error` |
| `read_receipt` | `chatId`, `timestamp` (`messageId` optional; marks chat messages up to `timestamp` as `seenByUser=true`) | `400 validation_error` |
| `delete` | `originalMessageId`, `deletedBy`, `isGroup` | `400 validation_error` |

### 2.3 Synchronous `200 OK` Response Contract

```typescript
export interface IngestResponse {
  ok: true;
  deduplicated: boolean;
  messageId: string;
  eventType: 'message' | 'edit' | 'read_receipt' | 'delete';
  triaged: {
    matchedRules: string[];           // e.g. ["contact:Prof. Sharma", "keyword:interview"]
    suppressedBySkill: boolean;       // True if WAAA_SKILL.md suppression filtered it out
    isEvent: boolean;
    eventId: string | null;
    eventStatus: 'scheduled' | 'rescheduled' | 'cancelled' | null;
    withinOneHour: boolean;
    severity: 'none' | 'normal' | 'critical';
    alertDispatched: boolean;
    alertPrefix: '(WAAA)' | null;
    channelsDelivered: string[];      // e.g. ["whatsapp_self", "telegram", "email"]
    recoveredBody?: string | null;    // Populated on UC-4 / UC-5 delete recovery
    deletedByAdmin?: boolean;
  };
}
```

### 2.4 Canonical Request Examples
**A. Muted Group Urgent Event (`message`):**
```json
{
  "source": "baileys_bridge",
  "eventType": "message",
  "messageId": "3EB0A9F82C1104",
  "chatId": "100000000000003@g.us",
  "chatName": "CS-401 Placements",
  "isGroup": true,
  "isMuted": true,
  "isArchived": false,
  "senderId": "100000000000001@lid",
  "senderAlt": "12025550101@s.whatsapp.net",
  "senderName": "Prof. Sharma",
  "isFromMe": false,
  "body": "URGENT: Mock interview moved to 16:45 today (in 35 mins).",
  "mediaType": "none",
  "timestamp": "2026-12-08T16:10:00+05:30"
}
```

**B. Group Admin Deletion (`delete`):**
```json
{
  "source": "baileys_bridge",
  "eventType": "delete",
  "messageId": "REVOKE_3EB0A9F82C9911",
  "originalMessageId": "3EB0MYPOST0012",
  "chatId": "100000000000003@g.us",
  "chatName": "CS-401 Placements",
  "isGroup": true,
  "isMuted": false,
  "isArchived": false,
  "senderId": "12025550103@s.whatsapp.net",
  "senderName": "Self",
  "isFromMe": true,
  "deletedBy": "100000000000002@lid",
  "deletedByAlt": "12025550102@s.whatsapp.net",
  "deletedByAdmin": true,
  "timestamp": "2026-12-08T16:20:00+05:30"
}
```

---

## 3. Baileys v7 Companion Bridge REST API (`bridge/`)

Local Node.js (`v20+` ESM) HTTP server exposed over HTTPS tunnel for n8n Cloud.

### 3.1 `GET /health` *(Unauthenticated — Zero PII)*
- **Response (`200 OK`):**
```json
{
  "ok": true,
  "status": "open",
  "uptimeSec": 1420,
  "cachedMessages": 318,
  "cachedChats": 42
}
```
*(Allowed `status` values: `"connecting" | "open" | "close" | "logged_out"`.)*

### 3.2 `GET /qr` *(Protected — `x-waaa-secret` Required)*
- **Query Params:** `format=json` (default) | `svg` | `text`
- **Responses:**
  - When pairing QR is active (`200 OK`): `{ "ok": true, "status": "qr_ready", "qr": "<raw_qr_string>", "expiresInSec": 20 }`
  - When already connected (`200 OK`): `{ "ok": true, "status": "open", "qr": null }`
  - Unauthorized (`401`): Standard `unauthorized` envelope.

### 3.3 `POST /send` *(Protected — `x-waaa-secret` Required)*
Sends outbound `(WAAA)` notifications (defaulting to WhatsApp *"Message Yourself"* self-chat).
- **Request Body:**
```json
{
  "target": "self",
  "jid": null,
  "text": "(WAAA) [CRITICAL <1H] Interview moved to 16:45 in CS-401 Placements."
}
```
- **Contract Rules:**
  1. If `target === "self"` (or `jid` omitted), resolves destination via `jidNormalizedUser(sock.user.id)`.
  2. Automatically prepends `(WAAA) ` if `text` does not already begin with `(WAAA)`.
  3. Registers returned `msg.key.id` in the Bridge's loop-prevention LRU before `messages.upsert` fires so self-chat deliveries never re-enter `WF-1`.
- **Responses:**
  - `200 OK`: `{ "ok": true, "messageId": "BAE591...", "to": "self" }`
  - `400 validation_error`: Empty `text` or invalid `target`.
  - `503 bridge_unavailable`: Socket `status !== "open"` (n8n `SUB-1` catches via `continueErrorOutput` and continues Telegram/Email delivery).

---

## 4. Official Meta Cloud API Adapter Mapping (`WF-META`)

Optional workflow triggered by `n8n-nodes-base.whatsAppTrigger` (v1) mapping Meta's Business Platform webhooks into `IngestEvent`:

> [!NOTE]
> `n8n-nodes-base.whatsAppTrigger` handles Meta's webhook verification challenge automatically using its node ID—do not ask users for a manual verify token field.

| Meta Webhook Source Field | Mapped `IngestEvent` Field | Notes |
|---|---|---|
| `messages[0].id` | `messageId` | Prefix `meta:` optional; preserve `wamid...` for lookup |
| `messages[0].from` / `from_user_id` | `senderId`, `chatId` | Fall back to BSUID `from_user_id` when phone number omitted |
| `contacts[0].profile.name` | `senderName`, `chatName` | Fallback `"Unknown Business Contact"` |
| `messages[0].text.body` / caption | `body` | Map `messages[0].type` to `mediaType` |
| `messages[0].type === "revoke"` | `eventType: "delete"` | Maps `messages[0].revoke.original_message_id` -> `originalMessageId` (Coexistence 1:1 only) |
| `smb_message_echoes[]` | `isFromMe: true` | Mirrors 1:1 replies/revokes from WhatsApp Business app |
| Constant | `isGroup: false`, `isMuted: false`, `isArchived: false` | Meta Cloud API does not expose regular groups or mute/archive state |

**Outbound Rule (`n8n-nodes-base.whatsApp` v1.1):** Never set `recipientPhoneNumber` equal to the Business sender number (triggers Meta Error `131026`). Always target the user's separate personal WhatsApp number, using an approved template when outside the 24-hour customer service window.

---

## 5. Sub-Workflow Contract: `SUB-1: Dispatch WAAA alert`

Called via `n8n-nodes-base.executeWorkflow` (`Execute Workflow Trigger` configured in **Define Below** mode).

### 5.1 Typed Input Schema
| Field | Type | Required | Description |
|---|---|---|---|
| `severity` | `string` | Yes | `"normal"` \| `"critical"` |
| `category` | `string` | Yes | `"vip_contact"` \| `"keyword"` \| `"event_1h"` \| `"deleted_after_read"` \| `"admin_deleted"` \| `"skill_digest"` |
| `chatName` | `string` | Yes | Source group or contact name |
| `senderName` | `string` | Yes | Original sender (or actor) |
| `title` | `string` | Yes | Short headline |
| `messageBody` | `string` | Yes | Original or recovered message text |
| `eventTimeISO` | `string` | No | Resolved event timestamp if `isEvent === true` |
| `feedbackToken` | `string` | No | Single-use token for quick `Acknowledge` / `False Positive` links |
| `channels_object` | `object` | No | Optional channel overrides `{ whatsappSelf, telegram, email, twilioCall }` |

### 5.2 Return Contract
```json
{
  "ok": true,
  "formattedText": "(WAAA) [CRITICAL <1H] CS-401 Placements — Prof. Sharma: Mock interview moved to 16:45.",
  "deliveredChannels": ["telegram", "email"],
  "failedChannels": [
    { "channel": "whatsapp_self", "code": 503, "reason": "bridge_unavailable" }
  ]
}
```

---

## 6. Self-Improving `WAAA_SKILL.md` Harness & Feedback Contracts

### 6.1 `WAAA_SKILL.md` Canonical Format (`skills/waaa-user-profile/SKILL.md`)
Follows `writing-for-agents` rules: **<= 150 lines** in the core file, positive actionable rules, single source of truth, and progressive-disclosure pointers to sibling files (`references/contacts-profile.md`, `references/false-positives.md`, `references/prediction-patterns.md`).

```markdown
---
name: waaa-user-profile
description: User alert preferences, VIP precedence, active schedule context, and predictive event heuristics. Load on WF-1 message triage when contextual rules apply, and update only via WF-3 authenticated Skill Revisions.
version: 1
updatedAt: 2026-12-08T00:00:00+05:30
timezone: Asia/Kolkata
---

## Rule Precedence
Apply in strict order: `critical_override` > `allow_rule` > `active_temp_context` > `mute_suppression`.

## Active Context
- Role: Final-year CS student & job seeker.
- Quiet Hours: 23:30–07:00 IST (deliver `critical` `<1h` alerts only; batch `normal` alerts).

## High-Priority Heuristics
- Treat placement coordinators and thesis advisors as VIPs even inside muted/archived groups.
- Escalate any schedule shift ("preponed", "moved", "link active", "cancelled") occurring within 60 minutes.

## Disclosed Reference Files
- Contact weights & VIP overrides: load `references/contacts-profile.md` when evaluating sender reputation.
- Ignored spam/promo patterns: load `references/false-positives.md` before alerting on keyword matches.
- Multi-message event predictors: load `references/prediction-patterns.md` when predicting follow-up deadlines.
```

### 6.2 Feedback & Passive Signal Ingestion (`POST /webhook/waaa-feedback` — `WF-3`, `Pattern A+`)
- **Trust Boundary Enforcement:** Only accepts requests authenticated with `x-waaa-secret` (Dashboard / internal `WF-1` & Bridge telemetry) or verified Telegram Bot user ID matching the owner. Raw incoming WhatsApp chat text from third-party senders must never call this endpoint.
- **Request Body:**
```json
{
  "sourceChannel": "telegram | dashboard | internal_passive",
  "feedbackType": "explicit_chat | acknowledged | false_positive | missed_event | passive_reply_fast | passive_alert_ignored | passive_mute_changed",
  "evidenceKey": "vip_candidate:100000000000003@g.us:12025550101@s.whatsapp.net",
  "targetPattern": "12025550101@s.whatsapp.net",
  "relatedEventId": "evt_0091",
  "summaryText": "Owner replied within 4 mins in muted group CS-401 Placements",
  "expiresAt": null
}
```
- **Behavior:**
  - `explicit_chat`: Logs to `WAAA Episodic Feedback`, immediately applies safe rule/context mutation to `WAAA Skill Store` (`version + 1`), and returns an `undoToken` + `revisionId`.
  - `false_positive` / `missed_event` / `acknowledged`: Logs to `WAAA Episodic Feedback` for nightly or triggered `WF-3` reflection into `WAAA Skill Revisions` (`status: "pending"`).
  - `passive_reply_fast` / `passive_alert_ignored` / `passive_mute_changed` (`Pattern A+`): Logged passively by `WF-1`/`WF-2`/Bridge owner events; grouped by `evidenceKey` in `WF-3` and promoted into a `pending` revision only once `evidenceCount >= 3`.

### 6.3 Skill Revision Mutation & Approval (`POST` & `GET /webhook/waaa-revision`)

**Supported Structured Mutation Operations (`mutationOp`):**
- `add_rule` — adds VIP contact or keyword priority to `references/contacts-profile.md` + `WAAA Rules`
- `suppress_pattern` — adds negative pattern to `references/false-positives.md`
- `add_prediction` — adds predictive lead-time heuristic to `references/prediction-patterns.md`
- `set_temp_context` — updates `Active Context` with mandatory `expiresAt`
- `revert` — restores `previousContent` from a prior `revisionId`

**1. Programmatic `POST /webhook/waaa-revision` (`x-waaa-secret` Required):**
```json
{
  "revisionId": "rev_042",
  "action": "approve",
  "expectedVersion": 4
}
```
- **Validation:** Checks `currentVersion === expectedVersion`; returns `409 version_conflict` if stale, `409 already_processed` if not `pending` (except `action: "undo"` on the latest applied revision).

**2. 1-Click Email / Telegram Link `GET /webhook/waaa-revision`:**
- **Query Params:** `?revisionId=rev_042&action=approve|reject|undo&token=<single_use_token>`
- **Response (`200 OK`):** Returns confirmation HTML (for browser clicks from Email) or JSON when `Accept: application/json`, invalidates `token` immediately after single use (`401` on reuse).

---

## 7. Dashboard & Rule Management Endpoints (`WF-4`)

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `/webhook/waaa-dashboard` | `GET` | Public HTML shell | Serves single-page Simulator, Rule Manager, Event Log, and `WAAA_SKILL.md` Revision Viewer |
| `/webhook/waaa-rules` | `GET` | `x-waaa-secret` | Lists active `WAAA Rules`, `WAAA Events`, `WAAA Skill Store`, and pending `WAAA Skill Revisions` |
| `/webhook/waaa-rules` | `POST` | `x-waaa-secret` | `action: "upsert" \| "toggle" \| "delete"` on `WAAA Rules` (`400` on missing `ruleKey`/`pattern`) |
