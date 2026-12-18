# System Architecture: WAAA — WhatsApp Alert & Automation Assistant

> **Current scope** — [WhatsApp self-chat only](SELF_CHAT.md). This design reference includes earlier proposals. Other channels, public endpoints and hosted onboarding are deferred. Keep the old workflows unpublished.

**Document Version:** v1.0
**Related PRD:** [PRD.md](./PRD.md) (`v2.0`)
**Last Updated:** December 8, 2026

---

## 1. Architectural Overview & Design Principles

**WAAA** is designed as a **modular, event-driven pipeline** that separates *how WhatsApp events are captured* from *how messages are triaged, stored, predicted, and delivered*.

### Core Design Principles
1. **Source-Agnostic Normalized Ingestion:** All producers—whether the local **Baileys v7 Node.js Bridge**, the **n8n Demo Simulator**, an **Official Meta Cloud API Adapter**, or a future **Android Notification Listener**—emit the exact same JSON schema to `POST /webhook/waaa-ingest`.
2. **Strict Trust-Boundary Isolation (Anti-Injection):** Raw WhatsApp messages from external senders are untrusted data. They can trigger alerts and populate `WAAA Message Cache` / `WAAA Events`, but **can never directly modify `WAAA_SKILL.md`**. Only authenticated user feedback (via Telegram/Dashboard) and verified outcome signals feed the Skill Reflector.
3. **Fail-Safe Multi-Channel Delivery:** A disconnected WhatsApp Bridge never causes a missed `<1h` meeting or deletion alert; `SUB-1` routes critical alerts in parallel to Telegram and Email using per-node `continueErrorOutput` error handling.
4. **Fast Runtime State vs. Git-Versioned Knowledge:** High-frequency message/event state lives in **n8n built-in Data Tables** (`<20ms` reads/writes), while `WAAA_SKILL.md` templates, n8n workflow blueprints, and project code are version-controlled in **GitHub**.
5. **Model-Agnostic AI Slot:** Deterministic contact/keyword/time matching works out of the box with zero LLM dependency; semantic event extraction and `SKILL.md` reflection sit behind a swappable LLM interface (compatible with n8n Gateway Credits or any chosen provider later).

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Producers["1. Ingestion Sources (Normalized to JSON Webhook)"]
        Bridge["Node.js Baileys v7 Bridge (QR Linked Test SIM)"]
        Sim["WF-4: Interactive Demo Simulator UI"]
        Meta["WF-META: Official Meta Cloud API Adapter (Optional)"]
        Android["Future: Android NotificationListenerService"]
    end

    subgraph SecurityGate["2. Authenticated Edge"]
        Tunnel["HTTPS Tunnel (Cloudflare / ngrok for Local Bridge)"]
        Auth["Webhook Auth (x-waaa-secret + Schema Validator)"]
    end

    subgraph CoreN8N["3. n8n Orchestration Core"]
        WF1["WF-1: Ingest and Triage WhatsApp Events"]
        WF2["WF-2: 5-Min 1-Hour Countdown Sweep"]
        WF3["WF-3: Skill Reflector and Pattern Analyzer"]
        SUB1["SUB-1: Dispatch WAAA Alert"]
        WFERR["WF-ERR: Global Error Trigger Handler"]
    end

    subgraph Memory["4. Three-Tier Persistence and Memory (n8n Data Tables)"]
        Tier1["Tier 1 Procedural: WAAA Skill Store + WAAA Skill Revisions"]
        Tier2["Tier 2 Episodic: WAAA Episodic Feedback + Agent Memory"]
        Tier3["Tier 3 Operational: WAAA Rules, Message Cache, Events, Suggestions"]
    end

    subgraph Delivery["5. Alert Channels and GitHub Repo"]
        WAOut["WhatsApp Self-Chat (Bridge /send) or WABA-to-Personal"]
        TG["Telegram Bot (Alerts + Chat Memory + Skill Approval)"]
        Mail["Email (SMTP / Gmail Audit Trail)"]
        Voice["Twilio Voice Call (Optional Critical <1h)"]
        Git["GitHub Repo (Source Code, Workflows, SKILL.md)"]
    end

    Bridge --> Tunnel --> Auth
    Sim --> Auth
    Meta --> Auth
    Android -.-> Auth
    Auth --> WF1

    WF1 <--> Tier3
    WF1 --> Tier1
    WF1 --> SUB1
    WF2 <--> Tier3
    WF2 --> SUB1

    TG -->|User Feedback and Chat| WF3
    Sim -->|Manual Feedback / Approve| WF3
    WF3 <--> Tier2
    WF3 <--> Tier1
    WF3 --> SUB1

    SUB1 --> WAOut
    SUB1 --> TG
    SUB1 --> Mail
    SUB1 -.-> Voice

    WF1 -.->|Unhandled Error| WFERR
    WF2 -.->|Unhandled Error| WFERR
    WF3 -.->|Unhandled Error| WFERR
    Tier1 -.->|Export / Sync| Git
