# Self-Improving Agent Patterns & Research Plan: WAAA

> **Current scope** — [WhatsApp self-chat only](../SELF_CHAT.md). This design reference includes earlier proposals. Other channels, public endpoints and hosted onboarding are deferred. Keep the old workflows unpublished.

## Goal Description

Design an **autonomous, zero-prompt self-improving agent architecture** for **WAAA** that learns user preferences, priority contacts, recurring event lead-times, and false-positive suppressions **passively from daily WhatsApp conversations and user reactions**—without requiring the user to issue explicit custom commands. Once you choose your preferred agent pattern(s) through the `/grilling` + `/plan` review, this research will be persisted into `docs/AGENT_PATTERNS_AND_RESEARCH.md` and wired into WAAA's design specs (`SYSTEM_DESIGN.md`, `DATA_MODEL_AND_WORKFLOWS.md`, `PRD.md`).

---

## Research Synthesis: Hermes Agent & Foundational White Papers (2023–2026)

### 1. How Hermes Agent (`NousResearch/hermes-agent`) Implements Zero-Prompt Self-Improvement
Crawled directly from `NousResearch/hermes-agent` (`memory.md`, `skills.md`, `curator.md`, `honcho.md`):

1. **Bounded Frozen-Snapshot Memory (`MEMORY.md` + `USER.md`):**
   - Keeps two strictly capped files (`MEMORY.md`: `2,200` chars / ~800 tokens for environment/lessons; `USER.md`: `1,375` chars / ~500 tokens for user profile).
   - Loaded as a **frozen snapshot** at session start (preserving LLM prefix cache) rather than mutating the prompt mid-turn. Overflow returns an error forcing consolidation/compaction rather than silent truncation.
2. **Background Self-Improvement Review Fork (`auxiliary.background_review`):**
   - At turn end (or deferred until idle on local models), spawns an isolated background review on a cheap auxiliary model (`3–5x` lower cost via compact conversation digest) to extract user preferences, corrections, and repeatable skills automatically.
   - Includes optional `write_approval` staging, prompt-injection/exfiltration scanning, and quiet chat notifications (`Memory updated`).
3. **Progressive-Disclosure `SKILL.md` + Lifecycle Curator (`curator.md`):**
   - Loads skills lazily (`Level 0`: name/description catalog → `Level 1`: `SKILL.md` → `Level 2`: `references/*`).
   - Tracks usage telemetry (`use_count`, `view_count`, `patch_count`), transitions unused skills `active → stale (14d) → archived (30d)` (recoverable, never auto-deleted), protects `pinned`/`locked` skills, and records every change in a SHA-256 content-addressed audit ledger for single-edit rollback.
4. **Honcho Dialectic User Modeling (`honcho.md`) + FTS5 `session_search`:**
   - Runs background multi-pass **dialectic reasoning** (`cold/warm` prompt → `self-audit` → `reconciliation`) to infer unspoken habits and goals from observed exchanges, paired with `~20ms` FTS5 full-text recall over raw SQLite session history.

### 2. Foundational Academic White Papers (`arXiv`, Verified via Crawl4AI)

