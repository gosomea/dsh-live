/**
 * Qwen3-ASR provider for DSH's official speech-to-text service.
 *
 * The model runs in a long-lived Python sidecar on the local GPU. Presence of
 * the interpreter and model is checked at startup; when either is missing the
 * provider is simply not registered, so Voice Input's automatic selection
 * falls back to its other providers (SenseVoice by default).
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { createInterface, type Interface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export const QWEN3_ASR_ID = 'qwen3-asr'
const QWEN3_LANGUAGES = ['auto', 'zh', 'en', 'yue'] as const

export interface Qwen3AsrConfig {
  readonly enabled?: boolean
  readonly python?: string
  readonly model?: string
  readonly script?: string
  readonly device?: string
  readonly dtype?: 'bfloat16' | 'float16' | 'float32'
  readonly maxNewTokens?: number
  readonly startupTimeoutMs?: number
  readonly requestTimeoutMs?: number
  /** Begin loading the model in the background as soon as the provider registers. Defaults to true. */
  readonly warmOnLoad?: boolean
}

export interface Qwen3AsrLogger {
  info?(message: string): void
  warn?(message: string): void
}

export interface SpeechInputLike {
  readonly audio: Uint8Array
  readonly language: string
}

export interface TranscriptLike {
  readonly text: string
  readonly audioSeconds: number
  readonly inferenceSeconds: number
}

export interface SpeechProviderLike {
  readonly info: {
    readonly id: string
    readonly name: string
    readonly location: 'host-local'
    readonly languages: readonly string[]
  }
  transcribe(input: SpeechInputLike, signal: AbortSignal): Promise<TranscriptLike>
}

export interface Qwen3AsrBinding {
  readonly available: true
  readonly provider: SpeechProviderLike
  readonly client: Qwen3AsrClient
  readonly label: string
  readonly model: string
  readonly device: string
}

export interface Qwen3AsrUnavailable {
  readonly available: false
  readonly reason: string
}

interface ResolvedSpec {
  readonly python: string
  readonly script: string
  readonly model: string
  readonly localModel: boolean
  readonly device: string
  readonly dtype: 'bfloat16' | 'float16' | 'float32'
  readonly maxNewTokens: number
  readonly startupTimeoutMs: number
  readonly requestTimeoutMs: number
  readonly label: string
}

interface SidecarReply {
  readonly ok: boolean
  readonly text?: string
  readonly language?: string
  readonly audio_seconds?: number
  readonly inference_ms?: number
  readonly error?: string
}

interface Pending {
  resolve(reply: SidecarReply): void
  reject(error: Error): void
}

function isFile(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isFile()
  } catch {
    return false
  }
}

function isDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory()
  } catch {
    return false
  }
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

function modelLabel(model: string): string {
  const name = basename(model.replace(/[\\/]+$/, ''))
  if (/1\.7[Bb]/i.test(name)) return 'Qwen3-ASR 1.7B'
  if (/0\.6[Bb]/i.test(name)) return 'Qwen3-ASR 0.6B'
  if (name === '' || name === 'model') return 'Qwen3-ASR'
  return name
}

function defaultDshHome(env: NodeJS.ProcessEnv): string {
  return resolve(env.DSH_HOME && env.DSH_HOME.trim() !== '' ? env.DSH_HOME : join(homedir(), '.dsh'))
}

function bundledSidecar(): string {
  return fileURLToPath(new URL('../python/qwen3_asr_sidecar.py', import.meta.url))
}

