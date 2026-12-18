---
marp: true
theme: default
paginate: true
---

# WAAA — WhatsApp Alert & Automation Assistant
### Never Miss Critical Updates, `<1 Hour` Deadlines, or Deleted Messages

- **Goal:** Intelligent productivity & alerting overlay for WhatsApp
- **Current pilot** — Local Baileys QR pairing and a single WhatsApp self-chat test. Later slides describe the earlier roadmap. Additional channels are deferred.

> **Speaker Notes:** Introduce WAAA as a practical productivity layer over WhatsApp—built to solve the everyday paradox of muting noisy chats without missing life-critical deadlines, interview links, or deleted context.

---

## 1. The Problem: Why Native WhatsApp Notifications Fail

1. **Muted & Archived Blind Spots:** Users mute high-traffic college, work, and community groups—missing urgent messages from professors, managers, or recruiters.
2. **Urgent `<1 Hour` Burials:** Last-minute interview shifts, meeting links, or cancellations inside active threads go unseen until it is too late.
3. **Silent Message Deletions:**
   - Senders delete messages *after* you read them (losing proof/context).
   - Group admins delete messages *you* posted without alerting you.
4. **Static, Memoryless Filters:** Traditional keyword rules cannot remember temporary context (*"I'm in exam week"*) or learn from false positives.

> **Speaker Notes:** Highlight that muting is all-or-nothing today. WAAA introduces selective intelligence on top of muted/archived chats plus deletion accountability.

---

## 2. Official API Reality Check (What We Audited First)

| Capability | Official Meta Cloud API / Coexistence | Baileys v7 Bridge (Test SIM) + Demo Simulator |
|---|---|---|
| Read existing personal / muted / archived groups | **No** (CoEx excludes groups; Groups API is OBA-only, invite-only, max 8 users) | **Yes** (`isGroup`, `isMuted`, `isArchived`) |
| Detect post-read & group-admin deletions | Partial (`revoke` 1:1 CoEx only; no user read-state or admin delete event) | **Yes** (`WAAA Message Cache` + `REVOKE` + group admin metadata) |
| Same-number "Self-Chat" notifications | **Blocked** (Error `131026` loopback rejection) | **Yes** (*"Message Yourself"* + Telegram & Email failover) |
| Terms of Service compliance | **Fully Compliant** | Prototype / Disposable Test SIM Only + Safe Demo Simulator |

> **Speaker Notes:** Emphasize engineering honesty: we verified Meta's Nov–Dec 2026 official docs before writing code, which led directly to our decoupled Normalized Webhook Architecture.

---

## 3. Solution: Source-Agnostic Normalized Architecture

```mermaid
flowchart LR
    Bridge["Baileys v7 Node.js Bridge (QR Test SIM)"] --> Ingest["WF-1: Normalized Webhook (/waaa-ingest)"]
    Sim["WF-4: Interactive Demo Simulator"] --> Ingest
    Meta["WF-META: Meta Cloud API Adapter (Optional)"] --> Ingest

    Ingest <--> Cache["n8n Data Tables (Rules, Cache, Events)"]
    Ingest --> Skill["WAAA_SKILL.md (Tier 1 Memory)"]
    Ingest --> SUB1["SUB-1: Dispatch (WAAA) Alert"]
    Cron["WF-2: 5-Min <1h Countdown Sweep"] --> SUB1
    Reflect["WF-3: Skill Reflector and Feedback"] --> Skill

    SUB1 --> WA["WhatsApp Self-Chat"]
    SUB1 --> TG["Telegram Bot"]
    SUB1 --> Mail["Email (+ Optional Twilio Call)"]
```

> **Speaker Notes:** Walk left-to-right: ingestion adapters are swappable, core triage runs in n8n, state lives in built-in Data Tables, and `SUB-1` guarantees multi-channel delivery even if one channel fails.

---

## 4. Core Features & 7 Demo Scenarios

- **UC-1 — VIP Contacts in Muted/Archived Groups:** Bypasses mute/archive using PN/LID-normalized contact matching.
- **UC-2 — Priority Keyword Detection:** Word-boundary matching (`deadline`, `meeting`, `interview`, `cancelled`) across personal & group chats.
- **UC-3 — `<1 Hour` Time-Sensitive Escalation:** Extracts scheduled/cancelled events (`WF-1` + 5-min `WF-2` countdown sweep) and fires `CRITICAL` alerts (+ optional Twilio call).
- **UC-4 — Post-Read Deletion Recovery:** Tracks `seenByUser` and recovers original cached text on `REVOKE`.
- **UC-5 — Group Admin Deletion Alerts:** Detects when a group admin deletes your own posted message.
- **UC-6 — `(WAAA)` Multi-Channel Alerts:** Coalesced, prefixed alerts to WhatsApp self-chat, Telegram, and Email with automatic failover.
- **UC-7 — Self-Improving `SKILL.md` Harness:** Learns from user feedback and missed deadlines to propose safer, smarter rules.

