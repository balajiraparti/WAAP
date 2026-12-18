# WAAA — WhatsApp Alert & Automation Assistant

Development happens on [dev](https://github.com/balajiraparti/WAAP/tree/dev). The completed project will move to `main` at release. Browse the [commit history](https://github.com/balajiraparti/WAAP/commits/dev/), [session notes](docs/PROJECT_STATUS.md) and [n8n workflow snapshots](n8n/README.md).

**Start here · [Preview one incoming message offline](docs/SELF_CHAT.md#milestone-2--offline-input)**

Run `npm --prefix bridge run demo` from the repository root after installing dependencies. No pairing is needed. WhatsApp self-chat remains the only planned destination. Live chat monitoring and automatic alerts are pending. See [local n8n setup](docs/LOCAL.md) and [project status](docs/PROJECT_STATUS.md).

**WAAA** is a personal WhatsApp alert assistant built around a Node.js Baileys bridge, local n8n workflows and a planned preference playbook.


---

## Product roadmap

- **Muted & Archived Group VIP Alerts (`UC-1`):** Escalates messages from VIP contacts even inside muted or archived groups.
- **Keyword Breakthroughs (`UC-2`):** Word-boundary keyword matching across personal and group chats with learned false-positive filtering.
- **Upcoming events (`UC-3`)** — Flag meetings, interviews, deadlines and cancellations within 60 minutes as critical.
- **Post-Read & Admin Deletion Recovery (`UC-4`, `UC-5`):** Tracks read receipts and caches messages to recover deleted text after you've seen it—or when a group admin removes your own post.
- **Self-chat delivery (`UC-6`)** — Format alerts with `(WAAA)` and send to the linked account only. Native mobile notifications, email and Telegram are deferred.
- **Self-Improving `SKILL.md` Harness (`Pattern A+`, `UC-7`):** Maintains a versioned, `<= 150`-line `WAAA_SKILL.md` playbook + episodic memory that evolves safely from authenticated user feedback without prompt-injection risk.

---

## Documentation Suite

Start here to understand the complete product specification, architecture, APIs, workflows, and testing plan:

1. **[docs/PRD.md](./docs/PRD.md)** — Product Requirements Document (`v2.0`), WhatsApp Cloud API vs. Baileys compliance audit, and 26 edge/corner cases (`EC-01`–`EC-26`).
2. **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)** — Component topology, Mermaid sequence diagrams, Baileys v7 internals, trust boundaries, and scaling path.
3. **[docs/SYSTEM_DESIGN.md](./docs/SYSTEM_DESIGN.md)** — Complete High-Level (HLD) and Low-Level (LLD) design, subsystem interactions, state machines, and algorithms.
4. **[docs/API_AND_WEBHOOK_CONTRACTS.md](./docs/API_AND_WEBHOOK_CONTRACTS.md)** — Canonical REST/webhook schemas (`POST /webhook/waaa-ingest`, Bridge `/health`, `/qr`, `/send`, `SUB-1` contract, and `WAAA_SKILL.md` mutation API).
5. **[docs/DATA_MODEL_AND_WORKFLOWS.md](./docs/DATA_MODEL_AND_WORKFLOWS.md)** — Exact definitions for all 7 n8n Data Tables and node-by-node blueprints for `WF-ERR`, `SUB-1`, `WF-1`–`WF-4`, and `WF-META`.
6. **[docs/SETUP_AND_TESTING_GUIDE.md](./docs/SETUP_AND_TESTING_GUIDE.md)** — Credential setup, Baileys QR test-SIM pairing + `cloudflared` tunnel guide, and the 18-case automated/manual QA matrix (`T-01`–`T-18`).
7. **[docs/PRESENTATION.md](./docs/PRESENTATION.md)** — Slide-by-slide presentation deck with speaker notes.
8. **[docs/AGENT_PATTERNS_AND_RESEARCH.md](./docs/AGENT_PATTERNS_AND_RESEARCH.md)** — Hermes Agent & 11-paper research synthesis, Pattern A–E comparison, and selected **`Pattern A+`** passive-learning design.
9. **[docs/PROJECT_STATUS.md](./docs/PROJECT_STATUS.md)** — Master project status report: feature progress (`UC-1`–`UC-7`), component inventory, decision history, and live workspace state *(must be updated on every project change)*.

---

## Planned Repository Structure

```text
.
├── docs/           # Full PRD, architecture, API contracts, workflows, QA guide, presentation
├── n8n/            # Exported n8n workflow blueprints & Data Table schemas (Phase 1)
├── bridge/         # Local Node.js CLI for QR registration, status and self-test
├── skills/         # Seed WAAA_SKILL.md & progressive disclosure references/*.md
├── simulator/      # Demo scenario fixtures & automated webhook test runner
└── README.md
```

---

## Compliance & Safety Notice

- **Official Meta Cloud API:** Supports business messaging and eligible business-managed groups. It does not provide access to an arbitrary existing personal group inbox.
- **Baileys** is an unofficial WhatsApp Web client. Use a secondary test account. Keep the QR and session private. The n8n simulator and inbound bridge are planned.
