# Implementation Plan: WAAA — WhatsApp Alert & Automation Assistant

> **Current scope** — [WhatsApp self-chat only](../SELF_CHAT.md). This design reference includes earlier proposals. Other channels, public endpoints and hosted onboarding are deferred. Keep the old workflows unpublished.

## Goal Description

Build a demo-ready, modular prototype of **WAAA (WhatsApp Alert & Automation Assistant)** using the user's connected **n8n Cloud** instance (`Suresh Eknath Kamble`, project `8wLhf8o6SrE60XlQ`), a normalized **Webhook ingestion contract**, built-in **n8n Data Tables**, multi-channel **`(WAAA)` notifications** (WhatsApp self-chat / Business alert number, Telegram, Email, and optional Twilio voice call), an interactive **n8n-hosted Demo Simulator & Control UI**, an optional **Node.js WhatsApp Web Companion Bridge**, and complete documentation + source code stored in **GitHub** from `c:\Users\Lenovo\Downloads\New folder`.

Because the LLM choice will be finalized later, Phase 1 implements a **hybrid deterministic + pluggable AI pipeline**: deterministic contact/keyword/time-window extraction works immediately with zero external LLM dependency, while an isolated AI Extractor / Pattern Generator slot is pre-wired to plug in any model (e.g., via n8n Gateway Credits) cleanly.

