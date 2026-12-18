# Data Model & n8n Workflows Specification: WAAA

> **Current scope** — [WhatsApp self-chat only](SELF_CHAT.md). This design reference includes earlier proposals. Other channels, public endpoints and hosted onboarding are deferred. Keep the old workflows unpublished.

**Version:** `1.0`
**Related Specs:** [PRD.md](./PRD.md) | [ARCHITECTURE.md](./ARCHITECTURE.md) | [API_AND_WEBHOOK_CONTRACTS.md](./API_AND_WEBHOOK_CONTRACTS.md)
**Target n8n Project / Folder:** Personal Project (`8wLhf8o6SrE60XlQ`) → Folder `WAAA Prototype`

---

## 1. n8n Built-in Data Tables (`n8n-nodes-base.dataTable` v1.1)

All runtime state lives in **7 n8n Data Tables**. Per n8n Data Table schema rules:
- `id` (bigserial), `createdAt` (timestamp), and `updatedAt` (timestamp) are **auto-managed by n8n**—never declare them in `create_data_table` or write to them on `insert`.
- Only primitive column types (`string`, `number`, `boolean`, `date`) are used; any nested object/array uses `string` with an `_object` postfix and is parsed at boundaries.
- Use `operation: 'get'` with `returnAll: true` when reading full sets (there is no `getAll` operation).

### 1.1 `WAAA Rules`
Stores contact, keyword, and group-override alert rules.

| Column | Type | Purpose / Notes |
|---|---|---|
| `ruleKey` | `string` | Unique upsert key (e.g., `contact:12025550101`, `keyword:interview`) |
| `ruleType` | `string` | `contact` \| `keyword` |
| `pattern` | `string` | Phone digits, display name, or keyword token |
| `altPattern` | `string` | Optional LID or alias for PN/LID contact matching |
| `chatScope` | `string` | `all` \| `muted_or_archived` \| `group` \| `personal` |
| `priority` | `string` | `normal` \| `critical` |
| `enabled` | `boolean` | Active flag |
| `source` | `string` | `manual` \| `ai_suggested` \| `skill_sync` |
| `matchCount` | `number` | Incremented on rule hit for pattern analytics |

### 1.2 `WAAA Message Cache`
Short-term rolling store enabling idempotency, read-state tracking (`UC-4`), and deletion recovery (`UC-4`, `UC-5`). Pruned on a 7-day rolling window by `WF-2` (excluding rows linked to active events or deletions).

| Column | Type | Purpose / Notes |
|---|---|---|
| `messageId` | `string` | Primary external lookup key (unique per message) |
| `chatId` | `string` | Normalized JID (`@g.us`, `@s.whatsapp.net`, `@lid`) |
| `chatName` | `string` | Group subject or contact name |
| `isGroup` | `boolean` | Group flag |
| `isMuted` | `boolean` | Evaluated dynamically at arrival |
| `isArchived` | `boolean` | Chat archive state at arrival |
| `senderId` | `string` | Primary JID/LID |
| `senderAlt` | `string` | Alternate PN/LID when available |
| `senderName` | `string` | Display name |
| `isFromMe` | `boolean` | True if sent by user account |
| `body` | `string` | Unwrapped text or media caption |
| `mediaType` | `string` | `none` \| `image` \| `video` \| `audio` \| `document` \| `sticker` |
| `seenByUser` | `boolean` | Flipped to `true` on `read_receipt` |
| `isDeleted` | `boolean` | Flipped to `true` on `delete` (`REVOKE`) |
| `deletedBy` | `string` | Actor JID/LID |
| `deletedByAdmin` | `boolean` | True when admin deleted user's post (`UC-5`) |
| `alertDispatched` | `boolean` | Dedup guard preventing repeat alerts |
| `messageTimestamp` | `date` | Original message timestamp |

### 1.3 `WAAA Events`
Tracks detected meetings, interviews, deadlines, and cancellations (`UC-3`).

