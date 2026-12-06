// Only the parts of mermaid (vendor/mermaid.min.js, an IIFE that sets globalThis.mermaid) this editor uses.
interface MermaidApi {
  initialize(config: Record<string, unknown>): void
  render(id: string, text: string): Promise<{ svg: string }>
  registerLayoutLoaders(loaders: unknown): void
}

declare var mermaid: MermaidApi | undefined
