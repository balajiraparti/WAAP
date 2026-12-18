# Self-Improving Agent Patterns & Research Report: WAAA

> **Current scope** — [WhatsApp self-chat only](SELF_CHAT.md). This design reference includes earlier proposals. Other channels, public endpoints and hosted onboarding are deferred. Keep the old workflows unpublished.

**Document Version:** `1.0`
**Selected Active Pattern:** **`Pattern A+` (Bounded `WAAA_SKILL.md` Smart Notebook + 3-Strike Passive Signal Review)**
**Related Specs:** [PRD.md](./PRD.md) | [ARCHITECTURE.md](./ARCHITECTURE.md) | [SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md) | [DATA_MODEL_AND_WORKFLOWS.md](./DATA_MODEL_AND_WORKFLOWS.md)
**Research Method:** Direct documentation & paper analysis via Crawl4AI across `NousResearch/hermes-agent` and `arXiv` (2023–2026).

---

## 1. Executive Summary: Why and How WAAA Learns Without Explicit Prompts

Most chat bots are **memoryless**: unless you manually type a command (*"Add Prof. Sharma to VIPs"*), they never adapt to what you actually care about in daily conversations.

To design a self-improving loop for **WAAA** that learns passively over time while staying **simple, fast, predictable, and secure**, we studied:
1. **Hermes Agent (`NousResearch/hermes-agent`)** — an open-source production agent harness built around `SKILL.md` procedural memory, bounded `MEMORY.md`/`USER.md`, background review forks, lifecycle curation, and dialectic user modeling.
2. **11 Foundational & Recent Research Papers (2023–2026)** on episodic reflection, experiential rule distillation, implicit user preference inference, temporal memory graphs, and prospective memory.

**Chosen Active Architecture (`Pattern A+`):** Combines Hermes Agent's **1-page Smart Notebook (`WAAA_SKILL.md`)** + **Nightly Background Reflector** (`Reflexion` / `ExpeL`) with **lightweight 3-strike passive behavioral signals** (`HabitusMem` / `PRELUDE` inspiration)—running completely inside our **existing 7 n8n Data Tables** with zero external graph databases.

---

## 2. Hermes Agent Architecture Study (`NousResearch/hermes-agent`)

Inspected directly from `NousResearch/hermes-agent` (`memory.md`, `skills.md`, `curator.md`, `honcho.md`):

1. **Bounded Dual-Store Frozen Snapshot (`MEMORY.md` + `USER.md`):**
   - Stores concise notes in two hard-capped files (`MEMORY.md`: `2,200 chars` / ~800 tokens; `USER.md`: `1,375 chars` / ~500 tokens).
   - Loaded as a **frozen snapshot** at session start so prompt prefix caches stay intact; overflow rejects writes and forces consolidation instead of silently dropping rules.
2. **Forked Background Self-Improvement Review (`auxiliary.background_review`):**
   - After turns (or when idle), spawns an isolated background review using a `3–5x` cheaper auxiliary model over a compact digest to extract preferences, repeated corrections, and reusable skills automatically.
   - Includes optional `write_approval` staging, prompt-injection/exfiltration scanning, and unobtrusive `"Memory updated"` chat notices.
3. **Progressive-Disclosure `SKILL.md` + Lifecycle Curator (`curator.md`):**
   - Loads skills lazily (`Level 0`: name/description catalog -> `Level 1`: `SKILL.md` -> `Level 2`: `references/*.md`).
   - Tracks usage telemetry (`.usage.json`) and moves unused agent-created skills through `active -> stale (14 days) -> archived (30 days)` (recoverable, never auto-deleted), with `pin`/`lock` controls and a SHA-256 audit ledger for single-edit rollback.
4. **Honcho Dialectic User Modeling (`honcho.md`) + FTS5 `session_search`:**
   - Runs background multi-pass dialectic synthesis (`cold/warm` prompt -> `self-audit` -> `reconciliation`) to infer unspoken habits from past interactions, paired with `~20ms` SQLite FTS5 search across past raw transcripts.