| Column | Type | Purpose / Notes |
|---|---|---|
| `eventId` | `string` | Deterministic ID (e.g., `evt_<messageId>`) |
| `messageId` | `string` | Source `WAAA Message Cache.messageId` |
| `title` | `string` | Extracted event summary |
| `eventType` | `string` | `meeting` \| `interview` \| `deadline` \| `cancellation` |
| `eventTimeISO` | `date` | Resolved target event timestamp |
| `status` | `string` | `scheduled` \| `rescheduled` \| `cancelled` |
| `chatName` | `string` | Source chat |
| `senderName` | `string` | Source sender |
| `withinOneHour` | `boolean` | True when detected or swept within `0..60m` |
| `oneHourAlertSent` | `boolean` | Prevents duplicate `<1h` escalation from `WF-2` |
| `callTriggered` | `boolean` | True if Twilio call fired |
| `acknowledged` | `boolean` | Set true on user acknowledgment |

### 1.4 `WAAA Pattern Suggestions`
Candidate contacts, keywords, and predictive patterns discovered by `WF-3` (`UC-7`).

| Column | Type | Purpose / Notes |
|---|---|---|
| `suggestionId` | `string` | Unique suggestion ID |
| `suggestionType` | `string` | `contact` \| `keyword` \| `prediction` |
| `candidateValue` | `string` | Proposed contact, keyword, or pattern rule |
| `reason` | `string` | Human-readable evidence summary |
| `evidenceCount` | `number` | Number of supporting missed/unacked signals |
| `status` | `string` | `pending` \| `accepted` \| `rejected` |

### 1.5 `WAAA Skill Store`
Fast runtime mirror of `WAAA_SKILL.md` and its progressive-disclosure reference files (`FR-8`).

| Column | Type | Purpose / Notes |
|---|---|---|
| `skillKey` | `string` | `core` \| `contacts-profile` \| `false-positives` \| `prediction-patterns` |
| `markdownContent` | `string` | Current Markdown body (`core` capped at `<= 150` lines) |
| `version` | `number` | Monotonic optimistic lock version |
| `lineCount` | `number` | Enforces `<= 150` line budget on `core` |
| `lastReflectedAt` | `date` | Timestamp of last `WF-3` update |

### 1.6 `WAAA Episodic Feedback`
Stores authenticated user preferences, past chat context, and alert engagement outcomes.

| Column | Type | Purpose / Notes |
|---|---|---|
| `feedbackId` | `string` | Unique feedback record ID |
| `sourceChannel` | `string` | `telegram` \| `dashboard` \| `internal_passive` |
| `relatedEventId` | `string` | Optional `WAAA Events.eventId` |
| `feedbackType` | `string` | `explicit_chat` \| `acknowledged` \| `false_positive` \| `missed_event` \| `passive_reply_fast` \| `passive_alert_ignored` \| `passive_mute_changed` |
| `evidenceKey` | `string` | Grouping key for `Pattern A+` 3-strike gate (e.g., `vip_candidate:<chatId>:<senderId>`) |
| `targetPattern` | `string` | Candidate contact/keyword/scope extracted for `WF-3` |
| `summaryText` | `string` | Distilled user instruction or passive observation note |
| `expiresAt` | `date` | Optional expiry for temporary context (e.g., exam week) |
| `processedInReflection` | `boolean` | Marked `true` once evaluated by `WF-3` |

### 1.7 `WAAA Skill Revisions`
Audit log and approval queue for `WAAA_SKILL.md` changes.

| Column | Type | Purpose / Notes |
|---|---|---|
| `revisionId` | `string` | Unique revision ID (e.g., `rev_042`) |
| `skillKey` | `string` | Target key in `WAAA Skill Store` |
| `mutationOp` | `string` | `add_rule` \| `suppress_pattern` \| `add_prediction` \| `set_temp_context` \| `revert` |
| `baseVersion` | `number` | Expected version for `409` optimistic lock check |
| `proposedDiff` | `string` | Human-readable patch summary |
| `nextContent` | `string` | Full validated Markdown candidate |
| `previousContent` | `string` | Snapshot for instant `[Undo]` / rollback |
| `reason` | `string` | Evidence or user directive rationale |
| `confidence` | `number` | `0.0`–`1.0` |
| `actionToken` | `string` | Single-use URL token for 1-click Email Approve/Reject/Undo |
| `status` | `string` | `pending` \| `approved` \| `rejected` \| `reverted` |

