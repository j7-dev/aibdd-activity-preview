// What the narration and the cartoon share: answers are saved under a hash of the prompt, read back
// from the plugin's storage, and requested from the worker, which may not be approved yet.

/** A short hex digest of the prompt: the storage key its answer is kept under. */
export async function sha256(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** A saved answer, if there is one of the right shape (none in a browser client, or when not granted). */
export async function loadSaved<T>(key: string, guard: (v: unknown) => v is T): Promise<T | undefined> {
  try {
    const saved: unknown = await orca.storage.get(key)
    return guard(saved) ? saved : undefined
  } catch {
    return undefined
  }
}

export const errorCode = (err: unknown) => (err as { code?: string } | null)?.code
export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))

/** The worker is not running: most often its permissions have not been approved yet. */
export const workerUnavailable = (err: unknown) => ['unavailable', 'unknown_method'].includes(errorCode(err) ?? '')
export const WORKER_UNAVAILABLE = '無法啟動這個 plugin 的 worker：請先在 Orca 核准它的權限'
