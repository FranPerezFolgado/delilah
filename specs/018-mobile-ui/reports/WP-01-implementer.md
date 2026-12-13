## WP-01 — done
Tasks:    T001 ✓, T002 ✓, T003 ✓
Files:    crates/delilah-daemon/Cargo.toml (rand 0.9, sha2 0.10, tower-http fs), Cargo.lock, src/lib.rs (pub mod auth), src/auth/{mod,devices,pairing,caller,class,api}.rs (stubs), app/vite.mobile.config.ts, app/mobile.html, app/src/mobile/main.tsx, app/package.json (build:mobile, build runs both), app/.gitignore (dist-mobile/)
Tests:    cargo build + cargo test -p delilah-daemon pass (1171); app tsc --noEmit and npm run build:mobile pass (dist-mobile/ produced). No new tests (scaffolding).
Notes:    ran `npm ci` in app/ (node_modules was missing; gitignored).