See the full Product Requirements Document in [prd.md](file:///C:/Users/Lenovo/.gemini/antigravity/brain/54b7c0b9-b20a-4877-8dac-9826b87ba93b/prd.md).

---

## User Review Required

> [!CAUTION]
> **Official Meta WhatsApp Business Cloud API Cannot Monitor Personal Groups or "Self-Chat" Same-Number Loopbacks**
> Based on Meta's official documentation (`developers.facebook.com`) and WhatsApp Terms of Service:
> 1. **No Access to All App Chats or Existing Personal Groups:** Standard Cloud API (`n8n-nodes-base.whatsAppTrigger`) only receives 1:1 messages sent to your Business API number. Even under Meta's newer **WhatsApp Business App Coexistence (CoEx)**, group chats are explicitly excluded from Cloud API sync. Meta's official **Groups API** requires an Official Business Account (OBA), caps groups at 8 participants, and only covers invite-only groups created by the business — it cannot read existing personal, college, or work groups, nor expose `muted` / `archived` status.
> 2. **Self-Chat Loopback Rejection:** Sending a Cloud API message where the sender Business number equals the recipient number fails with **Error `131026` (Message Undeliverable)** or **`131030` (Recipient not in allowed list)**. Official WhatsApp alerts must go from a **separate Business/Test number -> your Personal WhatsApp number**.
> 3. **Unofficial Client Ban Risk:** Running a WhatsApp Web automation bridge (`Baileys` / `whatsapp-web.js`) against your primary WhatsApp number violates WhatsApp's Terms of Service and risks temporary or permanent bans.

> [!IMPORTANT]
> **Proposed Safe Architecture for Full 7/7 Prototype & Demo**
> To deliver **all 7 use cases safely** without risking your primary WhatsApp account:
> - **Core Engine on n8n** consumes a unified JSON webhook (`POST /webhook/waaa-ingest`).
> - **Interactive Demo Simulator UI (hosted in n8n)** lets us demo muted/archived groups, post-read deletions, admin deletions, `<1h` urgent events, and AI pattern suggestions safely and deterministically.
> - **Optional Local Node.js Bridge (`bridge/`)** is provided for real WhatsApp Web QR testing **only on a secondary/disposable test account**, where WhatsApp's native *"Message Yourself"* self-chat also works.
> - **Optional Meta Cloud API Adapter (`WF-META`)** connects `n8n-nodes-base.whatsAppTrigger` into the same pipeline for 1:1 compliant Business messaging, while **Telegram** and **Email** provide guaranteed multi-channel delivery from day one.

---

## Open Questions

> [!IMPORTANT]
> Please confirm or adjust these 4 choices before I begin creating workflows on n8n and writing repository files:
> 1. **Ingestion Scope for Phase 1 Build:** Should I build **n8n Core + Built-in Demo Simulator UI** first, then scaffold the **local Node.js WhatsApp Web Bridge (`bridge/`)** for disposable-number testing, and also include an optional **Meta Cloud API (`whatsAppTrigger`) adapter workflow**?
> 2. **Outbound Notification Credentials to Wire Now:** For `(WAAA)` notifications, should I wire **Telegram (`n8n-nodes-base.telegram`)**, **SMTP/Gmail (`n8n-nodes-base.emailSend`)**, and **WhatsApp (`n8n-nodes-base.whatsApp` / Bridge self-chat)**? (Remember: after workflows are created, you will add the Telegram Bot Token, Email/SMTP credentials, and/or Meta WhatsApp tokens inside the n8n UI — we never hardcode secrets.)
> 3. **Urgent `<1 Hour` Escalation Channel:** Do you want **Twilio Voice Call (`n8n-nodes-base.twilio`)** wired for the 1-hour call escalation, or should Phase 1 send high-priority multi-channel Telegram + Email + WhatsApp alerts (with Twilio optional if you don't have a Twilio account)?
> 4. **GitHub Target & n8n Folder:** Should I create an n8n folder named **`WAAA Prototype`** in your personal project, and initialize `c:\Users\Lenovo\Downloads\New folder` as a Git repo ready for you to add your GitHub `origin` remote URL?

---

## Proposed Changes

### Component 1: n8n Built-in Data Tables (Persistent Storage)

Create 4 tables via the n8n Data Tables API (`n8n-nodes-base.dataTable` v1.1). Per n8n Data Table schema rules, `id`, `createdAt`, and `updatedAt` are system-managed and omitted from column declarations; all user columns use `camelCase` (`_object` postfix if serialized JSON is ever stored).

1. **`WAAA Rules`**
   - `ruleKey` (`string`) — deterministic unique key (e.g., `contact:+12025550101`, `keyword:deadline`)
   - `ruleType` (`string`) — `contact` | `keyword`
   - `pattern` (`string`) — phone, display name, or keyword phrase
   - `chatScope` (`string`) — `all` | `muted_or_archived` | `group` | `personal`
   - `priority` (`string`) — `normal` | `critical`
   - `enabled` (`boolean`)
   - `source` (`string`) — `manual` | `ai_suggested`
   - `matchCount` (`number`)

2. **`WAAA Message Cache`**
   - `messageId` (`string`) — external message ID used for deduplication and delete matching
   - `chatId` (`string`)
   - `chatName` (`string`)
   - `isGroup` (`boolean`)
   - `isMuted` (`boolean`)
   - `isArchived` (`boolean`)
   - `senderId` (`string`)
   - `senderName` (`string`)
   - `isFromMe` (`boolean`)
   - `body` (`string`)
   - `seenByUser` (`boolean`)
   - `isDeleted` (`boolean`)
   - `deletedBy` (`string`)
   - `deletedByAdmin` (`boolean`)
   - `messageTimestamp` (`date`)

3. **`WAAA Events`**
   - `eventId` (`string`)
   - `messageId` (`string`)
   - `title` (`string`)
   - `eventType` (`string`) — `meeting` | `interview` | `deadline` | `cancellation`
   - `eventTimeISO` (`date`)
   - `status` (`string`) — `scheduled` | `rescheduled` | `cancelled`
   - `chatName` (`string`)
   - `senderName` (`string`)
   - `withinOneHour` (`boolean`)
   - `alertSent` (`boolean`)
   - `callTriggered` (`boolean`)
   - `acknowledged` (`boolean`)

4. **`WAAA Pattern Suggestions`**
   - `suggestionId` (`string`)
   - `suggestionType` (`string`) — `contact` | `keyword`
   - `candidateValue` (`string`)
   - `reason` (`string`)
   - `evidenceCount` (`number`)
   - `status` (`string`) — `pending` | `accepted` | `rejected`

---

### Component 2: n8n Workflows & Sub-Workflows (in folder `WAAA Prototype`)

```mermaid
flowchart TD
    Ingest["WF-1: Ingest and triage WhatsApp events"] --> Switch{"Switch: eventType"}
    Switch -->|message| CacheWrite["Upsert WAAA Message Cache"]
    CacheWrite --> RuleAndTime["Match Rules + Parse Event/Time"]
    RuleAndTime --> UrgentCheck{"Alert or <1h Event?"}
    UrgentCheck -->|Yes| SubAlert["SUB-1: Dispatch WAAA alert"]
    RuleAndTime --> IsEvent{"Is Meeting/Deadline?"}
    IsEvent -->|Yes| SaveEvent["Upsert WAAA Events"]

    Switch -->|read_receipt| MarkSeen["Update seenByUser = true"]
    Switch -->|delete| CacheRead["Get WAAA Message Cache by messageId"]
    CacheRead --> DelCheck{"Admin deleted mine OR seenByUser?"}
    DelCheck -->|Yes| MarkDeleted["Update isDeleted = true"] --> SubAlert

    Cron1h["WF-2: Check upcoming 1-hour events (5m)"] --> QueryEvents["Get unalerted <60m events"] --> SubAlert
    CronLearn["WF-3: Analyze patterns and suggest rules (Daily)"] --> Analyze["Pattern Analyzer (Deterministic + Pluggable LLM)"] --> SaveSugg["Insert WAAA Pattern Suggestions"] --> SubAlert
```

#### Normalized Webhook Contract (`POST /webhook/waaa-ingest`)
All producers (Demo Simulator UI, Local Bridge, and Meta Cloud API Adapter) normalize into this JSON shape:
```json
{
  "source": "simulator | whatsapp_web_bridge | meta_cloud_api",
  "eventType": "message | read_receipt | delete",
  "messageId": "msg_12345",
  "chatId": "1000000004@g.us",
  "chatName": "CS-401 Placement Updates",
  "isGroup": true,
  "isMuted": true,
  "isArchived": false,
  "senderId": "12025550101@s.whatsapp.net",
  "senderName": "Prof. Sharma",
  "isFromMe": false,
  "body": "URGENT: Mock interview link rescheduled to 16:45 today (in 35 mins).",
  "timestamp": "2026-12-08T16:10:00+05:30",
  "deletedBy": null,
  "deletedByAdmin": false
}
```

#### Workflows to Create
1. **`WF-ERR: Handle WAAA workflow errors`** (`n8n-nodes-base.errorTrigger`)
   - Must be published first so all production workflows bind `settings.errorWorkflow` to it.
   - Logs failed workflow name, execution ID, and error message, and triggers an admin alert if desired.
2. **`SUB-1: Dispatch WAAA alert`** (`n8n-nodes-base.executeWorkflowTrigger` with `Define Below` typed inputs: `severity`, `category`, `chatName`, `senderName`, `title`, `messageBody`, `eventTimeISO`, `channels_object`)
   - Prepends **`(WAAA)`** to every message (e.g., `(WAAA) [CRITICAL <1H] ...`, `(WAAA) [ADMIN DELETED] ...`).
   - Branches to configured delivery nodes:
     - **WhatsApp Self-Chat / Companion:** HTTP POST to local Bridge `/send` (when bridge URL configured) OR `n8n-nodes-base.whatsApp` (`resource: 'message'`, `operation: 'send'`) from WABA number to user's personal WhatsApp.
     - **Telegram:** `n8n-nodes-base.telegram` (`resource: 'message'`, `operation: 'sendMessage'`).
     - **Email:** `n8n-nodes-base.emailSend` (`operation: 'send'`).
     - **Urgent Call (optional):** `n8n-nodes-base.twilio` (`resource: 'call'`, `operation: 'make'`) when `severity === 'critical'`.
3. **`WF-1: Ingest and triage WhatsApp events`** (`n8n-nodes-base.webhook` with `responseMode: 'responseNode'`, `n8n-nodes-base.respondToWebhook`, `n8n-nodes-base.switch`, `n8n-nodes-base.dataTable`, `n8n-nodes-base.code`, `n8n-nodes-base.executeWorkflow`)
   - Validates required fields upfront; returns `400` JSON error (`validation_error`) if malformed.
   - Wires `onError: 'continueErrorOutput'` on fallible Data Table / sub-workflow nodes to a `500` structured error responder.
   - Handles all three branches (`message`, `read_receipt`, `delete`) covering **UC-1 through UC-6**.
   - Includes a clean **AI Extractor hook** (disabled/bypassable or backed by deterministic regex/date parser until final LLM model is chosen, or enabled with `@n8n/n8n-nodes-langchain.informationExtractor` + `outputParserStructured` when ready).
4. **`WF-2: Check upcoming 1-hour events`** (`n8n-nodes-base.scheduleTrigger` every 5 minutes)
   - Catches events announced hours or days earlier when `eventTimeISO` enters `0..60 minutes` from `$now`, triggers `SUB-1` with `CRITICAL` severity, and updates `withinOneHour: true` / `alertSent: true` to avoid duplicate alerts.
5. **`WF-3: Analyze patterns and suggest rules`** (`n8n-nodes-base.scheduleTrigger` daily + `n8n-nodes-base.webhook` for manual run & one-click suggestion acceptance)
   - Implements **UC-7**: aggregates repeated contacts in muted/archived groups and frequent urgency tokens linked to unacknowledged `WAAA Events`, stores suggestions in `WAAA Pattern Suggestions`, and supports one-click approval into `WAAA Rules`.
   - Includes a pluggable `@n8n/n8n-nodes-langchain.agent` + `outputParserStructured` node option for semantic reasoning when the LLM model is selected.
6. **`WF-4: Serve WAAA demo dashboard and simulator`** (`n8n-nodes-base.webhook` + `n8n-nodes-base.respondToWebhook` serving a single-page HTML/JS control panel)
   - Lets the user add/toggle VIP contacts and keywords, view cached messages, inspect upcoming events & pattern suggestions, and fire **all 7 test scenarios** directly into `WF-1`.
7. **`WF-META: Normalize Meta WhatsApp Cloud API webhook`** *(Optional Adapter)* (`n8n-nodes-base.whatsAppTrigger` → transforms Meta payload → calls `WF-1` webhook or shared sub-workflow).

---

### Component 3: Local Workspace & GitHub Source Repository (`c:\Users\Lenovo\Downloads\New folder`)

All project code, exported n8n workflows, simulator fixtures, documentation, and presentation materials will be created in `c:\Users\Lenovo\Downloads\New folder` and initialized as a Git repository ready to push to GitHub:

- #### [NEW] `README.md`
  Project overview, architecture diagram, official WhatsApp API vs. Bridge compliance notes, setup instructions, and demo walkthrough.
- #### [NEW] `.gitignore` & `.env.example`
  Ignores `node_modules/`, `bridge/.wwebjs_auth/`, `bridge/auth_info/`, and `.env`; documents required environment variables (`WAAA_WEBHOOK_URL`, `WAAA_WEBHOOK_SECRET`, `BRIDGE_PORT`, etc.).
- #### [NEW] `bridge/package.json` & `bridge/src/index.js`
  Lightweight Node.js (`v26.13.1`) WhatsApp Web companion listener (using `@whiskeysockets/baileys`) with:
  - Terminal QR pairing (intended **strictly for a test/secondary number**).
  - Event forwarding (`message`, `read_receipt`, `delete` with `deletedByAdmin` resolution via `groupMetadata`) to `WF-1`.
  - Local `POST /send` endpoint supporting WhatsApp self-chat ("Message Yourself") `(WAAA)` notifications.
- #### [NEW] `simulator/scenarios.json` & `simulator/run-tests.mjs`
  Automated Node.js test harness exercising all 7 use cases against `WF-1` and asserting HTTP responses + expected triage outputs.
- #### [NEW] `n8n/workflows/` & `n8n/schemas/data-tables.json`
  Version-controlled exports of all n8n workflows (`WF-ERR`, `SUB-1`, `WF-1`–`WF-4`, `WF-META`) and Data Table column definitions fetched after creation via `get_workflow_details`.
- #### [NEW] `docs/architecture.md`, `docs/api-contracts.md`, `docs/whatsapp-business-api-guide.md`, & `docs/PRESENTATION.md`
  Deliverables required by the project specification: official Meta API onboarding steps, API contract specs, and a slide-ready presentation covering Problem, Solution, Tech Stack, Use Cases, and Scalability Potential.

---

## Verification Plan

### Automated Tests
1. **n8n Schema & Graph Validation:**
   - Run `validate_node_config` on individual complex nodes (`switch`, `dataTable`, `webhook`, `telegram`, `emailSend`).
   - Run `validate_workflow` and `get_workflow_details` after creating/updating every workflow to confirm zero missing parameters or broken `connections`.
2. **n8n Pin-Data Workflow Execution:**
   - Run `test_workflow` with `prepare_workflow_pin_data` on `WF-1` across `message`, `read_receipt`, and `delete` branches (confirming side-effect behavior with user before running live external sends).
3. **End-to-End Automated Test Suite (`simulator/run-tests.mjs`):**
   - Run `node simulator/run-tests.mjs` against the published `WF-1` webhook URL to validate:
     - `400 validation_error` on malformed payload.
     - UC-1: VIP contact in muted/archived group triggers `(WAAA)` alert.
     - UC-2: Priority keyword in unmuted/muted chat triggers `(WAAA)` alert.
     - UC-3: Meeting/cancellation `< 60 min` from now sets `withinOneHour: true` and `CRITICAL` severity.
     - UC-4: `message` -> `read_receipt` (`seenByUser=true`) -> `delete` recovers original body and alerts.
     - UC-5: `isFromMe=true` + `deletedByAdmin=true` in group triggers Admin Deletion alert.
     - UC-6: All alert outputs carry `(WAAA)` prefix.
     - UC-7: Pattern analyzer creates suggestion rows in `WAAA Pattern Suggestions`.

### Manual Verification
1. **Credentials & Channel Delivery Check (User in n8n UI):**
   - Verify Telegram Bot Token, Email/SMTP credential, and (optionally) Meta WhatsApp Cloud API / Twilio credentials in n8n nodes.
   - Confirm `(WAAA)` notifications arrive cleanly in Telegram, Email, and WhatsApp (via self-chat on test bridge or separate Business-to-Personal number).
2. **Interactive Demo Dashboard (`WF-4`):**
   - Open the `WF-4` webhook URL in browser, trigger each of the 7 scenario buttons, and verify live rows appear in `WAAA Message Cache`, `WAAA Events`, and `WAAA Pattern Suggestions`.
3. **GitHub Repository Push:**
   - Verify `git status` is clean of secrets/auth folders, commit all source files, workflows, and docs in `c:\Users\Lenovo\Downloads\New folder`, and verify `git push` to the user's GitHub repository.
