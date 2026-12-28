/**
 * Incremental Markdown-to-speech extraction for a streaming model reply.
 * It recognises fenced code blocks and table rows line by line, splits prose
 * at sentence boundaries as soon as a sentence is complete (so TTS can start
 * before the whole answer finishes), and flushes the tail at stream end.
 */
import { cleanForSpeech } from './speech-text.ts'

const STRONG = new Set(['。', '！', '？', '!', '?', '…', '；', ';'])
const CLOSERS = new Set(['”', '’', '」', '』', '）', ')', '】', ']', '》', '"', "'"])
const WEAK = new Set(['，', ',', '、', '：', ':'])

export interface SpeechStreamOptions {
  /** Longest run without a sentence end before a clause is cut. */
  maxChars?: number
}

interface Boundary {
  /** Index just after the boundary and any closing punctuation. */
  readonly end: number
  /** Whether the boundary itself should remain out of the spoken chunk. */
  readonly strong: boolean
}

function isAsciiWord(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9]/.test(char)
}

/** First sentence boundary in text, or undefined. */
function findBoundary(text: string): Boundary | undefined {
  for (let i = 0; i < text.length; i++) {
    const char = text[i] as string
    if (char === '\n') return { end: i + 1, strong: true }
    if (STRONG.has(char)) {
      let end = i + 1
      while (end < text.length && (STRONG.has(text[end] as string) || CLOSERS.has(text[end] as string))) end++
      return { end, strong: true }
    }
    if (char === '.') {
      const next = text[i + 1]
      if (next === undefined) return undefined
      if (/[\s\u3000]/.test(next) || /[\u2E80-\u9FFF\uF900-\uFAFF]/.test(next)) {
        let end = i + 1
        while (end < text.length && CLOSERS.has(text[end] as string)) end++
        return { end, strong: true }
      }
    }
  }
  return undefined
}

function findWeakCut(text: string, limit: number): number {
  for (let i = Math.min(limit, text.length) - 1; i >= Math.floor(limit * 0.45); i--) {
    const char = text[i] as string
    if (WEAK.has(char) || char === ' ' || char === '\n') return i + 1
  }
  return Math.min(limit, text.length)
}

/** Stateful reader for one model stream. */
export class SpeechStream {
  private readonly maxChars: number
  private pending = ''
  private line = ''
  private inFence = false

  constructor(options: SpeechStreamOptions = {}) {
    this.maxChars = Math.max(48, options.maxChars ?? 180)
  }

  /** Feed one text delta. Returns zero or more complete sentences ready for TTS. */
  feed(delta: string): string[] {
    if (!delta) return []
    const out: string[] = []
    this.line += delta.replace(/\r\n?/g, '\n')
    let newline = this.line.indexOf('\n')
    while (newline >= 0) {
      const rawLine = this.line.slice(0, newline)
      this.line = this.line.slice(newline + 1)
      this.consumeLine(rawLine)
      newline = this.line.indexOf('\n')
    }
    this.extractPending(out)
    this.extractLine(out)
    return out
  }

  /** Finish the stream. Drops an unclosed code fence and speaks the remaining prose tail. */
  flush(): string[] {
    const out: string[] = []
    if (this.inFence) {
      this.inFence = false
      this.line = ''
      this.pending = ''
      return out
    }
    const trimmed = this.line.trimStart()
    if (trimmed !== '' && !trimmed.startsWith('```') && !trimmed.startsWith('|')) {
      this.pending += this.line + '\n'
    }
    this.line = ''
    this.extractPending(out)
    if (this.pending.trim() !== '') {
      this.emit(out, this.pending)
      this.pending = ''
    }
    return out
  }

  private consumeLine(rawLine: string): void {
    const trimmed = rawLine.trim()
    if (trimmed.startsWith('```')) {
      this.inFence = !this.inFence
      return
    }
    if (this.inFence) return
    if (trimmed === '') {
      this.pending += '\n'
      return
    }
    if (/^\|.*\|$/.test(trimmed)) return
    if (/^[-*_]{3,}$/.test(trimmed)) return
    this.pending += rawLine + '\n'
  }

  private extractPending(out: string[]): void {
    for (;;) {
      const boundary = findBoundary(this.pending)
      if (boundary !== undefined) {
        this.emit(out, this.pending.slice(0, boundary.end))
        this.pending = this.pending.slice(boundary.end).replace(/^[ \t\n]+/, '')
        continue
      }
      if (this.pending.length > this.maxChars) {
        const cut = findWeakCut(this.pending, this.maxChars)
        this.emit(out, this.pending.slice(0, cut))
        this.pending = this.pending.slice(cut).replace(/^[ \t\n]+/, '')
        continue
      }
      break
    }
  }

  private extractLine(out: string[]): void {
    const trimmed = this.line.trimStart()
    if (trimmed === '' || trimmed.startsWith('```') || trimmed.startsWith('|')) return
    for (;;) {
      const boundary = findBoundary(this.line)
      if (boundary !== undefined) {
        this.emit(out, this.line.slice(0, boundary.end))
        this.line = this.line.slice(boundary.end).replace(/^[ \t]+/, '')
        continue
      }
      if (this.line.length > this.maxChars) {
        const cut = findWeakCut(this.line, this.maxChars)
        this.emit(out, this.line.slice(0, cut))
        this.line = this.line.slice(cut).replace(/^[ \t]+/, '')
        continue
      }
      break
    }
  }

  private emit(out: string[], raw: string): void {
    const cleaned = cleanForSpeech(raw)
    if (cleaned !== '') out.push(cleaned)
  }
}

