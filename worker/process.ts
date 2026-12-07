// Finding and running the command-line tools the worker relies on (claude, codex, edge-tts).
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

/** PATH as a GUI-launched Orca may not have it: where these CLIs usually install. */
export function searchPath(): string[] {
  const home = homedir()
  const extra = [
    join(home, '.local', 'bin'),
    join(home, '.npm-global', 'bin'),
    join(home, '.bun', 'bin'),
    join(home, '.volta', 'bin'),
    join(home, '.claude', 'local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin'
  ]
  return [...new Set([...(process.env.PATH ?? '').split(delimiter).filter(Boolean), ...extra])]
}

/** The environment a child runs with: ours, with the wider PATH. */
export const childEnv = () => ({ ...process.env, PATH: searchPath().join(delimiter) })

export function findCli(name: string): string | undefined {
  const names = process.platform === 'win32' ? [`${name}.cmd`, `${name}.exe`, name] : [name]
  for (const dir of searchPath()) {
    for (const n of names) {
      const full = join(dir, n)
      if (existsSync(full)) return full
    }
  }
  return undefined
}

export interface Output {
  stdout: string
  stderr: string
}

/** Runs a command to the end; rejects with the tail of its output when it exits non-zero. */
export function run(cmd: string, args: string[], stdin: string, cwd: string, signal: AbortSignal): Promise<Output> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: childEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32'
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += d.toString()))
    child.stderr.on('data', (d) => (stderr += d.toString()))
    const abort = () => child.kill()
    signal.addEventListener('abort', abort, { once: true })
    child.on('error', reject)
    child.on('close', (code) => {
      signal.removeEventListener('abort', abort)
      if (signal.aborted) reject(Object.assign(new Error('已取消'), { code: 'timeout' }))
      else if (code === 0) resolve({ stdout, stderr })
      else reject(exitError(cmd.split(/[\\/]/).pop() ?? cmd, code, stderr || stdout))
    })
    child.stdin.end(stdin)
  })
}

/** "claude 結束代碼 1：…the last of what it printed". */
export const exitError = (name: string, code: number | string | null, output: string) =>
  new Error(`${name} 結束代碼 ${code}：${output.trim().slice(-400)}`)

export function alive(pid: number | undefined): boolean {
  if (!pid) return false
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))
