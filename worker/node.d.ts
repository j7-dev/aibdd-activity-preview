// Only the parts of Node the worker uses, so the plugin type-checks without @types/node or a
// node_modules folder. The worker runs in Orca's Node process, which has all of these.
declare const process: { env: Record<string, string | undefined>; platform: string; kill(pid: number, signal?: number): boolean }

declare module 'node:child_process' {
  interface Readable {
    on(event: 'data', listener: (chunk: { toString(): string }) => void): void
  }
  interface ChildProcess {
    stdout: Readable
    stderr: Readable
    stdin: { end(data: string): void }
    kill(): boolean
    pid?: number
    unref(): void
    on(event: 'error', listener: (err: Error) => void): void
    on(event: 'close', listener: (code: number | null) => void): void
  }
  export function spawn(
    command: string,
    args: string[],
    options: { cwd?: string; env?: Record<string, string | undefined>; stdio?: string[] | 'ignore'; shell?: boolean; detached?: boolean }
  ): ChildProcess
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean
}

declare module 'node:fs/promises' {
  export function mkdtemp(prefix: string): Promise<string>
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function readFile(path: string): Promise<{ toString(encoding: 'base64'): string; length: number }>
  export function mkdir(path: string, options: { recursive?: boolean }): Promise<string | undefined>
  export function writeFile(path: string, data: string): Promise<void>
  export function rm(path: string, options: { recursive?: boolean; force?: boolean }): Promise<void>
}

declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
}

declare module 'node:path' {
  export const delimiter: string
  export function join(...parts: string[]): string
}