/** Resolve the local installation and return either a binding or the reason it is unavailable. */
export function resolveQwen3Asr(
  options: {
    readonly config?: Qwen3AsrConfig
    readonly env?: NodeJS.ProcessEnv
    readonly defaultScript?: string
    readonly logger?: Qwen3AsrLogger
  } = {},
): Qwen3AsrBinding | Qwen3AsrUnavailable {
  const env = options.env ?? process.env
  const config = options.config ?? {}
  if (config.enabled === false || env.DSH_QWEN3_ASR_DISABLED === '1' || env.DSH_QWEN3_ASR_DISABLED === 'true') {
    return { available: false, reason: 'disabled' }
  }
  const dshHome = defaultDshHome(env)
  const root = join(dshHome, 'qwen3-asr')
  const script = config.script ?? env.DSH_QWEN3_ASR_SCRIPT ?? options.defaultScript ?? bundledSidecar()
  if (!isFile(script)) return { available: false, reason: 'sidecar-script-not-found' }

  const pythonCandidates = [
    config.python,
    env.DSH_QWEN3_ASR_PYTHON,
    process.platform === 'win32' ? join(root, 'venv', 'Scripts', 'python.exe') : join(root, 'venv', 'bin', 'python'),
  ].filter((item): item is string => typeof item === 'string' && item.trim() !== '')
  const python = pythonCandidates.find(isFile)
  if (python === undefined) return { available: false, reason: 'python-not-found' }

  let model = config.model ?? env.DSH_QWEN3_ASR_MODEL
  if (model === undefined || model.trim() === '') {
    const modelCandidates = [
      join(root, 'Qwen3-ASR-1.7B'),
      join(root, 'Qwen3-ASR-0.6B'),
    ]
    model = modelCandidates.find(item => isFile(join(item, 'config.json')))
  }
  if (model === undefined || model.trim() === '') return { available: false, reason: 'model-not-found' }
  const localModel = isDirectory(model) && isFile(join(model, 'config.json'))
  if ((isDirectory(model) || /[\\/]/.test(model)) && !localModel) {
    return { available: false, reason: 'model-not-found' }
  }
  // A bare HF repo id only works when the caller explicitly configured it.
  const explicitModel = config.model !== undefined || (env.DSH_QWEN3_ASR_MODEL !== undefined && env.DSH_QWEN3_ASR_MODEL !== '')
  if (!localModel && !explicitModel) return { available: false, reason: 'model-not-found' }

  const device = config.device ?? env.DSH_QWEN3_ASR_DEVICE ?? 'cuda:0'
  const dtype = config.dtype ?? (env.DSH_QWEN3_ASR_DTYPE as ResolvedSpec['dtype'] | undefined) ?? 'bfloat16'
  const maxNewTokens = config.maxNewTokens ?? 512
  const startupTimeoutMs = config.startupTimeoutMs ?? 240_000
  const requestTimeoutMs = config.requestTimeoutMs ?? 120_000
  const label = `${modelLabel(model)} (local GPU)`
  const spec: ResolvedSpec = {
    python,
    script,
    model,
    localModel,
    device,
    dtype,
    maxNewTokens,
    startupTimeoutMs,
    requestTimeoutMs,
    label,
  }
  const client = new Qwen3AsrClient(spec, options.logger)
  const provider: SpeechProviderLike = {
    info: {
      id: QWEN3_ASR_ID,
      name: label,
      location: 'host-local',
      languages: QWEN3_LANGUAGES,
    },
    transcribe: async (input, signal) => await client.transcribe(input.audio, input.language, signal),
  }
  return { available: true, provider, client, label, model, device }
}

export class Qwen3AsrClient {
  private child: ChildProcessWithoutNullStreams | null = null
  private reader: Interface | null = null
  private readyPromise: Promise<void> | null = null
  private resolveReady: (() => void) | null = null
  private rejectReady: ((error: Error) => void) | null = null
  private isReady = false
  private starting = false
  private disposed = false
  private nextId = 0
  private readonly pending = new Map<string, Pending>()
  private stderrTail: string[] = []
  private loadMs: number | null = null
  private lastInferenceMs: number | null = null
  private lastError: string | null = null
  private readonly spec: ResolvedSpec
  private readonly logger: Qwen3AsrLogger | undefined

  constructor(spec: ResolvedSpec, logger?: Qwen3AsrLogger) {
    this.spec = spec
    this.logger = logger
  }