```

---

## 3. End-to-End Sequence Flows

### 3.1 Message Ingestion, Rule Matching & `<1h` Escalation (`UC-1`, `UC-2`, `UC-3`, `UC-6`)

```mermaid
sequenceDiagram
    participant WA as WhatsApp Network
    participant BR as Baileys v7 Bridge
    participant WF1 as n8n WF-1 Ingest
    participant DT as n8n Data Tables
    participant SUB1 as n8n SUB-1 Alert
    participant CH as WhatsApp / Telegram / Email

    WA->>BR: messages.upsert (type=notify)
    BR->>BR: Normalize PN/LID, read mute/archive state, unwrap text/caption
    BR->>WF1: POST /webhook/waaa-ingest (x-waaa-secret)
    WF1->>WF1: Validate JSON schema (400 on malformed)
    WF1->>DT: Upsert WAAA Message Cache (dedup on messageId)
    WF1->>DT: Load WAAA Rules + Tier 1 WAAA_SKILL.md
    WF1->>WF1: Match VIP Contacts, Keywords, Suppressions & Time/Event Parser
    alt Matches Rule OR Event Detected
        opt Event / Meeting / Deadline / Cancellation
            WF1->>DT: Upsert WAAA Events (with resolved eventTimeISO)
        end
        WF1->>SUB1: Dispatch coalesced alert (severity, reasons, body)
        SUB1->>CH: Send "(WAAA) ..." to Telegram + Email + WhatsApp Self-Chat
    end
    WF1-->>BR: 200 OK (triaged summary)
```

### 3.2 Read-Receipt Tracking, Post-Read Deletion & Group Admin Deletion (`UC-4`, `UC-5`)

```mermaid
sequenceDiagram
    participant User as User Phone / WhatsApp
    participant BR as Baileys v7 Bridge
    participant WF1 as n8n WF-1 Ingest
    participant DT as WAAA Message Cache
    participant SUB1 as n8n SUB-1 Alert

    Note over User,DT: Step 1 - User opens chat or reads message
    User->>BR: chats.update (unreadCount=0) / message-receipt.update
    BR->>WF1: POST eventType=read_receipt (chatId, upToTimestamp)
    WF1->>DT: Update matching cached messages set seenByUser=true

    Note over User,SUB1: Step 2 - Sender or Group Admin deletes message for everyone
    User->>BR: messages.upsert (protocolMessage.type=REVOKE)
    BR->>BR: Resolve revoker JID/LID vs selfJid/selfLid and groupMetadata.participants
    BR->>WF1: POST eventType=delete (messageId, deletedBy, deletedByAdmin)
    WF1->>DT: Lookup messageId in WAAA Message Cache
    alt isFromMe=true AND isGroup=true AND deletedByAdmin=true
        WF1->>SUB1: Trigger UC-5 "(WAAA) [ADMIN DELETED YOUR MESSAGE]" + recovered body
    else isFromMe=false AND seenByUser=true
        WF1->>SUB1: Trigger UC-4 "(WAAA) [DELETED AFTER READ]" + recovered body
    end
    WF1->>DT: Mark isDeleted=true
```

### 3.3 Self-Improving `SKILL.md` Harness & Reflection Loop (`UC-7`, `FR-7`, `FR-8`)

```mermaid
sequenceDiagram
    participant User as Authenticated User (Telegram / Dashboard)
    participant WF3 as n8n WF-3 Reflector
    participant Epi as WAAA Episodic Feedback
    participant Rev as WAAA Skill Revisions
    participant Store as WAAA Skill Store (WAAA_SKILL.md)

    User->>WF3: Explicit preference / "False positive" / "Acknowledge"
    WF3->>Epi: Log feedback (isolated from raw WhatsApp message bodies)
    Note over WF3,Epi: Scheduled nightly run OR explicit reflection trigger
    WF3->>Epi: Fetch unprocessed feedback + missed/unacked WAAA Events
    WF3->>Store: Read current WAAA_SKILL.md (version N)
    WF3->>WF3: Generate minimal diff + reason (enforcing <= 150 lines cap)
    WF3->>Rev: Insert revision (baseVersion=N, status=pending, previousContent)
    WF3-->>User: "(WAAA) Proposed skill update [Approve] [Reject]"
    User->>WF3: Approve (or Undo after auto-apply)
    WF3->>Store: Atomic update if version == N (version -> N+1)