---

## 2. n8n Workflow Topology & Build Order

Build, validate (`validate_workflow` + `get_workflow_details`), test (`test_workflow`), and publish workflows in strict dependency order:

1. **`WF-ERR`** *(no dependencies — publish first so `settings.errorWorkflow` can bind to it)*
2. **`SUB-1`** *(no workflow dependencies — required by `WF-1`, `WF-2`, `WF-3`)*
3. **`WF-1`** *(depends on `SUB-1` + Data Tables + `WF-ERR`)*
4. **`WF-2`** *(depends on `SUB-1` + Data Tables + `WF-ERR`)*
5. **`WF-3`** *(depends on `SUB-1` + Data Tables + `WF-ERR`)*
6. **`WF-4`** *(depends on `WF-1`, `WF-3` webhooks + Data Tables)*
7. **`WF-META`** *(optional adapter calling `WF-1`)*

### Shared Reliability & Readability Standards
- **Node Groups:** Any workflow exceeding 7 top-level boxes wraps logical stages into named groups (2–4 word outcome titles, `<= 145` char descriptions).
- **Network Retries:** Every HTTP Request, Telegram, Email, WhatsApp, and Twilio node sets `retryOnFail: true`, `maxTries: 3`, `waitBetweenTries: 5000`, and `onError: 'continueErrorOutput'`.
- **Direct Column Mapping:** Map directly inside `n8n-nodes-base.dataTable` (`defineBelow`)—never insert redundant `Set` nodes upstream of Data Table writes.

---

## 3. Detailed Workflow Blueprints

### 3.1 `WF-ERR: Handle WAAA workflow errors`
- **Trigger:** `n8n-nodes-base.errorTrigger` (v1)
- **Nodes:**
  1. `Error Trigger` → receives `{ execution.id, execution.url, workflow.name, execution.error.message }`.
  2. `Format Error Alert` (`n8n-nodes-base.code` or expression directly in comms nodes) → sends `(WAAA) [SYSTEM ERROR]` summary via Telegram (`n8n-nodes-base.telegram` v1.2) and/or Email (`n8n-nodes-base.emailSend` v2.1) with `onError: 'continueRegularOutput'`.

---

### 3.2 `SUB-1: Dispatch WAAA alert`
- **Trigger:** `n8n-nodes-base.executeWorkflowTrigger` (v1.3) in **Define Below** mode (contract in [API_AND_WEBHOOK_CONTRACTS.md §5](./API_AND_WEBHOOK_CONTRACTS.md)).
- **Design Note:** n8n executes fan-out branches sequentially top-to-bottom. Wire guaranteed low-latency channels (`Telegram`, `Email`) first, followed by `WhatsApp Self-Chat` (`httpRequest` to Bridge `POST /send`) and conditional `Twilio Voice Call` (`n8n-nodes-base.twilio` v1, only when `severity === 'critical'` and Twilio is enabled).
- **Flow:**
  1. `When Executed by Another Workflow` (`executeWorkflowTrigger`)
  2. `Format (WAAA) Payload` (`code` node) — builds canonical `(WAAA) [<SEVERITY>] <chatName> — <senderName>: <messageBody>` and appends 1-click `[Ack]` / `[False Positive]` feedback URLs.
  3. **Channel Delivery Stage** (each node has `onError: 'continueErrorOutput'` wired into a convergence `Merge` / collector so one down channel never aborts others):
     - `Send Telegram Alert` (`n8n-nodes-base.telegram`, `resource: 'message'`, `operation: 'sendMessage'`)
     - `Send Email Alert` (`n8n-nodes-base.emailSend`, `operation: 'send'`)
     - `IF Bridge Self-Chat Enabled` (`n8n-nodes-base.if`) → `Send Bridge Self-Chat` (`n8n-nodes-base.httpRequest` `POST <BRIDGE_URL>/send`)
     - `IF Critical Call Enabled` (`n8n-nodes-base.if`, `severity === 'critical'`) → `Make Twilio Call` (`n8n-nodes-base.twilio`, `resource: 'call'`, `operation: 'make'`)
  4. `Return Alert Result` (`n8n-nodes-base.set`, explicit sub-workflow return boundary) — returns `{ ok, formattedText, deliveredChannels, failedChannels }`.

