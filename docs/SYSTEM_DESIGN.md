# System Design Document (HLD & LLD): WAAA

> **Current scope** — [WhatsApp self-chat only](SELF_CHAT.md). This design reference includes earlier proposals. Other channels, public endpoints and hosted onboarding are deferred. Keep the old workflows unpublished.

**Document Version:** `1.0`
**Related Specs:** [PRD.md](./PRD.md) | [ARCHITECTURE.md](./ARCHITECTURE.md) | [API_AND_WEBHOOK_CONTRACTS.md](./API_AND_WEBHOOK_CONTRACTS.md) | [DATA_MODEL_AND_WORKFLOWS.md](./DATA_MODEL_AND_WORKFLOWS.md)
**Scope:** Complete High-Level Design (HLD) and Low-Level Design (LLD) detailing all internal modules, state machines, algorithms, cross-feature interactions, concurrency controls, and failure recovery paths.

---

# Part I — High-Level Design (HLD)

## 1. Subsystem Decomposition & External Interactions

WAAA is organized into **9 cohesive subsystems (`S1`–`S9`)** communicating over authenticated JSON webhooks, n8n sub-workflow calls, and n8n Data Tables.

```mermaid
flowchart TB
    subgraph External["External Systems and Channels"]
        WAWeb["WhatsApp Web Servers (Multi-Device Protocol)"]
        MetaAPI["Meta WhatsApp Cloud API (Optional)"]
        TGBot["Telegram Bot API"]
        SMTP["Email Server (SMTP / Gmail)"]
        Twilio["Twilio Voice API (Optional)"]
        GitHub["GitHub Source Repository"]
    end

    subgraph Edge["Ingestion and Edge Layer"]
        S1["S1: Baileys v7 Bridge (Node.js ESM)"]
        S2["S2: HTTPS Tunnel and Webhook Auth Gate"]
        S7["S7: WF-4 Control Dashboard and Demo Simulator"]
        SMeta["WF-META: Cloud API Normalizer"]
    end

    subgraph Orchestration["n8n Core Engine"]
        S3["S3: WF-1 Ingest and Triage Engine"]
        S4["S4: WF-2 1-Hour Countdown and Pruner"]
        S5["S5: SUB-1 Multi-Channel Alert Dispatcher"]
        S6["S6: WF-3 SKILL.md Reflector and Feedback"]
        S9["S9: WF-ERR Global Error Handler"]
    end

    subgraph Persistence["S8: Persistence and Memory Tier"]
        DT_Ops["Operational Tables (Rules, Cache, Events, Suggestions)"]
        DT_Mem["Harness Tables (Skill Store, Episodic Feedback, Revisions)"]
        LocalStore["Bridge Local State (auth_info, getMessage Store, Group Cache)"]
    end

    WAWeb <--> S1
    S1 <--> LocalStore
    S1 -->|Normalized POST| S2
    S7 -->|Simulated POST| S2
    MetaAPI --> SMeta --> S2

    S2 --> S3
    S3 <--> DT_Ops
    S3 -->|Read Only| DT_Mem
    S3 --> S5

    S4 <--> DT_Ops
    S4 --> S5

    TGBot -->|Owner Commands / Callbacks| S6
    S7 -->|Feedback / Approve| S6
    S6 <--> DT_Mem
    S6 --> DT_Ops
    S6 --> S5

    S5 -->|POST /send via Tunnel| S1
    S5 --> TGBot
    S5 --> SMTP
    S5 -.-> Twilio

    S3 -.->|Failure| S9
    S4 -.->|Failure| S9
    S6 -.->|Failure| S9
    S9 --> TGBot
    DT_Mem -.->|Source Export| GitHub
```

