// The person's view choices (direction, speed, voice…), in the frame's own localStorage: per
// machine, and the plugin asks for no capability to keep them.

const PREFIX = 'aibdd-activity-preview.'

export const prefs = {
  get(key: string, fallback: string) {
    try {
      return localStorage.getItem(PREFIX + key) ?? fallback
    } catch {
      return fallback
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(PREFIX + key, value)
    } catch {
      /* storage unavailable: keep it for this session only */
    }
  },
  flag(key: string, fallback: boolean) {
    return prefs.get(key, fallback ? '1' : '0') === '1'
  },
  setFlag(key: string, on: boolean) {
    prefs.set(key, on ? '1' : '0')
  }
}

export type Prefs = typeof prefs
