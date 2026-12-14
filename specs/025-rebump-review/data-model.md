# Data model: Spec E

- `pull_requests.merge_when_green` (TEXT, NULL): JSON `{"method":"squash","armed_at":"…","state":"waiting|merging","head":"<sha at arm>","armed_by":"<gh login at arm>","dropped":{"reason":"closed|merged|draft|changes-requested|account-changed|head-changed|method-not-allowed|merge-failed|cancelled","at":"…"}|null}`. NULL = never armed. Written by arm/disarm routes and the watcher only.
- Draft comment (browser): `{id, file, line, side: add|del|ctx, text, created_at}` under `delilah.review-drafts.<task>`.
- Check view (derived): existing check + `rerunnable`, `detail`.
