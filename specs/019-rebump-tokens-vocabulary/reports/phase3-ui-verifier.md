# Phase 3 UI verification (theme selector), preview slot 4
Browser pane lacked JS eval, so state checks ran via Playwright (headless Chromium) against http://localhost:1504; UI was English (labels Automatic/Light/Dark).
1. PASS: Settings radiogroup "Automatic/Light/Dark" sits right after the Language group. From Light, ArrowRight -> Dark (selected, focus moves); ArrowLeft x2 -> Automatic.
2. PASS: Light -> data-theme=light, --bg #f6f6f4; Dark -> data-theme=dark, --bg #202125, immediately, no reload. Automatic -> attribute removed, localStorage "auto", --bg follows emulated prefers-color-scheme (dark #202125 / light #f6f6f4, live switch).
3. PASS: after reload data-theme=dark and localStorage["delilah.theme"]=dark; attribute already present when body first appears (MutationObserver), so no flash.
4. PARTIAL: tokens --ctl (controls) vs --bd (cards): dark #767981 vs #33353b (control lighter); light #80838a vs #e3e3df (control is DARKER, i.e. higher contrast, not lighter). Computed .seg border: light rgb(128,131,138), dark rgb(118,121,129). Not literally "lighter" in light theme.
Console errors: none. Note: theme choice persisted across fresh browser contexts (appears stored daemon-side too).