  status(): Record<string, unknown> {
    return {
      available: true,
      providerId: QWEN3_ASR_ID,
      state: this.isReady ? 'ready' : this.starting ? 'loading' : this.lastError === null ? 'cold' : 'failed',
      label: this.spec.label,
      model: modelLabel(this.spec.model),
      device: this.spec.device,
      dtype: this.spec.dtype,
      loadMs: this.loadMs,
      lastInferenceMs: this.lastInferenceMs,
      lastError: this.lastError,
    }
  }

  /** Start loading the model in the background; safe to call repeatedly. */
  warm(): void {
    void this.ensureReady().catch((error: unknown) => {
      this.lastError = messageOf(error)
      this.logger?.warn?.(`[dsh-live] Qwen3-ASR warm-up failed: ${this.lastError}`)
    })
  }

  async transcribe(wav: Uint8Array, language: string, signal: AbortSignal): Promise<TranscriptLike> {
    signal.throwIfAborted()
    await this.ensureReady()
    signal.throwIfAborted()
    const child = this.child
    if (child === null || !this.isReady) throw new Error('Qwen3-ASR sidecar is not ready')
    const id = `q${++this.nextId}`
    const hint = QWEN3_LANGUAGES.includes(language as (typeof QWEN3_LANGUAGES)[number]) ? language : 'auto'
    const wav_b64 = Buffer.from(wav).toString('base64')
    const reply = await new Promise<SidecarReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('Qwen3-ASR request timed out'))
      }, this.spec.requestTimeoutMs)
      timer.unref?.()
      const onAbort = (): void => {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(new Error('Qwen3-ASR request aborted'))
      }
      signal.addEventListener('abort', onAbort, { once: true })
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          signal.removeEventListener('abort', onAbort)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          signal.removeEventListener('abort', onAbort)
          reject(error)
        },
      })
      try {
        child.stdin.write(`${JSON.stringify({ id, wav_b64, language: hint })}\n`)
      } catch (error) {
        this.pending.delete(id)
        clearTimeout(timer)
        signal.removeEventListener('abort', onAbort)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
    if (!reply.ok) throw new Error(reply.error ?? 'Qwen3-ASR failed')
    const inferenceMs = Number(reply.inference_ms ?? 0)
    this.lastInferenceMs = inferenceMs
    return {
      text: String(reply.text ?? ''),
      audioSeconds: Number(reply.audio_seconds ?? 0),
      inferenceSeconds: inferenceMs / 1000,
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    this.isReady = false
    this.starting = false
    const error = new Error('Qwen3-ASR provider disposed')
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
    this.rejectReady?.(error)
    this.rejectReady = null
    this.resolveReady = null
    const child = this.child
    this.child = null
    this.reader?.close()
    this.reader = null
    if (child !== null && child.exitCode === null) {
      try {
        child.stdin.write('{"type":"shutdown"}\n')
      } catch {
        // ignore
      }
      const killTimer = setTimeout(() => {
        try {
          child.kill()
        } catch {
          // ignore
        }
      }, 1500)
      killTimer.unref?.()
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null) {
          resolve()
          return
        }
        const timer = setTimeout(() => {
          try {
            child.kill()
          } catch {
            // ignore
          }
          resolve()
        }, 2500)
        timer.unref?.()
        child.once('exit', () => {
          clearTimeout(timer)
          clearTimeout(killTimer)
          resolve()
        })
      })
    }
  }

  private ensureReady(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('Qwen3-ASR provider disposed'))
    if (this.isReady && this.child !== null) return Promise.resolve()
    if (this.readyPromise !== null) return this.readyPromise
    this.readyPromise = this.start().finally(() => {
      this.readyPromise = null
    })
    return this.readyPromise
  }

  private start(): Promise<void> {
    this.stopChild()
    this.isReady = false
    this.starting = true
    this.lastError = null
    const args = [
      this.spec.script,
      '--model', this.spec.model,
      '--device', this.spec.device,
      '--dtype', this.spec.dtype,
      '--max-new-tokens', String(this.spec.maxNewTokens),
    ]
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...(this.spec.localModel ? { HF_HUB_OFFLINE: '1' } : {}),
      PYTHONIOENCODING: 'utf-8',
      PYTHONUTF8: '1',
      TRANSFORMERS_VERBOSITY: 'error',
    }
    return new Promise<void>((resolve, reject) => {
      let settled = false
      const finish = (error?: Error): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.resolveReady = null
        this.rejectReady = null
        this.starting = false
        if (error !== undefined) {
          this.lastError = error.message
          reject(error)
        } else {
          resolve()
        }
      }
      const timer = setTimeout(() => {
        const error = new Error(`Qwen3-ASR start timed out after ${this.spec.startupTimeoutMs} ms`)
        this.stopChild()
        finish(error)
      }, this.spec.startupTimeoutMs)
      timer.unref?.()
      let child: ChildProcessWithoutNullStreams
      try {
        child = spawn(this.spec.python, args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          env,
        })
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)))
        return
      }
      this.child = child
      this.stderrTail = []
      this.resolveReady = () => finish()
      this.rejectReady = (error) => finish(error)

      const reader = createInterface({ input: child.stdout, crlfDelay: Infinity })
      this.reader = reader
      reader.on('line', (line) => {
        if (line.trim() === '') return
        let message: Record<string, unknown>
        try {
          const parsed: unknown = JSON.parse(line)
          if (parsed === null || typeof parsed !== 'object') return
          message = parsed as Record<string, unknown>
        } catch {
          return
        }
        if (message.event === 'ready') {
          this.isReady = true
          this.loadMs = typeof message.load_ms === 'number' ? message.load_ms : null
          this.lastError = null
          const resolveReady = this.resolveReady
          this.resolveReady = null
          this.rejectReady = null
          this.starting = false
          // Called after assigning isReady so ensureReady resolves immediately.
          resolveReady?.()
          return
        }
        if (message.event === 'fatal') {
          const error = new Error(typeof message.error === 'string' ? message.error : 'Qwen3-ASR sidecar failed to start')
          this.lastError = error.message
          this.rejectReady?.(error)
          return
        }
        const id = message.id
        if (typeof id !== 'string') return
        const pending = this.pending.get(id)
        if (pending !== undefined) {
          this.pending.delete(id)
          pending.resolve(message as unknown as SidecarReply)
        }
      })
      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8')
        for (const line of text.split(/\r?\n/)) {
          if (line.trim() === '') continue
          this.stderrTail.push(line.trim())
          if (this.stderrTail.length > 24) this.stderrTail.shift()
        }
      })
      child.on('error', (error) => {
        this.handleExit(child, new Error(`Qwen3-ASR sidecar error: ${error.message}`))
      })
      child.on('exit', (code, signal) => {
        const tail = this.stderrTail.length > 0 ? `: ${this.stderrTail.slice(-3).join(' | ').slice(0, 400)}` : ''
        this.handleExit(child, new Error(`Qwen3-ASR sidecar exited (code=${String(code)}, signal=${String(signal)})${tail}`))
      })

      // Keep TS aware that resolving the outer promise happens via resolveReady in the line handler.
      void resolve
      void reject
    })
  }

  private handleExit(child: ChildProcessWithoutNullStreams, error: Error): void {
    if (this.child !== child) return
    this.child = null
    this.isReady = false
    this.starting = false
    this.lastError = error.message
    this.reader?.close()
    this.reader = null
    const rejectReady = this.rejectReady
    this.resolveReady = null
    this.rejectReady = null
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
    rejectReady?.(error)
  }

  private stopChild(): void {
    const child = this.child
    this.child = null
    this.reader?.close()
    this.reader = null
    this.isReady = false
    if (child !== null && child.exitCode === null) {
      try {
        child.kill()
      } catch {
        // ignore
      }
    }
  }
}

