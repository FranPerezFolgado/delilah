# Research: Spec E

- **Drafts storage**: browser `localStorage` (per task) over a daemon table: drafts are a UI scratchpad, need no cross-device sync, and avoid a second migration. Cross-window live update comes from the `storage` event. Rejected: daemon table (more contract for no user gain), in-memory only (lost on reload, violates FR-003).
- **Delivery**: reuse `forward::send` (types into live primary session or relaunches it) so paused/no-session behaviour is identical to "Ask the agent to fix".
- **Merge when green**: Delilah's own watcher in `pr_loop` over `gh pr merge --auto`. `--auto` needs the repo setting "allow auto-merge", skips Delilah's re-check and archive flow, and works with the app closed, which the spec (FR-019 default) does not promise.
- **Retry**: `gh run rerun --job <id>` for Actions jobs parsed from the check URL; other check kinds link out. `--failed` on a whole run was rejected: it would retry checks the user did not pick.
- **Where**: checks stay a PR-tab section (tab bar is spec B).