---

### 3.3 `WF-1: Ingest and triage WhatsApp events`
- **Trigger:** `n8n-nodes-base.webhook` (v2.3) — `POST /waaa-ingest`, `responseMode: 'responseNode'`.
- **Node Groups (4 Groups):**
  1. **`Authenticate and validate`**:
     - Native Trigger `authentication: 'headerAuth'` (`httpHeaderAuth` credential `WAAA Webhook Secret`) rejects missing/mismatched `x-waaa-secret` with HTTP `401` before node execution (avoids storing secrets in `$vars`).
     - `Validate Ingest Schema` (`set` v3.5 validation IIFE checking `source`, `eventType`, `messageId`, `chatId`, `timestamp`, and `eventType`-specific fields) → `If Schema Valid` (`if` v2.4, `false` → `Respond Bad Request` `400`).
     - `Route By Event Type` (`switch` v3.5 on `eventType`: `message`, `edit`, `read_receipt`, `delete`, with `options.fallbackOutput: 'extra'` → `400`).
  2. **`Triage incoming message`** (`message` & `edit` branches):
     - `Lookup Duplicate Cache` (`dataTable` `get` on `messageId`) → `If Already Processed` (`if`: when `eventType === 'message'` and cached, short-circuit with `deduplicated: true`).
     - `Upsert Message Cache` (`dataTable` `upsert` on `messageId`).
     - `Load Active Rules` (`dataTable` `get`, `returnAll: true` on `WAAA Rules`) + `Load Skill Core` (`dataTable` `get` on `skillKey = 'core'` in `WAAA Skill Store`).
     - `Evaluate Rules and Event` (`code` node + optional pluggable AI extractor hook):
       - Checks `UC-1` (VIP contact PN/LID/name in muted/archived group), `UC-2` (word-boundary keyword match minus `WAAA_SKILL.md` suppressions), and `UC-3` (deterministic time/date + cancellation/reschedule parser in user timezone, computing `minutesUntilEvent` and `withinOneHour`).
       - *(Optional Pluggable AI Slot: `@n8n/n8n-nodes-langchain.informationExtractor` v1.2 or `agent` v3.1 with `outputParserStructured` `autoFix: true` runs when soft event cues appear and LLM is enabled.)*
     - `IF Event Detected` (`if`) → `Upsert WAAA Events` (`dataTable` `upsert` on `eventId`).
     - `IF Alert Needed` (`if`) → `Execute SUB-1` (`executeWorkflow`).
     - *(Pattern A+ Passive Hook)* When `isFromMe === true` in a muted/archived group and message quotes or replies within `<= 10m` of a recent cached sender, log `passive_reply_fast` (`evidenceKey = vip_candidate:<chatId>:<targetSenderId>`) into `WAAA Episodic Feedback`.
  3. **`Process read and delete`** (`read_receipt` & `delete` branches):
     - **`read_receipt`:** `Update Seen Messages` (`dataTable` `update` matching `chatId` where `seenByUser === false` and `messageTimestamp <= timestamp` → `seenByUser: true`).
     - **`delete`:** `Fetch Cached Original` (`dataTable` `get` on `originalMessageId`) → `Evaluate Deletion Alert` (`code` node checking `UC-5` `isFromMe && isGroup && deletedByAdmin` vs `UC-4` `!isFromMe && seenByUser`, gracefully handling cache misses) → `Mark Cache Deleted` (`dataTable` `update`) → `IF Deletion Alert Needed` → `Execute SUB-1`.
  4. **`Return triage response`**:
     - `Respond 200 Triage Summary` (`respondToWebhook` v1.5) returning the `IngestResponse` JSON.
     - Single `Respond Error 5xx` (`respondToWebhook` with expression-driven `Response Code`) wired to `onError: 'continueErrorOutput'` of all fallible Data Table / `executeWorkflow` nodes.

---

