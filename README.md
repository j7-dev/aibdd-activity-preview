# AIBDD Activity Preview

**English** | [繁體中文](README.zh-TW.md)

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

## ▶ 播放: the flow as a video

**▶ 播放** walks the diagram scene by scene: the camera moves to each step, the step lights up, the
arrow it came along is drawn as travelled, and a caption says who does what. Steps already shown stay
half lit as a trail.

- Order: an overview, then the main path top to bottom (at each branch it takes the happy case:
  not an error, not a loop back, `否則` counts as the ordinary case), then every other branch as a short
  "如果「…」→" until it ends or rejoins a step already shown. Parallel paths all play before the join.
- Controls: ⏮ ⏸ ⏭, click the bar to jump, speed 1× / 1.5× / 0.75×, **Space** pause, **← / →** previous /
  next scene, **Esc** stop. Dragging or zooming pauses.
- This costs nothing: the scenes come from the diagram itself, no LLM is involved.

### ✨ 白話旁白 (optional)

Captions are the step titles from the file, which are often engineering language. **✨ 白話旁白** asks
the LLM CLI you already use to rewrite them for people with no background, on your own subscription:

- `claude -p --model haiku` (Claude Code) or `codex exec` (Codex). The worker picks an agent running in
  Orca right now, else whichever CLI is installed (Claude first).
- One call per flow. The worker sends a compact table (one line per step or result: id, actor, title,
  condition; no spec file names, no notes), runs the CLI in an empty temporary folder with no tools, no
  settings, hooks, MCP servers or project instructions, and asks for one JSON object back. A 20-step flow
  is about 2.5k tokens with Claude Haiku.
- The answer is saved in the plugin's storage, keyed by a hash of that table: playing the same flow
  again costs nothing; editing a step makes a new table and asks again only when you press the button.
- **✨ 白話** switches between narration and the original titles; **↻** writes it again.

### 🔊 語音

The player reads each caption aloud and moves on when the line has been spoken (then a short beat),
so the pace follows the voice. **🔊** turns it off; the button next to it switches between three
Taiwanese Mandarin voices (曉臻、雲哲、曉雨). Speed 1.5× / 0.75× also speeds up or slows down the voice.

- The worker makes an mp3 per caption with [edge-tts](https://github.com/rany2/edge-tts) (Microsoft's
  neural voices, free, no key): the `edge-tts` command if installed, else run on the fly by `uvx` or
  `pipx run`. About 1.5 s and 30 KB per line; the next two lines are fetched while one plays.
- The caption text is sent to Microsoft's online speech service; nothing else is. Arrows, brackets,
  URL paths and HTTP verbs are left out of what is read.
- Each mp3 is kept in the frame's IndexedDB, so a flow heard once replays with no request at all.
- Without a worker or edge-tts, the frame's own speech voice is tried (often missing on Linux), and
  otherwise the player runs silently on reading time and says why.
- The worker asks for one line at a time. A voice that does not answer (Microsoft's voices now and
  then refuse for a few minutes) is tried twice, then the line is read by another voice, and that
  voice is skipped for two minutes. A notice under the caption says what happened, in plain words,
  with buttons to switch to a female voice or try again (or, if the browser blocked the sound, to
  carry on with it).
- Every click in the editor unlocks the sound, so a cartoon that starts a minute after its button
  (while the storyboard is written) still plays with the voice.

## 🎬 動畫: the flow as an explainer cartoon

**🎬 動畫** retells the flow for people with no background: characters (管理員小美、後台系統、寄信服務…)
on a stage, props flying between them (an envelope with the password, a pass for the login), screens
popping up, speech bubbles, a tick or a cross, with the voice reading each line. Main path first, then
up to three "如果…" scenes. Each scene shows which step of the flow it stands for, so it can be checked
against the diagram.

- The LLM only writes a storyboard: a small JSON format (cast, scenes, and six actions: enter / exit,
  screen, send, think, say, ok / fail, with a fixed set of props). It never writes code. `story.ts`
  checks the answer and drops anything outside the format; `stage.ts` acts it out with characters and
  props drawn in `art.ts` (plain SVG, no third-party artwork) and the Web Animations API.