### Subsystem Directory
| ID | Subsystem | Runtime | Primary Responsibility |
|---|---|---|---|
| **S1** | Baileys v7 Companion Bridge | Local Node.js `v20+` ESM | QR/session auth, PN/LID resolution, mute/archive tracking, `REVOKE`/admin check, self-chat `/send` |
| **S2** | Edge & Auth Gate | `cloudflared` + `WF-1`/`WF-3` entry | TLS termination, `x-waaa-secret` check, single-use `token` validation, schema validation |
| **S3** | Ingest & Triage Engine | n8n `WF-1` | Idempotency, contact/keyword/skill evaluation, event/time extraction, delete recovery |
| **S4** | Countdown & Pruner | n8n `WF-2` (5-min cron) | Fires `CRITICAL` alerts when stored events enter `0..60m`; prunes 7-day cache |
| **S5** | Alert Dispatcher | n8n `SUB-1` | `(WAAA)` formatting, sequential channel routing with per-node error isolation |
| **S6** | `SKILL.md` Reflector | n8n `WF-3` | Collects user feedback, proposes version-locked `WAAA_SKILL.md` diffs, handles Approve/Undo |
| **S7** | Dashboard & Simulator | n8n `WF-4` | Browser control panel, rule CRUD API, 1-click 7-scenario simulator |
| **S8** | Persistence & Memory | 7 n8n Data Tables + Bridge store | Fast runtime state (`<20ms`), 3-tier memory separation |
| **S9** | Global Error Handler | n8n `WF-ERR` (`errorTrigger`) | Captures uncaught production execution crashes and notifies owner |

---

## 2. Feature-to-Subsystem Interaction Matrix

This matrix shows how every product feature traverses the subsystems end-to-end:

| Feature / Scenario | Producer (`S1`/`S7`) | Auth & Validation (`S2`) | Triage & State (`S3`, `S4`, `S8`) | Learning (`S6`) | Delivery (`S5`) |
|---|---|---|---|---|---|
| **UC-1: Muted/Archived VIP Contact** | Emits `isMuted`, `isArchived`, `senderId`, `senderAlt` | Validates `x-waaa-secret` & `message` schema | Matches `WAAA Rules` (`contact`) + `contacts-profile.md` bypassing mute | Logs `matchCount`; `WF-3` refines sender weights | Coalesced `(WAAA)` alert to TG, Email, Self-Chat |
| **UC-2: Keyword Alerts (Any Chat)** | Unwraps text/caption/edit body | Validates schema | Word-boundary match minus `false-positives.md` suppressions | User marks false positives → suppressed in future | `(WAAA)` alert with matched keyword tags |
| **UC-3: `<1h` Events & Cancellations** | Emits arrival or `edit` timestamp | Validates schema | `WF-1` extracts & saves `WAAA Events`; `WF-2` sweeps every 5m | `prediction-patterns.md` boosts lead-time cues | `CRITICAL` alert + optional Twilio voice call |
| **UC-4: Post-Read Deletion** | Emits `read_receipt` then `delete` (`REVOKE`) | Validates `read_receipt` & `delete` | Updates `seenByUser=true`, looks up cached `body` | Feedback records utility of recovery | `(WAAA) [DELETED AFTER READ]` with recovered text |
| **UC-5: Admin Deletion of Own Post** | Resolves `deletedBy` vs self & `groupMetadata` admins | Validates `delete` | Checks `isFromMe && isGroup && deletedByAdmin` | — | `(WAAA) [ADMIN DELETED YOUR MESSAGE]` |
| **UC-6: `(WAAA)` Multi-Channel + Self-Chat** | Bridge exposes `POST /send` (loop-guarded) | Bridge verifies `x-waaa-secret` | `SUB-1` formats `(WAAA)` prefix & feedback links | Feedback links carry `relatedEventId` | Parallel failover across TG, Email, WhatsApp, Twilio |
| **UC-7: `SKILL.md` Self-Improvement (`Pattern A+`)** | User feedback (TG / `WF-4`) + owner passive habits (`isFromMe` fast reply, ignored alerts, mute changes) | Authenticated TG owner ID, `x-waaa-secret`, or `actionToken` | Groups `WAAA Episodic Feedback` by `evidenceKey`; checks `evidenceCount >= 3` | `WF-3` generates diff (`expectedVersion`), enforces Curator `14d/30d` decay | Sends `(WAAA) Skill Update` `[Approve]`/`[Undo]` |

