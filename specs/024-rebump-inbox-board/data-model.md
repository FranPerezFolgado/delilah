# Data model: 024

No schema change, no migration.

## InboxItem (daemon `inbox.rs`, client `api.ts`)
Existing fields unchanged. Added:
| Field | Type | Meaning |
|---|---|---|
| `expires_at` | `Option<DateTime<Utc>>` / `string?` | When a *notice* disappears by itself. Absent for anything that awaits a decision. |

## Expiry lives (derived, constants in `inbox.rs`)
| Kind group | Life from `since` |
|---|---|
| `paused` (usage pause) | 24 h |
| merged, PR opened, turn done | 2 d |
| any other notice kind | 7 d |
| `needs_you` kinds (the 8 blocking + failed, branch, base-stale, suggest-review, handoff) | none |

Items without `since` get no `expires_at` (they cannot be aged).

## Client derived values (`needsYou.ts`)
- `needsYou(inbox): InboxItem[]` = items whose kind is in `NEEDS_YOU` (fixture-pinned superset of `BLOCKING`).
- `waitingTasks(tasks): Task[]` = tasks with status `waiting-for-user`.
- Unit labels: items → "por resolver"; tasks → "esperan".

## UI state (not persisted)
- `armed` and `pending: { itemId, endsAt }` live in `InboxView`, so changing selection does not drop a pending send.