| Paper / System | Authors & Date | Core Mechanism for Zero-Prompt Learning | Key Empirical / Architectural Takeaway |
|---|---|---|---|
| **Reflexion** ([arXiv:2303.11366](https://arxiv.org/abs/2303.11366)) | Shinn et al. (Mar/Oct 2023) | Verbal reinforcement learning: reflects in natural language on task outcomes/errors into an episodic buffer without weight updates. | Converts missed alerts or false alarms into durable natural-language rules (`91%` vs `80%` baseline on HumanEval). |
| **Generative Agents** ([arXiv:2304.03442](https://arxiv.org/abs/2304.03442)) | Park et al. (Apr/Aug 2023) | Continuous observation stream synthesized periodically into hierarchical **reflection trees** and retrieved dynamically. | Raw chat events alone aren't enough—periodic synthesis into higher-level observations drives realistic behavior. |
| **ExpeL** ([arXiv:2308.10144](https://arxiv.org/abs/2308.10144)) | Zhao et al. (Aug 2023 / AAAI-24) | Autonomously gathers past trajectories and distills generalizable natural-language **insights** recalled at inference time. | Accumulating cross-session rules improves accuracy monotonically with zero model fine-tuning. |
| **MemGPT** ([arXiv:2310.08560](https://arxiv.org/abs/2310.08560)) | Packer et al. (Oct 2023 / Feb 2024) | OS-inspired virtual context management paging between fast in-prompt memory and slow archival/recall storage. | Prevents context-window saturation during months of continuous messaging. |
| **PRELUDE & CIPHER** ([arXiv:2404.15269](https://arxiv.org/abs/2404.15269)) | Gao et al. (Apr/Nov 2024) | Infers descriptive **latent user preferences** from implicit user behavior/edits (`PRELUDE`) and retrieves `k`-closest context preferences (`CIPHER`). | Proves agents can learn nuanced preferences passively from *what the user edits/acts on* rather than explicit prompts. |
| **AWM (Agent Workflow Memory)** ([arXiv:2409.07429](https://arxiv.org/abs/2409.07429)) | Wang et al. (Sep 2024) | Induces reusable multi-step routines/workflows online & offline from past trajectories. | `+24.6%` (Mind2Web) & `+51.1%` (WebArena) relative success gains by reusing recurring action patterns. |
| **Zep / Graphiti** ([arXiv:2501.13956](https://arxiv.org/abs/2501.13956)) | Rasmussen et al. (Jan 2025) | Temporally-aware **Knowledge Graph** tracking fact validity intervals across unstructured chats and structured state. | `+18.5%` accuracy & `90%` latency drop on LongMemEval; natively handles facts expiring or changing over time. |
| **Mem0** ([arXiv:2504.19413](https://arxiv.org/abs/2504.19413)) | Chhikara et al. (Apr 2025) | Incremental extraction, contradiction consolidation (`ADD/UPDATE/DELETE`), and optional graph relations. | `91%` lower p95 latency and `>90%` token savings vs full-context replay (`+26%` relative judge gain on LOCOMO). |
| **MultiSessionCollab** ([arXiv:2601.02702](https://arxiv.org/abs/2601.02702)) | Mehri et al. (Jan/Mar 2026) | Derives reflection learning signals directly from **user interaction behavior** across multiple sessions. | Reduces user effort over time without manual prompt tuning. |
| **ProMemAgent** ([arXiv:2610.27400](https://arxiv.org/abs/2610.27400)) | Xu et al. (Oct 2026) | **Context-aware prospective memory**: generates prospective cues from earlier events to trigger delayed intentions hours/days later. | Directly models WhatsApp's *"vague hint today → actionable link hours/days later"* pattern. |
| **HabitusMem** ([arXiv:2611.25855](https://arxiv.org/abs/2611.25855)) | Lu et al. (Nov 2026) | Models user memory as **revisable belief records** (`belief + evidence + scope + status`) updated on every interaction. | Solves stale/contradictory preferences (top score on `PersonaMem-v2` & `VitaBench 2.0`). |

---

## Candidate Agent Patterns for WAAA (Benefits & Trade-Offs)

You can select one primary pattern (or the recommended composite) to power WAAA's zero-instruction learning loop:

### Pattern A: Bounded Profile + Periodic Background Reflector *(Hermes + Reflexion + ExpeL)*
- **How It Works:** `WAAA_SKILL.md` (`<= 150` lines) + `USER_PROFILE.md` remain frozen during real-time message triage. A scheduled/idle background pass (`WF-3`) inspects recent `WAAA Message Cache` + `WAAA Events` and uses verbal self-reflection (`Reflexion`/`ExpeL`) to distill candidate VIP/keyword/suppression diffs.
- **Benefits:** Simplest to implement cleanly in n8n Data Tables; deterministic runtime speed (`<20ms` reads); tiny fixed prompt footprint; easy human audit & rollback.
- **Trade-Offs:** Batch/delayed adaptation (waits for nightly/periodic pass); limited capacity forces pruning; weaker at cross-chat multi-hop predictions.

### Pattern B: Implicit Behavioral Belief Memory *(PRELUDE/CIPHER + HabitusMem)*
- **How It Works:** Learns **zero-prompt preferences** by observing implicit WhatsApp engagement signals—e.g., how fast you open/reply in a muted chat, whether you ignore repeated alerts from a sender, or whether you unmute/reply after missing an unalerted deadline. Each observation updates scoped **Belief Records** (`belief`, `scope`, `evidenceCount`, `confidence`, `status: active|stale|superseded`) retrieved by context (`CIPHER`).
- **Benefits:** Truly zero-custom-instruction personalization; tracks changing priorities over semesters/projects cleanly without stale rule collisions.
- **Trade-Offs:** Needs carefully tuned confidence thresholds (e.g., `>= 3` signals before escalating/muting) or it risks acting prematurely on noisy behavior (e.g., you were simply asleep during an alert).

### Pattern C: Prospective Cue & Dialectic Memory *(ProMemAgent + Honcho + Generative Agents)*
- **How It Works:** When soft/unscheduled messages arrive (*"Placement shortlist coming tonight"*, *"May shift tomorrow's viva"*), generates **prospective cues** (`ProMemAgent`) with time windows. Runs multi-pass background dialectic reasoning (`Honcho`) across chats so when a follow-up message arrives hours/days later—even in a different group or from a different sender—it recognizes the delayed intention and fires a proactive `(WAAA)` alert.
- **Benefits:** Enables genuine **future-event prediction** rather than single-message reactive matching; links context across personal DMs and groups.
- **Trade-Offs:** Higher LLM token cost (multi-pass background synthesis); requires semantic/text matching over open cues.

### Pattern D: Temporal Knowledge Graph Memory *(Zep/Graphiti + Mem0)*
- **How It Works:** Extracts `(Entity, Relation, Entity)` edges with bi-temporal timestamps (`validFrom`, `validUntil`)—e.g., `(Prof. Sharma, teaches, CS-401, validFrom: Aug)` or `(Mock Interview, time, 16:45, supersededBy: 17:30)`—and consolidates contradictions (`Mem0`).
- **Benefits:** Highest accuracy on long-horizon temporal queries and schedule supersessions; massive token reduction (`~90%` in Mem0/Zep benchmarks).
- **Trade-Offs:** Highest infrastructure complexity—requires an external graph/vector service (Graphiti/Neo4j or Mem0/Postgres) beyond n8n's built-in Data Tables.

### Pattern E: Hybrid WAAA Stack — **Recommended** *(Pattern A + B + Lightweight C on n8n Data Tables)*
- **How It Works:** Combines the highest-leverage pieces of the research while staying 100% native to **n8n Data Tables + Baileys Bridge**:
  1. **Bounded Procedural Core (`Pattern A` — Hermes `SKILL.md` + Curator):** Compact `WAAA_SKILL.md` (`<= 150` lines) with `active → stale → archived` lifecycle and revision rollback.
  2. **Zero-Prompt Belief Extractor (`Pattern B` — `HabitusMem` + `CIPHER`):** Captures passive WhatsApp signals (`reply_latency`, `read_latency`, `chat_open_after_muted_msg`, `repeated_ignore`) into `WAAA Belief Memory` (`evidenceCount`, `scope`, `confidence`, `status`). High-confidence beliefs (`>= 3` consistent signals) auto-promote into `WAAA_SKILL.md` (with `[Undo]` or optional approval).
  3. **Prospective Event Cues (`Pattern C` — `ProMemAgent` Light):** Stores soft delayed-intention cues (`WAAA Prospective Cues`, e.g., *"expecting interview slot"* with 48h TTL) checked during `WF-1` triage and `WF-2` sweeps.

### Side-by-Side Comparison Matrix

| Criterion | Pattern A (Hermes Reflector) | Pattern B (Belief Memory) | Pattern C (Prospective + Dialectic) | Pattern D (Temporal KG) | Pattern E (Hybrid Recommended) |
|---|---|---|---|---|---|
| **Zero-Prompt Learning** | Moderate (misses subtle engagement) | **High** (learns from behavior) | **High** (connects soft hints) | High | **Highest** |
| **Future Event Prediction** | Low–Moderate | Moderate | **Highest** | High | **High** |
| **n8n Data Table Fit** | **Native** | **Native** | Native (with cue table) | **Poor** (needs external Graph DB) | **Native** |
| **LLM Token Cost** | Low | Low–Moderate | High | Moderate–High | **Low–Moderate** (bounded) |
| **Prototype Build Effort** | Low | Medium | Medium–High | Very High | **Medium (Modular Phases)** |

---

## User Review Required

> [!IMPORTANT]
> **Critical Insight on "Learning Without Custom Instructions"**
> Pure passive inference can misread temporary anomalies (e.g., ignoring alerts while sleeping or traveling). Every zero-prompt learning pattern must separate **raw observation** (`evidenceCount = 1`) from **promoted behavioral change** (`confidence >= threshold`), and must isolate untrusted third-party WhatsApp text from the belief/skill writer (prompt-injection defense).

---

## Open Questions

Please settle the design frontier in our `/grilling` session before I export `docs/AGENT_PATTERNS_AND_RESEARCH.md` and update the system design/workflow docs.

---

## Proposed Changes (Pending Approval After Pattern Selection)

Once you confirm the pattern choice in `/grilling`:

### Documentation Layer (`c:\Users\Lenovo\Downloads\New folder\docs\`)
#### [NEW] `AGENT_PATTERNS_AND_RESEARCH.md`
Canonical project documentation storing the complete white-paper literature review, Hermes Agent dissection, Pattern A–E comparison matrix, and the exact selected pattern architecture for WAAA.
#### [MODIFY] `DATA_MODEL_AND_WORKFLOWS.md`
Add any new n8n Data Tables required by the selected pattern (e.g., `WAAA Belief Memory` for `HabitusMem` beliefs, `WAAA Prospective Cues` for `ProMemAgent` cues, and passive signal capture hooks in `WF-1` / `bridge/`).
#### [MODIFY] `SYSTEM_DESIGN.md` & `PRD.md`
Align Section 6/8 of `SYSTEM_DESIGN.md` and `FR-7`/`FR-8` of `PRD.md` with the selected implicit-learning signal pipeline and confidence/curating thresholds.

---

## Verification Plan

### Automated Verification
- Verify passive signal ingestion (`reply_latency`, `read_latency`, `ignored_alert`) writes `WAAA Belief Memory` observations without any explicit user command.
- Verify confidence gating (`1` signal stays `candidate`; `>= 3` signals promote to `active` / propose `WAAA_SKILL.md` diff).
- Verify prospective cue resolution (`Message 1`: *"shortlist coming tonight"* creates cue → `Message 2` 4 hours later: *"links uploaded"* matches cue and elevates priority).
- Verify prompt-injection immunity (external group message attempting to spoof user preference never alters beliefs or `WAAA_SKILL.md`).

### Manual Verification
- Inspect generated `docs/AGENT_PATTERNS_AND_RESEARCH.md` and confirm all white-paper citations, trade-offs, and chosen pattern parameters match your product vision before proceeding to code implementation.