---

## 3. Cross-System Trust Zones & Data Classification

| Zone | Trust Level | Allowed Inputs | Allowed State Writes | Prohibited Actions |
|---|---|---|---|---|
| **Zone A: WhatsApp Network** | Untrusted | External messages, group posts, revokes | None directly | Cannot invoke `WF-3`, cannot alter `WAAA_SKILL.md` or `WAAA Rules` |
| **Zone B: Local Bridge (`S1`)** | Semi-Trusted (Owner Device) | WhatsApp Web frames + n8n `POST /send` | Local `auth_info/`, message/chat cache | Never stores n8n DB credentials; drops `(WAAA)` echoes |
| **Zone C: n8n Core (`S3`–`S6`)** | Trusted Runtime | Validated `x-waaa-secret` webhooks & owner TG ID | `S8` Data Tables | Must validate schema (`400`) and enforce `expectedVersion` (`409`) |

---

# Part II — Low-Level Design (LLD)

## 4. Module LLD: Baileys v7 Companion Bridge (`bridge/src/`)

### 4.1 Internal Module Structure
```text
bridge/src/
├── index.js               # Bootstrap, graceful shutdown (SIGINT/SIGTERM), wires modules
├── config.js              # Env validation (WAAA_WEBHOOK_URL, WAAA_WEBHOOK_SECRET, PORT, TZ)
├── store.js               # Persistent message store (getMessage), chats Map, group metadata cache, sent-ID LRU
├── jid-resolver.js        # PN/LID resolution, areJidsSameUser, admin detection, text/caption unwrapper
├── whatsapp-client.js     # makeWASocket setup, ev.process listener, reconnect & QR lifecycle
├── webhook-forwarder.js   # Retrying HTTP POST client to WF-1 with exponential backoff
└── http-server.js         # Express/Node HTTP API (GET /health, GET /qr, POST /send)
```

### 4.2 Socket Lifecycle State Machine (`whatsapp-client.js`)

```mermaid
stateDiagram-v2
    [*] --> INIT
    INIT --> CONNECTING: Load useMultiFileAuthState
    CONNECTING --> QR_READY: connection.update emits qr
    QR_READY --> RESTART_REQUIRED: User scans QR (close 515)
    RESTART_REQUIRED --> CONNECTING: Auto-reconnect with saved creds
    CONNECTING --> OPEN: connection === 'open'
    OPEN --> RECONNECTING: Transient network close (!loggedOut)
    RECONNECTING --> CONNECTING: Backoff 2s..30s
    OPEN --> LOGGED_OUT: DisconnectReason.loggedOut (401)
    QR_READY --> LOGGED_OUT: DisconnectReason.loggedOut
    LOGGED_OUT --> [*]: Halt loop + alert owner via Telegram/Email
```

### 4.3 `store.js` Low-Level Data Structures
- **Message Store (`getMessage` requirement for Baileys v7.2.0):**
  - Composite key: `` `${jidNormalizedUser(key.remoteJid)}:${key.id}:${key.fromMe ? 'me' : 'them'}` ``
  - Backed by an in-memory `Map` flushed periodically (or SQLite `better-sqlite3`) capped at `10,000` recent messages so memory stays `< 50 MB`.
  - Required by `makeWASocket({ getMessage })` so WhatsApp decrypt retries and poll votes succeed.
- **Chat State Map (`chatsMap`):**
  - Populated from `messaging-history.set`, `chats.upsert`, `chats.update`.
  - Dynamic mute evaluation at read time:
    ```js
    function isChatMuted(chat) {
      if (!chat || chat.muteEndTime == null) return false;
      const end = Number(chat.muteEndTime);
      return end === -1 || end > Date.now();
    }
    ```