- One call per flow with the stronger model, `claude -p --model sonnet` (or `codex exec` with medium
  effort): about 30 s and 6k tokens for the 20-step admin login flow. That is longer than a panel request may
  wait and than a worker is sure to live, so the worker starts the CLI as a detached process writing to
  a folder of its own, and the editor asks every few seconds until the storyboard is saved.
- Saved in the plugin's storage, keyed by a hash of the flow: replaying costs nothing; **↻** writes a new
  one. Controls: ⏮ ⏸ ⏭, the bar, 🔊, Space / ← / →, Esc closes.

The worker is the only part that runs code outside the frame, so the plugin is `trusted-worker` and asks for
`storage:own` (the saved narration) and `agent:read` (which agent is running). Without approval, or
without either CLI, playback still works with the original captions.

## Layout

| Path | What |
| --- | --- |
| `editor/parse.ts` | `.activity` → syntax tree (never throws; bad lines become warnings) |
| `editor/graph.ts` | the flow graph model the player, narration and storyboard read |
| `editor/to-mermaid.ts` | tree → flow graph, Mermaid flowchart text, notes, actor legend |
| `editor/protocol.ts` | the editor ↔ worker contract: requests, saved records, storage keys, voices |
| `editor/llm.ts` | shared by narration and storyboard: table cells, JSON out of an answer |
| `editor/main.ts` | puts the editor together and switches views (diagram, source, cartoon) |
| `editor/ui/` | the editor's pieces: `viewport` (pan/zoom), `player`, `voice`, `narration`, `anim-panel`, `side-panel`, `mermaid` (loader), `styles`, `prefs`, `dom` |
| `editor/sync.ts` | reads the document from Orca (`orca.document.session()`, read-only) |
| `editor/tour.ts` | flow graph → ordered scenes for the player |
| `editor/narrate.ts` | narration prompt and answer parsing |
| `editor/story.ts` | storyboard format, scriptwriter prompt, validation |
| `editor/stage.ts` | acts a storyboard out on an SVG stage |
| `editor/art.ts` | the cartoon's characters and props (SVG) |
| `editor/speech.ts` | reads captions aloud: worker mp3, IndexedDB cache, browser voice fallback |
| `worker/main.ts` | registers the worker's three requests |
| `worker/agents.ts` | one `AgentRunner` per LLM CLI (`claude -p`, `codex exec`); picks the one to use |
| `worker/story-job.ts` | the storyboard as a detached background run that outlives a request |
| `worker/speech.ts` | `edge-tts`, one line at a time, with retries and fallback voices |
| `worker/process.ts` | finding and running CLIs |
| `worker/node.d.ts` | the few Node types the worker uses, so no `node_modules` is needed |
| `vendor/mermaid.min.js` | Mermaid 12.4.1, unmodified IIFE build (MIT, see `vendor/mermaid.LICENSE`) |
| `vendor/elk/` | @mermaid-js/layout-elk 1.0.2 (MIT) with elkjs (EPL-2.0), see `vendor/elk/NOTICE` |
| `samples/` | one file per dialect, to try the editor on |

The frame has no network, so Mermaid ships inside the plugin and is loaded as a classic script
(it sets `globalThis.mermaid`). It contains lodash's `Function("return this")` fallback, which only
runs when `globalThis` is missing and so never runs in the frame.

## Develop

```sh
orca plugin test plugins/aibdd-activity-preview --json
orca plugin check plugins/aibdd-activity-preview --json
orca plugin validate plugins/aibdd-activity-preview --json
npx -p typescript tsc -p plugins/aibdd-activity-preview --noEmit
orca plugin dev watch plugins/aibdd-activity-preview --json   # needs your approval (trusted-worker)
orca plugin shot local.aibdd-activity-preview --editor plugins/aibdd-activity-preview/samples/strict-v7.activity --json
```
