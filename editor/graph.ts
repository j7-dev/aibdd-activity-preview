// The flow as a graph of what is drawn: the model the player, the narration and the storyboard all
// read. Built by to-mermaid.ts alongside the Mermaid code, but independent of Mermaid itself.

export type GraphNodeKind = 'step' | 'card' | 'decision' | 'outcome' | 'outcome-bad' | 'outcome-ok' | 'start' | 'end' | 'bar' | 'missing'

/** What a drawn node stands for, so the player can walk the flow and narrate it. */
export interface GraphNode {
  id: string
  kind: GraphNodeKind
  /** Plain text: the short title of a card, the question of a decision, the words of an outcome. */
  text: string
  actor?: string
  /** The STEP id in the file (`1`, `2a`), for cards that are steps. */
  stepId?: string
  section?: string
}

export interface GraphEdge {
  from: string
  to: string
  label?: string
  dashed: boolean
  /** Mermaid's id for the drawn edge: `L_<from>_<to>_<n>`, n counting repeats of the same pair. */
  key: string
}

/** Nodes in drawing order, edges in drawing order. */
export interface FlowGraph {
  nodes: Map<string, GraphNode>
  edges: GraphEdge[]
}
