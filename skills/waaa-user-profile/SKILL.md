---
name: waaa-user-profile
description: User alert preferences, VIP precedence, active schedule context, and predictive event heuristics for WAAA Pattern A+. Load on WF-1 message triage when contextual rules apply, and update only via WF-3 authenticated Skill Revisions.
version: 1
updatedAt: 2026-12-08T21:52:00+05:30
timezone: Asia/Kolkata
---

# WAAA User Profile Playbook

## Rule Precedence
Apply in strict order: `critical_override` > `allow_rule` > `active_temp_context` > `mute_suppression`.

## Active Context
- Role: Final-year CS student & job seeker.
- Quiet Hours: `23:30`–`07:00` IST (deliver `critical` `<1h` alerts immediately; suppress non-urgent digests).
- Default Scope: Personal Inbox + Muted/Archived Groups for VIP contacts and urgent deadlines.

## High-Priority Heuristics
- Escalate placement coordinators, professors, and key managers even inside muted or archived groups (`UC-1`).
- Escalate any schedule shift (*"preponed"*, *"moved"*, *"link active"*, *"cancelled"*) occurring within `60` minutes (`UC-3`).
- Recover post-read deletions (`UC-4`) and group admin deletions of owner posts (`UC-5`) without throttling.

## Pattern A+ Learning Guardrails
- Accept passive owner signals (`passive_reply_fast` `<= 10m`, `passive_alert_ignored` `> 24h`, `passive_mute_changed`) only via authenticated internal telemetry.
- Require `evidenceCount >= 3` strikes per `evidenceKey` before proposing a rule change in `WAAA Skill Revisions`.
- Retain `previousContent` on every revision for 1-click `[Undo]`; decay unused auto-promoted rules after `14d` stale -> `30d` disabled.

## Disclosed Reference Files
- Contact weights & VIP overrides: load [references/contacts-profile.md](./references/contacts-profile.md) during `UC-1` sender evaluation.
- Ignored spam/promo patterns: load [references/false-positives.md](./references/false-positives.md) before alerting on keyword matches.
- Multi-message event predictors: load [references/prediction-patterns.md](./references/prediction-patterns.md) when predicting follow-up deadlines.