---

## 3. Foundational Research White Papers (`arXiv`, 2023–2026)

| Paper / System | Authors & Year | Core Idea | Key Lesson for WAAA |
|---|---|---|---|
| **Reflexion** ([arXiv:2303.11366](https://arxiv.org/abs/2303.11366)) | Shinn et al. (2023) | *Verbal Reinforcement Learning*: reflects in natural language on errors/feedback into an episodic memory buffer without model weight updates (`91%` vs `80%` baseline on HumanEval). | WAAA converts missed deadlines or ignored alerts into plain-English rules in `WAAA_SKILL.md`—no fine-tuning needed. |
| **Generative Agents** ([arXiv:2304.03442](https://arxiv.org/abs/2304.03442)) | Park et al. (2023) | Continuous observation memory stream periodically synthesized into higher-level **reflections** retrieved by recency, importance, and relevance. | Raw message logs alone aren't useful; periodic reflection turns raw chats into concise behavioral summaries. |
| **ExpeL** ([arXiv:2308.10144](https://arxiv.org/abs/2308.10144)) | Zhao et al. (2023 / AAAI-24) | *Experiential Learning*: autonomously distills reusable natural-language insights across historical runs and recalls them at inference. | Rules extracted from past trajectories steadily boost accuracy over time across tasks. |
| **MemGPT** ([arXiv:2310.08560](https://arxiv.org/abs/2310.08560)) | Packer et al. (2023) | OS-style virtual context management paging between fast in-prompt working memory and slow archival storage. | Separates fast `<= 150`-line `WAAA_SKILL.md` from large `WAAA Message Cache` history. |
| **PRELUDE & CIPHER** ([arXiv:2404.15269](https://arxiv.org/abs/2404.15269)) | Gao et al. (2024) | Infers descriptive latent user preferences from **implicit user edits/behavior** (`PRELUDE`) and retrieves `k`-closest contextual preferences (`CIPHER`). | Proves preferences can be learned passively from user actions (replies, mutes, ignores) without custom commands. |
| **AWM (Agent Workflow Memory)** ([arXiv:2409.07429](https://arxiv.org/abs/2409.07429)) | Wang et al. (2024) | Induces commonly reused multi-step workflows online & offline (`+24.6%` Mind2Web, `+51.1%` WebArena relative gains). | Recurring coordination flows (e.g., shortlist -> interview link) can be captured as repeatable rules. |
| **Zep / Graphiti** ([arXiv:2501.13956](https://arxiv.org/abs/2501.13956)) | Rasmussen et al. (2025) | Temporally-aware **Knowledge Graph** tracking when facts become valid or expire (`+18.5%` accuracy, `90%` lower latency on LongMemEval). | Highlights why temporary contexts (*"exam week"*) must carry expiry dates (`expiresAt`) instead of staying valid forever. |
| **Mem0** ([arXiv:2504.19413](https://arxiv.org/abs/2504.19413)) | Chhikara et al. (2025) | Incremental extraction & contradiction consolidation (`ADD / UPDATE / DELETE`) saving `>90%` token cost and `91%` p95 latency vs full replay. | Reinforces targeted minimal diffs (`WAAA Skill Revisions`) rather than replaying entire chat histories in prompts. |
| **MultiSessionCollab** ([arXiv:2601.02702](https://arxiv.org/abs/2601.02702)) | Mehri et al. (2026) | Generates reflection learning signals directly from implicit cross-session user interaction behavior. | Watching user effort/engagement across sessions improves collaboration automatically. |
| **ProMemAgent** ([arXiv:2610.27400](https://arxiv.org/abs/2610.27400)) | Xu et al. (Oct 2026) | Context-aware **prospective memory**: links earlier hints with delayed events hours/days later for proactive assistance. | Blueprint for future Phase 3 watchlist (*"shortlist tonight -> link 4 hours later"*). |
| **HabitusMem** ([arXiv:2611.25855](https://arxiv.org/abs/2611.25855)) | Lu et al. (Nov 2026) | Models preferences as revisable **belief records** (`belief + evidence + scope + status`) updated as user dispositions evolve. | Inspires WAAA's `evidenceCount >= 3` gate so one-off anomalies never corrupt durable rules. |

---

## 4. Evaluated Agent Patterns: Benefits & Trade-Offs

### Pattern A — "The Smart Notebook" *(Hermes Bounded Profile + `Reflexion`/`ExpeL`)*
- **How it works:** Keeps a compact `<= 150`-line `WAAA_SKILL.md` playbook cached in `WAAA Skill Store`. A scheduled nightly `WF-3` pass reviews logs/outcomes and proposes minimal Markdown rule diffs.
- **Pros:** Simplest to build and debug; millisecond triage lookups; low token cost; completely human-readable with `[Approve]`/`[Undo]`.
- **Cons:** Batch overnight updates only; no automatic passive tracking unless paired with behavioral signals.

### Pattern B — "The 3-Strike Habit Tracker" *(HabitusMem + `PRELUDE`/`CIPHER`)*
- **How it works:** Tracks owner actions (`reply_speed`, `ignored_alert`, `mute_change`) into scoped belief candidates and promotes habits automatically after repeated evidence.
- **Pros:** Zero typing needed from the user; adapts as schedules/semesters change.
- **Cons:** Risk of misreading anomalies (sleeping/traveling) without multi-strike thresholds; extra state tracking.

### Pattern C — "The Sticky-Note Watchlist" *(`ProMemAgent` + `Honcho` Dialectic)*
- **How it works:** Creates temporary 48-hour prospective cues when vague hints arrive (*"shortlist coming tonight"*), running multi-pass background reasoning to link delayed follow-ups across chats.
- **Pros:** Strongest cross-chat delayed-event prediction.
- **Cons:** Higher LLM token cost and tuning complexity.

### Pattern D — "The Relationship Web" *(`Zep/Graphiti` + `Mem0` Temporal KG)*
- **How it works:** Builds a bi-temporal knowledge graph linking people, groups, courses, and schedules in an external Graph DB.
- **Pros:** High multi-hop temporal accuracy across years of enterprise data.
- **Cons:** Heavy infrastructure overkill for a single-user n8n prototype (requires Neo4j/Postgres Graph setup).

### Pattern E — "Full Hybrid Stack" *(`Pattern A` + `Pattern B` + Light `Pattern C`)*
- **How it works:** Combines Smart Notebook + 3-Strike Belief Table + 48-Hour Prospective Cues inside n8n.
- **Pros:** Maximum intelligence inside n8n with zero external Graph DB.
- **Cons:** Adds 2 extra Data Tables and more test branches than needed for an MVP.

### Pattern **`A+`** — **SELECTED ACTIVE PATTERN** *(Pattern A + Lightweight 3-Strike Passive Signals)*
- **Why Selected:** Meets the user's primary goal—**simple architecture with dependable real-world performance**—using the **exact 7 n8n Data Tables already specified**, zero extra databases, and zero complex multi-pass LLM loops.

| Pattern | Zero-Prompt Learning | Event Prediction | Complexity / Maintenance | n8n Native Fit | Token Cost | Status in WAAA |
|---|---|---|---|---|---|---|
| **Pattern A** | Low–Moderate | Low–Moderate | Very Low | Native (7 tables) | Very Low | Base of `A+` |
| **`Pattern A+`** | **Good (3-Strike Passive)** | **Good (Rule + Event)** | **Low** | **Native (7 tables)** | **Low** | **Active Build** |
| **Pattern B** | High | Moderate | Medium | Needs Belief Table | Low–Moderate | Partial inside `A+` |
| **Pattern C** | High | Very High | Medium–High | Needs Cue Table | High | Phase 3 Upgrade |
| **Pattern D** | High | High | Very High | Requires Graph DB | Moderate–High | Out of Scope |
| **Pattern E** | Highest | High | Medium–High | Needs 9 tables | Moderate | Phase 3 Upgrade |

---

## 5. Active `Pattern A+` Specification for WAAA

```mermaid
flowchart LR
    Msg["Owner Actions and Alerts (Never Untrusted Chat Text)"] --> Signals["Capture Passive Signals in WAAA Episodic Feedback"]
    Signals --> Gate{"evidenceCount >= 3 for evidenceKey?"}
    Gate -->|No| Hold["Keep Candidate Observation (No Rule Change)"]
    Gate -->|Yes| Nightly["WF-3 Nightly Reflector"]
    Nightly --> Rev["Create Pending Diff in WAAA Skill Revisions"]
    Rev -->|User Approve / Bounded Apply + Undo| Store["Update WAAA Skill Store (<= 150 lines) + WAAA Rules"]
    Store --> Triage["WF-1 Fast Triage (<20ms Read)"]
```

### 5.1 Zero-Prompt Passive Signal Hooks (Using Existing 7 Tables)
Without requiring explicit user commands, WAAA logs candidate signals to `WAAA Episodic Feedback` using a deterministic `evidenceKey` + `targetPattern`:

1. **`passive_reply_fast` (Muted/Archived Group Engagement):**
   - *Trigger:* In `WF-1`, when `isFromMe === true` inside a muted/archived group AND the message quotes or follows within `<= 10 minutes` of another participant's message (`quotedMessageId` or recent `WAAA Message Cache` sender).
   - *Evidence Key:* `vip_candidate:<chatId>:<targetSenderId>` -> signals that the user actively engages with this contact even in a muted group.
2. **`passive_alert_ignored` (Repeated False-Positive Signal):**
   - *Trigger:* In `WF-2` / `WF-3`, when a `normal` keyword alert stored in `WAAA Message Cache` (`alertDispatched: true`) remains unacknowledged (`!acknowledged`) for `> 24 hours` with zero user reply in that chat.
   - *Evidence Key:* `suppress_candidate:<chatId>:<matchedRuleKey>` -> signals repeated alert fatigue.
3. **`passive_mute_changed` (Manual Chat Triage Signal):**
   - *Trigger:* Baileys `chats.update` detects the owner manually muted/archived or unmuted a chat.
   - *Evidence Key:* `scope_candidate:<chatId>:<muted|unmuted>`.

### 5.2 Safety, Confidence & Curation Rules
1. **3-Strike Confidence Gate (`evidenceCount >= 3`):** `WF-3` groups unprocessed rows in `WAAA Episodic Feedback` by `evidenceKey`. Only when `count >= 3` does it synthesize a proposal in `WAAA Skill Revisions` (`status: 'pending'`). Single anomalies (sleeping, one-off chats) never mutate rules.
2. **Strict Anti-Injection Isolation (`EC-24`):** External third-party WhatsApp message bodies (`isFromMe === false`) **never** write to `WAAA Episodic Feedback` or `WAAA_SKILL.md`. Only owner-originated actions (`isFromMe === true`), alert non-engagement telemetry, or authenticated Telegram/Dashboard commands feed `WF-3`.
3. **Hermes-Style Boundedness & Curator Pruning:**
   - Core `WAAA_SKILL.md` stays `<= 150` lines (overflow spills to `references/*.md`).
   - Unused auto-promoted rules decay `active -> stale (14 days) -> archived (30 days)` (`enabled = false` in `WAAA Rules`) while manual/pinned rules stay untouched.
   - Every change retains `previousContent` in `WAAA Skill Revisions` for 1-click **`[Undo]`**.

### 5.3 Future Phase 3 Upgrade Path (`Pattern C` / `Pattern E`)
Once `Pattern A+` is verified in production, adding a `WAAA Prospective Cues` table (`48h` TTL) for cross-chat delayed-intention matching (*"shortlist tonight -> interview link 6 hours later"*) upgrades WAAA seamlessly to `Pattern E` without refactoring `WF-1` or `SUB-1`.
