# Activity Preview

Orca custom editor that shows AIBDD `.activity` files as a readable step flow diagram.
Open a `.activity` file in Orca and switch to the **Activity Flow** tab next to Source.

- Read-only: it never writes the file. Edit in Source and the diagram redraws.
- Accepts both the strict v7 syntax (`[STEP:1]`, `[DECISION:2a]`, `[BRANCH:2a:guard]`,
  `[FORK]`/`[PARALLEL]`/`[JOIN]`, loop-back `[BRANCH:4a:否 -> 3]`) and the loose form
  (`STEP:1`, `DECISION:2a` with `-> guard -> STEP:3` or `-> guard -> free text`, `# ───` section headers).
- Cards show a number badge, the actor, and a short title. Parenthetical asides and the spec file are
  hidden until you press **細節**. Decision ids (`1a`, `2a`) are never shown: a decision with no
  question branches straight from its step, with the condition on each arrow.
- HTTP outcomes read as `403 Forbidden` (or the file's own words, `403 目前不開放報名`); error outcomes
  are red and end the flow, other outcomes flow on to the next step.
- Laid out with ELK: the main path stays straight and edges turn at right angles.
- Steps are coloured per actor; `# CiC(...)` notes and parse warnings are listed in the side panel.
- Pan by dragging, zoom with the wheel, double-click or **適應視窗** to fit, toggle vertical/horizontal,
  and view the generated Mermaid source.

## Layout

| Path | What |
| --- | --- |
| `editor/parse.ts` | `.activity` → syntax tree (never throws; bad lines become warnings) |
| `editor/to-mermaid.ts` | tree → Mermaid flowchart text, notes, actor legend |
| `editor/main.ts` | the editor UI (toolbar, pan/zoom, side panel, theme) |
| `editor/sync.ts` | the only code that talks to Orca (`orca.document.session()`, read-only) |
| `vendor/mermaid.min.js` | Mermaid 12.4.1, unmodified IIFE build (MIT, see `vendor/mermaid.LICENSE`) |
| `vendor/elk/` | @mermaid-js/layout-elk 1.0.2 (MIT) with elkjs (EPL-2.0), see `vendor/elk/NOTICE` |
| `samples/` | one file per dialect, to try the editor on |

The frame has no network, so Mermaid ships inside the plugin and is loaded as a classic script
(it sets `globalThis.mermaid`). It contains lodash's `Function("return this")` fallback, which only
runs when `globalThis` is missing and so never runs in the frame.

## Develop

```sh
orca plugin test plugins/activity-preview --json
orca plugin check plugins/activity-preview --json
orca plugin validate plugins/activity-preview --json
npx -p typescript tsc -p plugins/activity-preview --noEmit
orca plugin dev watch plugins/activity-preview --json   # needs your approval the first time
orca plugin shot local.activity-preview --editor plugins/activity-preview/samples/strict-v7.activity --json
```
