// The flow on screen right now, as the last good render left it. One object, shared by reference:
// render() writes it; the player, the narration and the cartoon read it.
import type { FlowGraph } from '../graph'

export interface Flow {
  graph?: FlowGraph
  title?: string
  /** Actor name → colour index (ACTOR_COLORS), as the legend shows it. */
  actors: Map<string, number>
}
