# Specification Quality Checklist: Task screen — sessions and terminal

**Created**: 2026-12-03 · **Feature**: [spec.md](../spec.md)

## Content Quality
- [x] Focused on user value (calm header, sessions, Dividir, reversible actions)
- [x] All mandatory sections completed (scenarios, requirements, success criteria, screenshots)
- [~] Some implementation names (component files) appear in Boundaries only, on purpose: the zone is fixed by the plan

## Requirement Completeness
- [x] No [NEEDS CLARIFICATION] markers; open decisions are Questions Q1–Q5 with defaults
- [x] Every item of row B of the plan maps to a requirement (header, Dividir, Detalle, Oficina out of tabs, phases, live-only tabs, read-only finished sessions, file icons, Autopilot chip, Preview, ⋯ menu with Reopen/Done+Undo, question card, Office navigation)
- [x] Success criteria are measurable; edge cases identified; scope bounded (A, D, E, I out)
- [x] Office look unchanged is a requirement (FR-018) and a success criterion (SC-006)

## Feature Readiness
- [x] Before / Target / Result screenshot table present
- [x] No daemon or contract change (FR-031)
