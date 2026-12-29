// The Node APIs the worker uses; the plugin ships no @types/node.
declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
}
declare module 'node:fs' {
  export const constants: { O_RDONLY: number; O_NOFOLLOW: number; O_NONBLOCK: number }
  export function existsSync(path: string): boolean
  export function readFileSync(path: string, encoding: 'utf8'): string
}
declare module 'node:fs/promises' {
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function readFile(path: string): Promise<{ length: number; toString(encoding: 'base64'): string }>
  export function realpath(path: string): Promise<string>
  export function mkdir(path: string, options?: { mode?: number; recursive?: boolean }): Promise<void>
  export function rename(from: string, to: string): Promise<void>
  export function readdir(path: string): Promise<string[]>
  export function open(path: string, flags: 'wx', mode: number): Promise<{
    writeFile(data: string, encoding: 'utf8'): Promise<void>
    sync(): Promise<void>
    close(): Promise<void>
  }>
  export function mkdtemp(prefix: string): Promise<string>
  export function writeFile(path: string, data: string | Uint8Array): Promise<void>
  export function symlink(target: string, path: string): Promise<void>
  export function rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>
}
declare module 'node:path' {
  export function basename(path: string): string
  export function relative(from: string, to: string): string
  export function dirname(path: string): string
  export function join(...parts: string[]): string
  export function resolve(...parts: string[]): string
  export const sep: string
}
declare module 'node:url' {
  export function fileURLToPath(url: string): string
}
declare module 'node:child_process' {
  type Stream = { setEncoding(encoding: 'utf8'): void; on(event: 'data', listener: (chunk: string) => void): void }
  export type ChildProcess = {
    stdin: { write(text: string): void; end(): void; on(event: 'error', listener: () => void): void }
    stdout: Stream
    stderr: Stream
    kill(): void
    on(event: 'error', listener: (error: Error) => void): void
    on(event: 'close', listener: (code: number | null) => void): void
  }
  export function spawn(
    command: string,
    args: readonly string[],
    options?: { cwd?: string; env?: Record<string, string | undefined>; stdio?: 'pipe' }
  ): ChildProcess
  export function execFile(
    file: string,
    args: readonly string[],
    options: { timeout?: number; maxBuffer?: number; env?: Record<string, string | undefined>; cwd?: string },
    callback: (error: (Error & { code?: number | string }) | null, stdout: string, stderr: string) => void
  ): ChildProcess
}
declare const process: { platform: string; env: Record<string, string | undefined>; getuid?: () => number }
declare module 'node:fs/promises' {
  type Stats = { uid: number; mode: number; ino: number; dev: number; size: number; isDirectory(): boolean; isSymbolicLink(): boolean; isFile(): boolean; isSocket(): boolean }
  export function lstat(path: string): Promise<Stats>
  export function open(path: string, flags: number): Promise<{
    stat(): Promise<Stats>
    read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>
    close(): Promise<void>
  }>
}
declare module 'node:crypto' {
  export function createHash(algorithm: 'sha256'): { update(text: string): { digest(encoding: 'hex'): string } }
}
declare module 'node:net' {
  export function createConnection(path: string): AsyncIterable<string> & {
    setEncoding(encoding: 'utf8'): void
    write(line: string): void
    destroy(error?: Error): void
  }
}
declare function fetch(
  url: string,
  init?: { signal?: unknown; redirect?: 'manual'; credentials?: 'omit' }
): Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; body: ReadableStream<Uint8Array> | null }>
declare const Buffer: {
  from(data: ArrayBuffer | Uint8Array): { length: number; toString(encoding: 'base64'): string }
  from(data: string, encoding: 'base64' | 'utf8'): Uint8Array
}
