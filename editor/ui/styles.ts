// The editor's own look. Colours come from Orca's --orca-* variables, so a theme switch restyles it
// without a reload.
import { ACTOR_COLORS } from '../to-mermaid'

/** One tint per actor class (`.node.a0` …), from the same palette as the legend. */
export const ACTOR_CSS = ACTOR_COLORS.map((c, i) => `.node.a${i} { --ac: ${c}; }`).join('\n')

export const EDITOR_CSS = `
  html, body { margin: 0; height: 100%; overflow: hidden; }
  body {
    display: flex; flex-direction: column;
    font: 13px system-ui, sans-serif;
    color: var(--orca-foreground, #ddd); background: var(--orca-background, #1e1e1e);
  }
  .bar {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    padding: 6px 10px; border-bottom: 1px solid var(--orca-border, #444);
  }
  .title { font-weight: 600; margin-right: 8px; }
  .legend { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
  .chip {
    display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px;
    border-radius: 999px; border: 1px solid var(--c); font-size: 12px;
  }
  .chip::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
  button {
    font: inherit; font-size: 12px; padding: 2px 10px; cursor: pointer;
    color: var(--orca-secondary-foreground, inherit);
    background: var(--orca-secondary, #2a2a2a);
    border: 1px solid var(--orca-border, #555); border-radius: var(--orca-radius, 4px);
  }
  button[aria-pressed="true"] { background: var(--orca-accent, #444); color: var(--orca-accent-foreground, inherit); }
  .main { flex: 1; display: flex; min-height: 0; }
  .viewport { flex: 1; position: relative; overflow: hidden; cursor: grab; }
  .viewport.dragging { cursor: grabbing; }
  .canvas { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  .canvas svg { display: block; max-width: none !important; }
  .source {
    flex: 1; margin: 0; padding: 12px; overflow: auto; white-space: pre;
    font: 12px ui-monospace, monospace; background: var(--orca-card, transparent);
  }
  .side {
    width: 280px; overflow: auto; padding: 8px 10px; font-size: 12px;
    border-left: 1px solid var(--orca-border, #444); background: var(--orca-card, transparent);
  }
  .side h3 { margin: 4px 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--orca-muted-foreground, #999); }
  .side .item { margin: 0 0 8px; padding: 6px 8px; border-radius: var(--orca-radius, 4px); background: var(--orca-muted, #2a2a2a); }
  .side .where { font-weight: 600; }
  .side .cat { font-family: ui-monospace, monospace; color: var(--orca-primary, #6af); }
  .side .warn .cat { color: var(--orca-destructive, #f66); }
  .error {
    position: absolute; left: 10px; right: 10px; bottom: 10px; padding: 8px 10px; white-space: pre-wrap;
    border-radius: var(--orca-radius, 4px); font: 12px ui-monospace, monospace;
    background: var(--orca-destructive, #a33); color: var(--orca-destructive-foreground, #fff);
  }
  .empty { padding: 24px; color: var(--orca-muted-foreground, #999); }
  [hidden] { display: none !important; }

  /* ── Diagram. Unscoped on purpose: Mermaid measures labels in the page before laying out. ── */
  .ap-head { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 11px; line-height: 18px; margin-bottom: 3px; }
  .ap-num {
    display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px;
    box-sizing: border-box; border-radius: 9px; font-weight: 700; font-size: 11px; color: #fff; background: var(--ac, #64748b);
  }
  .ap-actor { font-weight: 600; color: var(--ac, var(--orca-muted-foreground, #999)); }
  .ap-note { font-size: 11px; }
  .ap-title { display: block; font-size: 13px; line-height: 19px; font-weight: 500; }
  .ap-detail { display: block; font-size: 11px; line-height: 16px; opacity: .72; margin-top: 4px; }
  .ap-file { display: block; font-size: 10px; line-height: 14px; opacity: .55; margin-top: 4px; font-family: ui-monospace, monospace; }
  .ap-code { font-family: ui-monospace, monospace; font-weight: 700; }
  .canvas svg { font-family: system-ui, sans-serif !important; }
  .canvas svg .nodeLabel, .canvas svg .label { color: var(--orca-foreground, #ddd) !important; }
  .canvas svg .node rect, .canvas svg .node path, .canvas svg .node polygon, .canvas svg .node circle {
    fill: var(--orca-card, #222) !important; stroke: var(--orca-border, #555) !important; stroke-width: 1px !important;
  }
  .canvas svg .node.ac rect, .canvas svg .node.ac path {
    fill: color-mix(in srgb, var(--ac) 11%, var(--orca-card, #222)) !important;
    stroke: color-mix(in srgb, var(--ac) 65%, var(--orca-card, #222)) !important; stroke-width: 1.5px !important;
  }
  .canvas svg .node.decision polygon, .canvas svg .node.decision path {
    fill: color-mix(in srgb, #f59e0b 12%, var(--orca-card, #222)) !important; stroke: #d97706 !important; stroke-width: 1.5px !important;
  }
  .canvas svg .node.outcome-bad rect, .canvas svg .node.outcome-bad path {
    fill: color-mix(in srgb, #ef4444 10%, var(--orca-card, #222)) !important; stroke: color-mix(in srgb, #ef4444 55%, var(--orca-card, #222)) !important;
  }
  .canvas svg .node.outcome-bad .nodeLabel { color: color-mix(in srgb, #ef4444 70%, var(--orca-foreground, #ddd)) !important; }
  .canvas svg .node.outcome-ok rect, .canvas svg .node.outcome-ok path {
    fill: color-mix(in srgb, #10b981 10%, var(--orca-card, #222)) !important; stroke: color-mix(in srgb, #10b981 55%, var(--orca-card, #222)) !important;
  }
  .canvas svg .node.bar rect, .canvas svg .node.bar path { fill: var(--orca-muted-foreground, #888) !important; stroke: none !important; }
  .canvas svg .node.marker circle { fill: var(--orca-muted-foreground, #888) !important; stroke: none !important; }
  .canvas svg .node.marker .nodeLabel { color: var(--orca-background, #111) !important; font-size: 11px; }
  .canvas svg .node.missing rect, .canvas svg .node.missing path { stroke: #ef4444 !important; stroke-dasharray: 4 3; }
  .canvas svg .flowchart-link, .canvas svg .edgePath path { stroke: color-mix(in srgb, var(--orca-muted-foreground, #888) 80%, transparent) !important; stroke-width: 1.4px !important; }
  .canvas svg marker path { fill: var(--orca-muted-foreground, #888) !important; stroke: none !important; }
  .canvas svg .edgeLabel, .canvas svg .edgeLabel p, .canvas svg .edgeLabel span, .canvas svg .labelBkg {
    background: var(--orca-background, #111) !important; background-color: var(--orca-background, #111) !important;
    color: var(--orca-muted-foreground, #aaa) !important; font-size: 11.5px; line-height: 15px;
  }
  .canvas svg .edgeLabel rect { fill: var(--orca-background, #111) !important; opacity: 1 !important; }
  .canvas svg .cluster rect {
    fill: color-mix(in srgb, var(--orca-foreground, #ddd) 3%, transparent) !important;
    stroke: var(--orca-border, #444) !important; stroke-width: 1px !important; rx: 12px; ry: 12px;
  }
  .canvas svg .cluster .nodeLabel, .canvas svg .cluster-label .nodeLabel { color: var(--orca-muted-foreground, #999) !important; font-weight: 600; font-size: 12px; }

  /* ── Playback ── */
  .canvas.anim { transition: transform .75s cubic-bezier(.45, 0, .2, 1); }
  .touring .canvas svg .node, .touring .canvas svg .edgeLabel .label, .touring .canvas svg .flowchart-link, .touring .canvas svg .cluster {
    transition: opacity .45s ease; opacity: .14;
  }
  .touring .canvas svg .seen { opacity: .5 !important; }
  .touring .canvas svg .lit { opacity: 1 !important; }
  .touring .canvas svg .node.lit rect, .touring .canvas svg .node.lit path, .touring .canvas svg .node.lit polygon, .touring .canvas svg .node.lit circle {
    stroke: var(--orca-primary, #6af) !important; stroke-width: 2.5px !important;
    filter: drop-shadow(0 0 10px color-mix(in srgb, var(--orca-primary, #6af) 55%, transparent));
  }
  .touring .canvas svg .flowchart-link.lit {
    stroke: var(--orca-primary, #6af) !important; stroke-width: 2.6px !important;
    stroke-dasharray: 7 5 !important; animation: ap-flow .6s linear infinite;
  }
  @keyframes ap-flow { to { stroke-dashoffset: -12; } }
  .player {
    position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%);
    width: min(760px, calc(100% - 32px)); box-sizing: border-box; padding: 12px 14px 10px;
    border-radius: 12px; border: 1px solid var(--orca-border, #444);
    background: color-mix(in srgb, var(--orca-card, #222) 94%, transparent);
    box-shadow: 0 10px 30px rgba(0, 0, 0, .28); backdrop-filter: blur(6px); cursor: default;
  }
  .caption { display: flex; align-items: flex-start; gap: 10px; min-height: 44px; font-size: 17px; line-height: 1.5; font-weight: 500; }
  .caption .who {
    flex: none; margin-top: 2px; padding: 1px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
    color: #fff; background: var(--ac, #64748b); line-height: 22px;
  }
  .caption .line { flex: 1; }
  .player[data-tone="bad"] .line { color: color-mix(in srgb, #ef4444 75%, var(--orca-foreground, #ddd)); }
  .player[data-tone="ok"] .line { color: color-mix(in srgb, #10b981 75%, var(--orca-foreground, #ddd)); }
  .player[data-tone="choice"] .line { color: color-mix(in srgb, #f59e0b 70%, var(--orca-foreground, #ddd)); }
  .player[data-tone="intro"] .line, .player[data-tone="branch"] .line, .player[data-tone="end"] .line { color: var(--orca-muted-foreground, #aaa); }
  .controls { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
  .controls button { min-width: 30px; }
  .track { flex: 1; height: 6px; border-radius: 3px; background: var(--orca-muted, #333); cursor: pointer; position: relative; overflow: hidden; }
  .track .fill { position: absolute; inset: 0 auto 0 0; background: var(--orca-primary, #6af); border-radius: 3px; transition: width .3s; }
  .controls .sep { width: 1px; align-self: stretch; margin: 2px 4px; background: var(--orca-border, #444); }
  .status { font-size: 11.5px; color: var(--orca-muted-foreground, #999); margin-top: 6px; min-height: 0; }
  .status:empty { display: none; }
  .status.err { color: var(--orca-destructive, #f66); }
  .voice-notice { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 6px 10px; border-radius: 8px; font-size: 12.5px; line-height: 1.5;
    color: var(--orca-foreground, #ddd); background: color-mix(in srgb, #f59e0b 14%, transparent); border: 1px solid color-mix(in srgb, #f59e0b 45%, transparent); }
  .voice-notice .msg { flex: 1 1 260px; }
  .voice-notice button { font-size: 12px; padding: 2px 10px; }
  .voice-notice button.primary { font-weight: 700; }
  .voice-notice button.close { padding: 2px 6px; opacity: .7; }
  .count { font-size: 11.5px; color: var(--orca-muted-foreground, #999); min-width: 52px; text-align: right; font-variant-numeric: tabular-nums; }
`

export const ANIM_CSS = `
  .anim-view { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  .anim-empty { margin: auto; max-width: 520px; padding: 24px; text-align: center; }
  .anim-empty h2 { font-size: 20px; margin: 0 0 10px; }
  .anim-empty p { color: var(--orca-muted-foreground, #999); line-height: 1.6; }
  .anim-empty button.primary { font-size: 15px; padding: 8px 20px; margin-top: 6px; background: var(--orca-primary, #3b82f6); color: var(--orca-primary-foreground, #fff); border-color: transparent; }
  .anim-status.err { color: var(--orca-destructive, #f66); }
`
