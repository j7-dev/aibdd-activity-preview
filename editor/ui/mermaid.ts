// Mermaid (a classic script that sets globalThis.mermaid) plus the ELK layout, which lines the main
// path up straight and routes edges at right angles. Without ELK it falls back to Mermaid's dagre.
// Both ship in vendor/ and load on first use.

export interface MermaidRenderer {
  /** The diagram as SVG markup, in the current Orca theme. */
  render(id: string, code: string): Promise<string>
  /** Orca's theme changed: configure again before the next render. */
  themeChanged(): void
}

/** `vendor`: the URL of the plugin's vendor/ folder (resolved by the entry, which knows where it is). */
export function createMermaid(vendor: URL): MermaidRenderer {
  let elkReady = false
  let loading: Promise<MermaidApi> | undefined
  let configuredDark: boolean | null = null

  function load(): Promise<MermaidApi> {
    loading ??= new Promise<MermaidApi>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = new URL('mermaid.min.js', vendor).href
      script.onload = () => (globalThis.mermaid ? resolve(globalThis.mermaid) : reject(new Error('mermaid did not load')))
      script.onerror = () => reject(new Error('could not load vendor/mermaid.min.js'))
      document.head.append(script)
    }).then(async (m) => {
      try {
        const elk = (await import(new URL('elk/mermaid-layout-elk.esm.min.mjs', vendor).href)) as { default: unknown }
        m.registerLayoutLoaders(elk.default)
        elkReady = true
      } catch (err) {
        console.warn('aibdd-activity-preview: ELK layout unavailable, using dagre', err)
      }
      return m
    })
    return loading
  }

  function configure(m: MermaidApi) {
    const dark = document.documentElement.classList.contains('dark')
    if (configuredDark === dark) return
    configuredDark = dark
    m.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: dark ? 'dark' : 'default',
      layout: elkReady ? 'elk' : 'dagre',
      fontFamily: 'system-ui, sans-serif',
      themeVariables: { background: 'transparent', fontSize: '13px', fontFamily: 'system-ui, sans-serif' },
      flowchart: { htmlLabels: true, curve: 'rounded', wrappingWidth: 220, padding: 12, nodeSpacing: 32, rankSpacing: 34, diagramPadding: 12 },
      elk: { nodePlacementStrategy: 'BRANDES_KOEPF', mergeEdges: false, considerModelOrder: 'NODES_AND_EDGES', cycleBreakingStrategy: 'GREEDY_MODEL_ORDER' }
    })
  }

  return {
    async render(id, code) {
      const m = await load()
      configure(m)
      return (await m.render(id, code)).svg
    },
    themeChanged() {
      configuredDark = null
    }
  }
}