> **Speaker Notes:** Mention how all 7 scenarios are verifiable both via the automated `run-tests.mjs` suite (18 test cases, `T-01`–`T-18`) and live via the `WF-4` browser dashboard.

---

## 5. Deep Dive: Self-Improving `SKILL.md` Harness (`Pattern A+`)

- **3-Tier Memory Model:**
  1. **Procedural (`WAAA_SKILL.md` + `references/*.md`):** Compact (`<= 150` lines), Git-versioned user profile, rule precedence (`critical_override > allow_rule > temp_context > mute_suppression`), and predictive heuristics (*"shortlist post → interview link within 2h"*).
  2. **Episodic (`WAAA Episodic Feedback` — `Pattern A+`):** Captures user directives plus zero-prompt 3-strike passive habits (`passive_reply_fast`, `passive_alert_ignored`, `passive_mute_changed`) with an `evidenceCount >= 3` gate before rule promotion (inspired by Hermes Agent, `Reflexion`, `ExpeL`, `PRELUDE`, and `HabitusMem`).
  3. **Operational (`WAAA Message Cache`):** Rolling 7-day message and read-state cache.
- **Safety & Anti-Injection Guardrail:**
  - External WhatsApp messages are untrusted data and **never** edit `WAAA_SKILL.md`.
  - Only authenticated user feedback & owner-action telemetry feed `WF-3`, generating `expectedVersion`-locked diffs with instant **`[Undo]`** rollback.

> **Speaker Notes:** Explain why separating untrusted incoming chat data from the `SKILL.md` reflection loop prevents prompt injection from group chats.

---

## 6. Tech Stack

| Layer | Technology | Why Chosen |
|---|---|---|
| **Orchestration** | **n8n Cloud** (`WF-1`–`WF-4`, `SUB-1`, `WF-ERR`) | Visual event routing, built-in error retries, sub-workflow modularity |
| **Operational Storage** | **n8n Built-in Data Tables** (7 tables) | Zero external DB provisioning, sub-20ms triage lookups |
| **WhatsApp Ingestion** | **`@whiskeysockets/baileys` v7.x (ESM)** + `WF-META` + `WF-4` Simulator | Browserless WebSocket QR client with PN/LID, mute/archive & revoke support |
| **AI / NLP (Pluggable)** | Deterministic parser + swappable LLM slot (n8n Gateway Credits ready) | Zero-latency deterministic baseline + pluggable semantic extraction |
| **Alert Delivery** | WhatsApp Self-Chat (`POST /send`), **Telegram**, **Email**, **Twilio** (optional) | Instant `(WAAA)` reach with automatic channel failover |
| **Source & Versioning** | **GitHub** + Node.js `v20+` test harness | Reproducible workflows, `SKILL.md` history, and CI/QA scripts |

> **Speaker Notes:** Highlight that keeping the LLM slot pluggable ensures the system runs reliably today without locking into one model vendor.

---

## 7. Live Demo Flow

1. **Dashboard & Rules (`WF-4`):** Show active VIP rules, keywords, and current `WAAA_SKILL.md` v1.
2. **Muted Group + `<1h` Urgent Event (`UC-1`, `UC-3`, `UC-6`):** Trigger message from Prof. Sharma in muted `CS-401 Placements` → `(WAAA) [CRITICAL <1H]` arrives on Telegram, Email, and WhatsApp Self-Chat.
3. **Post-Read & Admin Deletions (`UC-4`, `UC-5`):** Send → Read → Delete (`REVOKE`) → WAAA recovers original text and flags admin removal.
4. **Closed-Loop `SKILL.md` Evolution (`UC-7`):** Mark a noisy promo as `False Positive` → `WF-3` proposes a suppression diff → 1-click **Approve** bumps `WAAA_SKILL.md` to v2 (`Undo` available) and blocks repeat noise.

> **Speaker Notes:** Keep a live test SIM bridged via QR *and* the `WF-4` simulator open side-by-side so the demo stays resilient under presentation Wi-Fi.

---

## 8. Scalability Potential & Future Roadmap

- **Phase 1 (Current Prototype):** Single-user n8n Cloud + Data Tables + Baileys v7 Test-SIM Bridge + Interactive Simulator.
- **Phase 2 (Compliant Mobile Beta):** Native **Android `NotificationListenerService`** companion app (reads personal & group notifications locally at OS level without violating WhatsApp protocol) + **Meta Coexistence** for business 1:1 teams.
- **Phase 3 (Multi-Tenant SaaS):** Queue-backed ingestion (Redis / BullMQ), PostgreSQL multi-tenant Signal & cache stores, Google/Outlook Calendar two-way sync, and automated precision/recall evaluation for per-user `SKILL.md` adaptation.

> **Speaker Notes:** Close on the architectural takeaway: because WAAA separates normalized ingestion from n8n triage and `SKILL.md` memory, upgrading from prototype to compliant mobile/SaaS scale requires swapping only the producer adapter—not the core brain.