- **Group Metadata Cache (`groupCache`):**
  - `new NodeCache({ stdTTL: 300, useClones: false })` passed to `cachedGroupMetadata`.
  - Updated automatically on `groups.update` and `group-participants.update`.
- **Self-Chat Loop-Guard LRU (`sentByWaaaIds`):**
  - Bounded `Set` (`max 500` IDs). Every `POST /send` records `sentMsg.key.id` immediately; `messages.upsert` drops any message whose ID is in `sentByWaaaIds` OR whose text starts with `(WAAA)`.

### 4.4 `jid-resolver.js` Algorithms

#### A. Message Text & Media Unwrapping
```js
function extractContent(waMessage) {
  let content = waMessage?.message;
  if (!content) return { body: null, mediaType: 'none', isEdit: false };

  // Unwrap nested wrappers
  if (content.ephemeralMessage?.message) content = content.ephemeralMessage.message;
  if (content.viewOnceMessage?.message) content = content.viewOnceMessage.message;
  if (content.viewOnceMessageV2?.message) content = content.viewOnceMessageV2.message;

  let isEdit = false;
  let originalMessageId = null;
  if (content.editedMessage?.message) {
    isEdit = true;
    originalMessageId = content.protocolMessage?.key?.id ?? null;
    content = content.editedMessage.message;
  }

  if (content.conversation) return { body: content.conversation, mediaType: 'none', isEdit, originalMessageId };
  if (content.extendedTextMessage?.text) return { body: content.extendedTextMessage.text, mediaType: 'none', isEdit, originalMessageId };
  if (content.imageMessage) return { body: content.imageMessage.caption ?? '[Image]', mediaType: 'image', isEdit, originalMessageId };
  if (content.videoMessage) return { body: content.videoMessage.caption ?? '[Video]', mediaType: 'video', isEdit, originalMessageId };
  if (content.documentMessage) return { body: content.documentMessage.caption ?? `[Document: ${content.documentMessage.fileName ?? 'file'}]`, mediaType: 'document', isEdit, originalMessageId };
  if (content.audioMessage) return { body: '[Voice/Audio Message]', mediaType: 'audio', isEdit, originalMessageId };
  return { body: null, mediaType: 'none', isEdit, originalMessageId };
}
```

#### B. Revoke & Group Admin Deletion Detection (`REVOKE`)
When `msg.message?.protocolMessage` has `type === proto.Message.ProtocolMessage.Type.REVOKE` (`0`) or `'REVOKE'`:
1. Extract `revokedKey = protocolMessage.key`.
2. Resolve self identities: `selfPn = jidNormalizedUser(sock.user?.id)` and `selfLid = jidNormalizedUser(sock.user?.lid)`.
3. Resolve revoker actor (`revoker = msg.key.participant || msg.key.remoteJid`, `revokerAlt = msg.key.participantAlt || null`).
4. Check `isRevokedBySelf = areJidsSameUser(revoker, selfPn) || (selfLid && areJidsSameUser(revoker, selfLid)) || (revokerAlt && areJidsSameUser(revokerAlt, selfPn))`.
5. Look up cached original message `orig = getStoredMessage(revokedKey)`:
   - If `isGroup && orig?.key?.fromMe && !isRevokedBySelf`:
     - Fetch `meta = await sock.groupMetadata(chatId)` (from `groupCache` or network).
     - Check whether `revoker` or `revokerAlt` matches a participant in `meta.participants` where `p.admin === 'admin' || p.admin === 'superadmin'`.
     - Set `deletedByAdmin = true` and `isFromMe = true`!

---

## 5. Module LLD: `WF-1` Triage, Event Parser & Precedence Engine

### 5.1 Triage Decision Flow (`message` & `edit` branches)

