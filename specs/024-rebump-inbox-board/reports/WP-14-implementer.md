## WP-14 — done
Tasks:    T025 ✓, T001 note ✓
Files:    docs/status.md — spec 024 built list + known limits; docs/usage.md — Inbox (counting, notices, keyboard, armed send, resolving), board, sidebar, status bar fold; docs/architecture.md — expires_at/include_expired and needsYou.ts in the inbox row; docs/decisions.md — 116 counting, 117 derived expiry, 118 armed send + 5 s, 119 no conflict detector, 120 clearable vs needs-you; specs/024-rebump-inbox-board/spec.md — target crops marked to-be-produced
Tests:    none (docs only)
Notes:    Decision 120 records the open finding (clearable follows BLOCKING, counting NEEDS_YOU) as a known limit, not a resolution. Life values taken from inbox_policy::life (paused 24 h, pr-opened/turn-done 2 d, parent-task notices 7 d). Existing usage.md line about "sidebar counts what blocks an agent" replaced by the counting bullet. Status line in usage.md uses English UI text with the Spanish names where they are literal strings in the app.