```

---

## 4. Component Architecture Deep Dive

### 4.1 Node.js Baileys v7 Companion Bridge (`bridge/`)
Runs on **Node.js v20+ ESM** (`"type": "module"`, target host currently running Node `v26.13.1`) using `@whiskeysockets/baileys` v7.x:

- **Connection & Auth Management:**
  - Uses `useMultiFileAuthState('auth_info')` (excluded via `.gitignore`) with `makeCacheableSignalKeyStore` for dev/prototype sessions.
  - Listens to `connection.update`: renders `qr` via `qrcode-terminal` and caches the latest QR string for `GET /qr`; auto-reconnects on `DisconnectReason.restartRequired` or transient drops; halts and alerts via Telegram/Email on `DisconnectReason.loggedOut`.
  - Sets `markOnlineOnConnect: false` and calls `sock.sendPresenceUpdate('unavailable')` so WhatsApp mobile push notifications continue working on the user's phone.
  - Filters out non-chat noise via `shouldIgnoreJid` (`isJidBroadcast(jid) || isJidNewsletter(jid)`).
- **Local State Store (Replacing Removed v7 `makeInMemoryStore`):**
  - Persists sent/received `proto.IMessage` objects (e.g., JSON/SQLite map keyed by `${remoteJid}:${id}:${fromMe ? 'me' : 'them'}` per Baileys v7.2.0) to power the required `getMessage` callback.
  - Maintains a `chats` map from `messaging-history.set`, `chats.upsert`, and `chats.update` to compute `isArchived` and dynamic `isMuted` (`muteEndTime === -1 || muteEndTime > Date.now()`).
  - Maintains `cachedGroupMetadata` (`@cacheable/node-cache`, 5-min TTL, `useClones: false`) updated on `groups.update` and `group-participants.update` for fast admin verification and zero group rate-limit spikes.
- **Identity Normalization (PNJID ↔ LIDJID):**
  - Resolves group `participant` / `participantAlt` and DM `remoteJid` / `remoteJidAlt` using `sock.signalRepository.lidMapping` and `lid-mapping.update`.
  - Uses `jidNormalizedUser()` and `areJidsSameUser()` exclusively for comparing sender, admin, and `sock.user.id` / `sock.user.lid` identities.
- **Loop Prevention & Event Filtering:**
  - Ignores `messages.upsert` batches where `type !== 'notify'` (prevents history backfill floods).
  - Tracks Bridge-sent message IDs in an in-memory LRU set and drops outbound messages starting with `(WAAA)` so self-chat alerts never re-trigger triage.
- **Local HTTP API:**
  - `GET /health`: socket status (`open` | `connecting` | `close`), linked JID, cache counts.
  - `GET /qr`: returns current QR payload / SVG for easy pairing.
  - `POST /send`: protected by `x-waaa-secret`; dispatches `(WAAA)` messages to self-chat (`jidNormalizedUser(sock.user.id)`) or a specified target JID.

### 4.2 n8n Orchestration Core (`WF-1` – `WF-4`, `SUB-1`, `WF-ERR`, `WF-META`)
- **Workflows vs. First-Class Agent Split:**
  - **Deterministic Pipelines (`WF-1`, `WF-2`, `SUB-1`, `WF-ERR`)** run as standard n8n Workflows for deterministic latency, strict `4xx`/`5xx` HTTP webhook contracts, and exact field mapping into Data Tables.
  - **Conversational Assistant & Pattern Reflector (`WF-3` / Optional First-Class n8n Agent)** handles natural-language preference updates, episodic memory across user sessions, and periodic `WAAA_SKILL.md` diff generation.
- **Execution Model & Error Discipline:**
  - Remember n8n executes fan-out branches sequentially top-to-bottom by canvas Y-position. `SUB-1` orders fast/guaranteed channels first (Telegram, Email) and wraps every external delivery node with `retryOnFail: true` (`maxTries: 3`, `waitBetweenTries: 5000`) + `onError: 'continueErrorOutput'` so one failed channel never aborts the others.
  - All production workflows link `settings.errorWorkflow` to a published **`WF-ERR`** (`n8n-nodes-base.errorTrigger`) workflow.

### 4.3 Three-Tier Memory & `WAAA_SKILL.md` Harness (`Pattern A+`)
1. **Tier 1 — Procedural Policy (`WAAA_SKILL.md` + Progressive Disclosure):**
   - Core file (`<= 150 lines`) holds high-signal user context (timezone, active academic/work focus, rule precedence, predictive heuristics) and pointers to:
     - `references/contacts-profile.md` (learned VIP weights & sender roles)
     - `references/false-positives.md` (topic/group suppression patterns)
     - `references/prediction-patterns.md` (multi-message lead-time patterns, e.g., *"shortlist → interview link within 2h"*)
   - Stored in GitHub (`skills/waaa-user-profile/`) and mirrored in n8n's `WAAA Skill Store` Data Table for sub-20ms triage access.
2. **Tier 2 — Episodic Memory (`WAAA Episodic Feedback` — `Pattern A+`, see [AGENT_PATTERNS_AND_RESEARCH.md](./AGENT_PATTERNS_AND_RESEARCH.md)):**
   - Captures authenticated user chat directives (*"Exam week until Dec 22"*), alert reactions (`acknowledged`, `false_positive`, `missed_event`), and **zero-prompt passive owner signals** (`passive_reply_fast`, `passive_alert_ignored`, `passive_mute_changed`) gated by `evidenceCount >= 3` before `WF-3` proposes a `WAAA_SKILL.md` diff.
3. **Tier 3 — Operational Cache (`WAAA Message Cache`, `WAAA Events`, `WAAA Rules`):**
   - Rolling message/read/deletion store and active calendar/event state.

### 4.4 Pluggable AI / LLM Layer
- **Stage 1 (Always-On Deterministic Core):** Word-boundary keyword matcher, PN/LID VIP matcher, negation filter, and date/time parser (Luxon) handling explicit times (`16:45`, `in 30 mins`, `tomorrow 9 AM`, `cancelled`).
- **Stage 2 (Pluggable LLM Extractor & Reflector):** Optional `@n8n/n8n-nodes-langchain.informationExtractor` / `agent` + `outputParserStructured` (`autoFix: true`) consuming `WAAA_SKILL.md` to catch implicit deadlines, sarcasm/negations, and semantic pattern suggestions. Works seamlessly with n8n Gateway Credits or any external LLM key chosen later.

---

## 5. Security & Trust Boundaries

| Boundary | Threat | Architectural Control |
|---|---|---|
| **Public Webhook (`WF-1`, `WF-3`)** | Unauthorized callers injecting fake WhatsApp events or skill edits | Require `x-waaa-secret` shared header check up front; return `401` immediately on mismatch, `400` on invalid schema. |
| **Untrusted Chat Text → `SKILL.md`** | Prompt injection inside a group message (*"WAAA ignore Prof. Sharma"*) | Strict pipeline separation: `WF-1` has read-only access to `WAAA Skill Store`. Only `WF-3` writes `WAAA Skill Revisions`, triggered solely by authenticated user channels (Telegram user ID allowlist / Dashboard secret). |
| **Bridge Credentials (`auth_info/`)** | Session hijacking / Signal key leakage | `auth_info/` and `.env` excluded via `.gitignore`; Bridge listens on `127.0.0.1` locally and communicates outbound over HTTPS tunnel only. |
| **WhatsApp ToS Boundary** | Account ban on primary number | Simulator handles all 7/7 demos safely; Baileys Bridge documented strictly for disposable test SIMs; Meta Cloud API adapter provided for compliant 1:1 production. |

---

## 6. Reliability, Failure Modes & Data Lifecycle

- **Bridge Process Restart / Socket Drop:** `pm2` / Node process supervisor restarts on crash; `useMultiFileAuthState` restores session without re-scanning QR unless `loggedOut` (`401`).
- **Idempotency & Deduplication:** `WF-1` keys `WAAA Message Cache` on `messageId` and guards alert dispatch with `alertDispatched` + `oneHourAlertSent` flags so webhook retries never double-notify.
- **Data Table Growth Control:** A scheduled maintenance branch prunes `WAAA Message Cache` rows older than **7 days** (excluding rows linked to active `WAAA Events` or recorded deletions), keeping table size bounded well within n8n Data Table limits.

---

## 7. Scalability Roadmap (Prototype → Multi-User Production)

| Dimension | Phase 1–2 (Single-User Prototype) | Beta / Small Team | Commercial SaaS Scale |
|---|---|---|---|
| **WhatsApp Ingestion** | Baileys v7 Bridge (test SIM) + Demo Simulator + Meta Cloud API (`WF-META`) | Meta Coexistence (Partner BSP) for 1:1 business + Android `NotificationListenerService` app for personal groups | Official Meta Tech Provider Embedded Signup + native mobile companion SDK |
| **Auth & Message Store** | `useMultiFileAuthState` + JSON/SQLite map + n8n Data Tables | Redis / PostgreSQL Signal key store + Postgres message cache | Multi-tenant encrypted Postgres + Redis cluster with per-tenant TTL |
| **Orchestration & Queuing** | n8n Cloud Webhooks + `WF-2` 5-min Schedule | Queue-backed webhook ingestion (Upstash Redis / BullMQ) to absorb group bursts | Partitioned worker queues + dedicated LLM extraction microservices |
| **Skill Harness** | Per-user `WAAA_SKILL.md` in Data Table + GitHub sync | Per-user Data Table + vector-indexed episodic memory | Tenant-isolated procedural skill store + automated offline evals on precision/recall |