```mermaid
flowchart TD
    In["Validated IngestEvent"] --> Dedup{"Exists in WAAA Message Cache?"}
    Dedup -->|Yes and eventType=message| RetDup["Return 200 deduplicated=true"]
    Dedup -->|No or edit| WriteCache["Upsert WAAA Message Cache"]
    WriteCache --> Load["Load WAAA Rules + WAAA Skill Store (core)"]
    Load --> Eval["Run Rule and Precedence Evaluator"]
    Eval --> Temp["Run Temporal Event and Cancellation Parser"]
    Temp --> BranchEvent{"isEvent == true?"}
    BranchEvent -->|Yes| UpsertEvt["Upsert WAAA Events"]
    BranchEvent -->|No| SkipEvt["Continue"]
    UpsertEvt --> AlertCheck{"alertNeeded?"}
    SkipEvt --> AlertCheck
    AlertCheck -->|Yes| CallSub["Execute SUB-1 Dispatch WAAA Alert"]
    AlertCheck -->|No| Done200["Respond 200 OK Triage Summary"]
    CallSub --> MarkAlert["Update alertDispatched=true"] --> Done200
```

### 5.2 Rule Precedence & Matching Algorithm
1. **Normalize Inputs:** Lowercase `body`, extract word tokens, normalize `senderId`/`senderAlt` (strip non-digits for PN matching; lowercase JID for LID matching).
2. **Contact Match (`UC-1`):**
   - Match active `WAAA Rules` (`ruleType === 'contact'`) where `pattern` or `altPattern` matches `senderId`, `senderAlt`, or normalized `senderName`.
   - Scope check: if `chatScope === 'muted_or_archived'`, require `isMuted || isArchived`; if `'all'`, match anywhere.
3. **Keyword Match (`UC-2`):**
   - Compile safe regex `\b${escapeRegex(pattern)}\b` (`i` flag) against `body`.
   - Reject negative context false positives (`/\b(not|no|never|cancel(?:led)?\s+not)\b/i` adjacent to event word—note `"cancelled"` itself IS an explicit high-priority event trigger!).
4. **Apply `WAAA_SKILL.md` Precedence (`critical_override > allow_rule > active_temp_context > mute_suppression`):**
   - Check active `false-positives` suppressions from `WAAA Skill Store`.
   - If suppressed *and* **neither** `critical_override` **nor** `<1h` urgent event matched, set `suppressedBySkill = true` and suppress non-critical notification.
5. **Coalesce:** Combine all matched rules (`matchedRules[]`) and event flags into **one single alert call** to `SUB-1` with severity `max(rulePriorities, withinOneHour ? 'critical' : 'normal')`.

### 5.3 Deterministic Event & `<1 Hour` Time Parser (`UC-3`)
1. **Event Signal Detection:**
   - Keywords: `meeting | interview | viva | deadline | submission | exam | standup | sync | call | demo`
   - Action modifiers: `scheduled | moved | rescheduled | preponed | postponed | cancelled | starts | due`
2. **Timestamp Resolution (in `WAAA_TIMEZONE`, e.g. `Asia/Kolkata` via Luxon):**
   - *Relative offset:* `/\bin\s+(\d{1,3})\s*(min|mins|minutes|hr|hrs|hour|hours)\b/i` → `msgTime.plus(...)`.
   - *Explicit clock time:* `/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i` + date hint (`today | tomorrow | <weekday> | <DD MMM>`).
   - *Ambiguous AM/PM disambiguation:* If `am/pm` omitted (e.g., `"at 5"` when message sent at `16:15`), evaluate `5:00 AM` vs `5:00 PM` and pick the earliest candidate `>= msgTime - 5m`.
3. **Cancellation / Reschedule Correlation (`EC-16`):**
   - When `status === 'cancelled'` or `'rescheduled'`, query `WAAA Events` for open events in the same `chatName` on the same calendar day (`eventTimeISO` within ±12h), update the existing row's `status` (preventing stale `WF-2` alarms), and force immediate alert if within 60m or cancellation of a tracked event.
