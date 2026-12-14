# Quickstart: Spec E

`scripts/preview.sh --fresh`, register a fixture repo, use the fake `gh` of `screens.spec.ts` (`DELILAH_GH_BIN`). Comment on lines in Changes → send; PR tab → retry a failed check; arm merge when green, flip the fake check to success, watch it merge. Checks: `cargo test -p delilah-daemon`, `cd app && npx tsc --noEmit && npx vitest run`, `npx playwright test e2e/pr.spec.ts`.