### 3.4 `WF-2: Check upcoming 1-hour events`
- **Trigger:** `n8n-nodes-base.scheduleTrigger` (v1.4) — runs every **5 minutes**.
- **Flow:**
  1. `Load Unalerted Events` (`dataTable` `get` on `WAAA Events`, `returnAll: true`).
  2. `Filter Entering 60m Window` (`code` node using Luxon `$now`): selects rows where `status !== 'cancelled' && !oneHourAlertSent && 0 <= diffMinutes(eventTimeISO, now) <= 60`.
  3. `IF Due Events Exist` (`if` `items.length > 0`) → `Execute SUB-1` (`severity: 'critical'`, `category: 'event_1h'`) → `Mark One-Hour Alert Sent` (`dataTable` `update` `withinOneHour: true, oneHourAlertSent: true`).
  4. **Daily Pruning Guard:** On runs at `03:00`–`03:05`, `deleteRows` on `WAAA Message Cache` where `createdAt < $now.minus({ days: 7 })` and `isDeleted === false` (keeps cache bounded).

---

### 3.5 `WF-3: Analyze patterns and evolve SKILL.md` (`Pattern A+`)
- **Triggers (converging cleanly into `WF-3`):**
  1. `Schedule Trigger` (daily at `21:00` IST) — automated pattern reflection (`UC-7`).
  2. `Webhook POST /waaa-feedback` — explicit user feedback & alert reaction callbacks (`explicit_chat`, `acknowledged`, `false_positive`, `missed_event`).
  3. `Webhook POST & GET /waaa-revision` — 1-click Approve / Reject / Undo on `WAAA Skill Revisions` (with `x-waaa-secret` on `POST` and single-use `actionToken` on `GET`).
  4. *(Optional)* `Telegram Trigger` (`n8n-nodes-base.telegramTrigger` v1.5) restricted strictly to owner `chat.id` for conversational memory & preference commands.
- **Reflection Logic:**
  - Reads `WAAA Episodic Feedback` (`processedInReflection === false`, including Bridge `passive_mute_changed` events), scans `WAAA Message Cache` for `> 24h` unacknowledged `normal` alerts (`passive_alert_ignored`), and loads `WAAA Events` & `WAAA Skill Store`.
  - Groups unprocessed `WAAA Episodic Feedback` rows by `evidenceKey`: promotes `passive_*` candidates **only when `evidenceCount >= 3`** (3-strike gate) and flags unused auto-promoted rules (`14d` stale -> `30d` disabled) per Hermes Curator lifecycle (plus optional pluggable `@n8n/n8n-nodes-langchain.agent` v3.1 + `outputParserStructured` for semantic synthesis).
  - Writes candidate rules to `WAAA Pattern Suggestions` and minimal Markdown patch candidates (`<= 150` lines enforced for `core`) to `WAAA Skill Revisions` with a fresh `actionToken`, then notifies via `SUB-1` (`category: 'skill_digest'`).

---

### 3.6 `WF-4: Serve WAAA demo dashboard and rules API`
- **Triggers:**
  - `GET /waaa-dashboard` (`webhook` + `respondToWebhook` returning `text/html` single-page app).
  - `GET /waaa-rules` & `POST /waaa-rules` (`webhook` + `x-waaa-secret` check + `dataTable` CRUD on `WAAA Rules` + read views of `WAAA Events`, `WAAA Skill Store`, `WAAA Skill Revisions`).
- **UI Features:**
  - **7-Scenario 1-Click Simulator** (fires realistic payloads into `POST /webhook/waaa-ingest` and renders the live `200 OK` triage JSON).
  - **Rule Manager** (add/toggle VIP contacts & keywords).
  - **Live Inspector** (upcoming `<1h` events, recovered deleted messages, and pending `WAAA_SKILL.md` diffs with 1-click Approve/Reject/Undo).

---

### 3.7 `WF-META: Normalize Meta WhatsApp Cloud API webhook` *(Optional)*
- **Trigger:** `n8n-nodes-base.whatsAppTrigger` (v1, subscribed to `messages`).
- **Nodes:** `Normalize Meta Payload` (`code` mapping `messages`, `contacts`, BSUID `from_user_id`, `revoke`, and `smb_message_echoes` per [API_AND_WEBHOOK_CONTRACTS.md §4](./API_AND_WEBHOOK_CONTRACTS.md)) → `POST` to `WF-1` (`httpRequest` with `x-waaa-secret`).