4. **Pluggable LLM Hook (Stage 2):**
   - If an event cue exists *but* deterministic time parsing yields `null` (e.g., *"wrap up before dinner"* or complex multi-sentence prose) and an LLM credential/Gateway Credit is configured, invoke `@n8n/n8n-nodes-langchain.informationExtractor` (`outputParserStructured`, `autoFix: true`) with `WAAA_SKILL.md` context.

---

## 6. Deletion Recovery & Admin Detection State Machine (`UC-4`, `UC-5`)

```mermaid
stateDiagram-v2
    [*] --> CACHED_UNSEEN: message arrives (seenByUser=false)
    CACHED_UNSEEN --> CACHED_SEEN: read_receipt arrives (seenByUser=true)
    CACHED_UNSEEN --> EDITED: edit arrives (update body and re-triage)
    CACHED_SEEN --> EDITED: edit arrives (update body and re-triage)

    CACHED_UNSEEN --> SILENT_REVOKE: delete (!isFromMe && !deletedByAdmin)
    CACHED_SEEN --> ALERT_UC4: delete (!isFromMe) -> (WAAA) [DELETED AFTER READ]
    CACHED_UNSEEN --> ALERT_UC5: delete (isFromMe && isGroup && deletedByAdmin)
    CACHED_SEEN --> ALERT_UC5: delete (isFromMe && isGroup && deletedByAdmin)

    SILENT_REVOKE --> PRUNED: 7-day cleanup
    ALERT_UC4 --> PRUNED: Retain 7d+ audit or manual archive
    ALERT_UC5 --> PRUNED: Retain 7d+ audit or manual archive
```

### Exhaustive Branch Table for `eventType === 'delete'`
| Cached Row Found? | `cached.isFromMe` | `isGroup` | `deletedByAdmin` | `cached.seenByUser` | Action & Output |
|---|---|---|---|---|---|
| **Yes** | `true` | `true` | `true` | Any | **UC-5:** Alert `(WAAA) [ADMIN DELETED YOUR MESSAGE]` + `cached.body` |
| **Yes** | `true` | Any | `false` | Any | Self-deleted own message → mark `isDeleted=true`, **no alert** |
| **Yes** | `false` | Any | Any | `true` | **UC-4:** Alert `(WAAA) [DELETED AFTER READ]` + `cached.body` |
| **Yes** | `false` | Any | Any | `false` | Unseen before deletion → mark `isDeleted=true`, **no alert** (`T-09`) |
| **No (`EC-21`)** | `isFromMe` (payload) | `isGroup` | `true` | Unknown | Graceful fallback `(WAAA)` alert noting original text was outside cache window |
| **No (`EC-21`)** | `false` | Any | `false` | Unknown | Log deletion metadata safely, **no crash** |

---

## 7. Notification Delivery & Failover LLD (`SUB-1`)

1. **Formatting & Quick-Feedback Tokens:**
   - Generate a random 128-bit `feedbackToken` linked to `eventId` / `messageId`.
   - Format prefix deterministically:
     - `critical` `<1h`: `(WAAA) [CRITICAL <1H]`
     - `admin_deleted`: `(WAAA) [ADMIN DELETED YOUR MESSAGE]`
     - `deleted_after_read`: `(WAAA) [DELETED AFTER READ]`
     - `normal`: `(WAAA) [ALERT]`
2. **Sequential Fail-Safe Execution (n8n runs branches top-to-bottom):**
   - **Node 1:** Telegram (`sendMessage`) with inline `[Ack]` / `[False Positive]` links → `retryOnFail: true (3x, 5000ms)`, `onError: 'continueErrorOutput'` → captures error into `failedChannels[]` without halting.
   - **Node 2:** Email (`emailSend`) → `retryOnFail: true`, `onError: 'continueErrorOutput'` → captures error without halting.
   - **Node 3 (if `WAAA_BRIDGE_URL` set):** HTTP `POST /send` (`x-waaa-secret`) → `onError: 'continueErrorOutput'` → on `503`, logs `{ channel: "whatsapp_self", code: 503 }` and continues cleanly.
   - **Node 4 (if `severity === 'critical'` & Twilio enabled):** `twilio` (`call:make`) → `onError: 'continueErrorOutput'`.
