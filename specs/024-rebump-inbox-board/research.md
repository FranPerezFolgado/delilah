# Research: 024 inbox and board

## Where is expiry decided?
- **Decision**: daemon, derived from `since` + per-kind life, applied in `collect()`.
- **Rationale**: one place, counters stay consistent across Dock badge/tray/UI, no schema change, survives restarts.
- **Alternatives**: client timers (diverge per window, badge wrong); a new `expires_at` column (migration for derivable data); reusing dismissals (30-day retention, wrong semantics).

## What never expires?
- **Decision**: every kind in `BLOCKING` plus `suggest-review` and `handoff` (they await a decision). Only the notice kinds from `notice_kind()` expire.
- **Rationale**: spec FR-011; `blocking_kinds.json` fixture already pins the blocking set.

## Counting
- **Decision**: a single `needsYou()` in a new `needsYou.ts`; unit words next to it.
- **Rationale**: today five sites repeat `BLOCKING.includes`, so a rule change drifts. Tasks count stays separate (`waitingTasks`).
- **Alternative**: compute the count in the daemon (`/inbox` summary): adds an endpoint for what the client already has.

## Send safety
- **Decision**: arm → confirm → 5 s cancel window → send. Reuse `ProposalCard` `UNDO_MS` pattern.
- **Rationale**: the answer cannot be recalled once sent, so the window goes before it, not after.
- **Alternative**: Undo after send (impossible for permissions/answers); confirm dialog (modal friction for a keyboard flow).

## Branch conflicts
- **Decision**: do not add merge-conflict detection; `base-stale` and `pr-blocked` stay. Record as follow-up.
- **Rationale**: needs git/PR probing outside this zone and overlaps spec E.

## Board layout
- **Decision**: CSS + small component changes; no layout library. `ResizeObserver` measuring already exists (`hiddenCols`); add left-edge symmetry.
- **Rationale**: keeps current look, minimal diff.
