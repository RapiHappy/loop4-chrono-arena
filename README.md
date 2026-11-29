# loop4-lecodes

A LeCodes app. The whole SDK is available as globals (`UIScreen`, `UIText`, `Scene2D`, …) —
no imports needed. `main.ts` is the entry point.

## Run it

```
lecodes dev                  # live on your phone: scan the QR with the LeCodes app, hot reload
lecodes compile -o app.js    # bundle to a single self-contained JS file
```

## Test it (no device needed)

```
lecodes render --png shot.png    # headless screenshot of the running app
lecodes test                     # run tests/*.flow.json — the starter ships with a passing one
```

Scenario format + conventions: see [CLAUDE.md](./CLAUDE.md) (written for AI assistants, useful
for humans too).

## Put it on the platform

This project is local-only. To give it a home on le.codes (web editor, sharing, OTA updates):

```
lecodes login                    # once per machine
lecodes link                     # create a project from this folder and connect it
lecodes push -m "initial"        # upload it as the first checkpoint (--publish to go live)
```

Already made the project in the web editor? `lecodes link --project <uuid>` adopts it — it
shows what your next push would change there before connecting anything.

## Go native

```
lecodes app init ios         # generate a native Xcode shell in ios/
lecodes app sync             # embed the compiled bundle + plugins into it
lecodes app open             # open it in Xcode, build & run
```

## Prologue and controls

- **Спаси клона** is a short scripted opening: the Runner reaches a core and is hit by a Sniper; continue into the normal match and use the Shield to rewrite the outcome.
- Desktop keys: `1` Runner, `2` Sniper, `3` Shield, `4` Eon; `Space` launch, `R` clear route, `Q/E` or mouse wheel rotate Sniper/Shield.
- Browser hosts synthesize short effects with Web Audio after the first user gesture; supported LeCodes hosts use the built-in `Sound` / `audio` fallback.

## Arenas

- **Хроно-Сектор** — classic core-control arena.
- **Зеркальная Цитадель** — narrow central gates and flank cover.
- **Разлом** — paired portals teleport units and redirect sniper lasers; portal crossings are shown in the battle event feed.
- **Призма-01** — four angled mirror segments reflect laser rays, sharing the four-bounce limit with shields.
- **Хроно-Реактор** — center gate opens at simulation tick 90 (1.50s); side panels accelerate units by 1.6×.
- **Эон** — deploys an 88px chrono field that slows units to 0.45× and halves sniper charge progress inside the field.

## Layout

- `main.ts` — the app's entry point. Add more .ts files freely and import them from
  `main.ts`; a file named `main.ts` is always the entry.
- `tests/` — headless flow tests (`lecodes test`); failing steps dump the frame to
  `tests/.artifacts/`
- `CLAUDE.md` — guidance for AI assistants (the headless feedback loop + testability conventions)
- `assets/` — images/fonts the app references (created on demand)
- `tsconfig.json` + `.lecodes/types/` — generated IDE types (rewritten by the CLI; don't edit).
  They come from the SDK bundled in the CLI; `lecodes update` refreshes them from the platform.
- `.lecodes/` is gitignored — per-checkout state (those types + `manifest.json`, this machine's
  sync cursor once linked). After a fresh git clone: `lecodes update`, then
  `lecodes link --project <uuid>` to re-attach.
- `.lecodesignore` — files a future `lecodes push` would skip

Full command list: `lecodes --help`.


## Gameplay quality fixes

- Fresh installs use **Призма-01**; legacy arena values outside the three main maps migrate to Prism.
- The prologue waits for a real Shield route and judges the actual simulation (clone survives and scripted Sniper is destroyed), rather than auto-playing and forcing a win.
- Route gestures start only in the player's base. The handle is an explicit hit target; unrelated touches no longer steal route gestures.
- Title screen uses a compact three-arena selector; portrait safe margins and unit cards were tightened.