3. **Final Return:** `Set` node aggregates `deliveredChannels` and `failedChannels` into the `SUB-1` return object.

---

## 8. `WF-2` Countdown Sweep & `WF-3` `SKILL.md` Reflector LLD

### 8.1 `WF-2` Sweep Algorithm (Every 5 Minutes)
- Fetch all `WAAA Events` where `oneHourAlertSent === false` and `status !== 'cancelled'`.
- For each row, compute `deltaMin = DateTime.fromISO(eventTimeISO).diff(DateTime.now().setZone(TZ), 'minutes').minutes`.
- Trigger `SUB-1` (`severity: 'critical'`, `category: 'event_1h'`) strictly when `0 <= deltaMin <= 60`, then immediately `update` row `withinOneHour: true, oneHourAlertSent: true`.
- At `03:00–03:05`, run `deleteRows` on `WAAA Message Cache` where `createdAt < now - 7 days` and `isDeleted === false`.

### 8.2 `WF-3` Safe Reflection, 3-Strike Gate & Revision Locking (`Pattern A+`)
1. **Input Gate (`EC-24`) & 3-Strike Confidence Threshold:**
   - Accepts **only** `WF-3` scheduled runs, `POST /waaa-feedback` (`x-waaa-secret`), `POST/GET /waaa-revision` (`x-waaa-secret` or single-use `actionToken`), owner-allowlisted `Telegram Trigger`, or internal owner-action passive telemetry (`passive_reply_fast`, `passive_alert_ignored`, `passive_mute_changed`).
   - Groups candidate passive rows by `evidenceKey` and promotes into `WAAA Skill Revisions` **only when `evidenceCount >= 3`**; decays unused auto-promoted rules after `14d` stale / `30d` disabled (Hermes Curator pattern).
2. **Line-Budget & Progressive Disclosure Guard (`EC-26`):**
   - Before writing any candidate `nextContent` to `skillKey === 'core'`, count lines (`nextContent.split('\n').length`).
   - If `> 150` lines, automatically route rule lists into `references/contacts-profile.md`, `references/false-positives.md`, or `references/prediction-patterns.md` so core `WAAA_SKILL.md` stays `<= 150` lines.
3. **Optimistic Concurrency & Rollback:**
   - Read current row from `WAAA Skill Store` (`currentVersion`).
   - Require `expectedVersion === currentVersion`; mismatch returns HTTP `409 version_conflict`.
   - On apply: store `previousContent` in `WAAA Skill Revisions`, increment `version` (`N -> N + 1`), mark revision `approved`, and invalidate single-use `actionToken`.
   - On `action: "undo"` or `"revert"`: restore `previousContent`, bump `version` (`N + 1 -> N + 2`), and mark prior revision `reverted`.

---

## 9. Capacity, Latency & Bottleneck Budgets

| Operation | Budget / Bounds | Design Guard |
|---|---|---|
| **`WF-1` Webhook Response** | `< 500ms` (rule check) / `< 2.5s` (with `SUB-1` channels) | Deterministic fast path avoids LLM calls on standard rule matches; Data Table reads are local to n8n |
| **Group Flood Burst (`50 msgs / 2m`)** | Bounded non-critical alerts | Bridge/n8n deduplicates on `(messageId, eventType)` and applies per-chat non-critical cooldown |
| **Bridge Memory Footprint** | `< 120 MB` RSS | `store.js` caps in-memory cache at `10k` entries; `groupCache` TTL `300s` with `useClones: false` |
| **n8n Data Table Growth** | `< 5,000` active cache rows | Daily `03:00` pruning deletes >7-day transient cache rows while keeping events & skill history |
