// Small helpers shared by the narration and the storyboard: both send the flow to an LLM CLI as a
// table and get one JSON object back. Pure, so the worker and the editor can both import it.

/** A table cell: no column separator, no line break. */
export const cell = (s: string) => s.replace(/[|\n]/g, ' ').trim()

/** The JSON object in a model's answer, ignoring any words or code fences around it. */
export function extractJson(answer: string): unknown {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('回覆裡沒有 JSON 物件')
  return JSON.parse(answer.slice(start, end + 1)) as unknown
}

/** Which model wrote a saved record, and what it cost: `claude haiku，1234 tokens`. */
export const modelLabel = (r: { model: string; tokens?: number }) => `${r.model}${r.tokens ? `，${r.tokens} tokens` : ''}`
