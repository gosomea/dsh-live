/**
 * Turn model Markdown into text that sounds natural when read by a Chinese
 * voice. This is intentionally dependency-free: it removes what should not be
 * spoken (code blocks, tables, HTML, images, long display formulas), keeps
 * prose, and transliterates small inline formulas into short spoken Chinese.
 */

const SUPERSCRIPT: Record<string, string> = { '2': '的平方', '3': '的立方' }

function superscript(exponent: string): string {
  const e = exponent.trim()
  if (SUPERSCRIPT[e] !== undefined) return ` ${SUPERSCRIPT[e]} `
  return ` 的 ${e} 次方 `
}

/** Convert one inline formula into short Chinese speech. Unknown commands are dropped. */
export function speakFormula(formula: string): string {
  let s = formula
  for (let i = 0; i < 5; i++) {
    const before = s
    s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, ' $1 除以 $2 ')
    s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, ' 根号 $1 ')
    s = s.replace(/\\(?:text|mathrm|mathbf|operatorname)\s*\{([^{}]+)\}/g, ' $1 ')
    if (s === before) break
  }
  s = s
    .replace(/\\(?:left|right|displaystyle|textstyle|quad|qquad|,|;|!|:|\s)/g, ' ')
    .replace(/\\(?:cdot|times)\b/g, ' 乘 ')
    .replace(/\\div\b/g, ' 除以 ')
    .replace(/\\pm\b/g, ' 正负 ')
    .replace(/\\(?:leq?|le)\b/g, ' 小于等于 ')
    .replace(/\\(?:geq?|ge)\b/g, ' 大于等于 ')
    .replace(/\\(?:neq?|ne)\b/g, ' 不等于 ')
    .replace(/\\approx\b/g, ' 约等于 ')
    .replace(/\\infty\b/g, ' 无穷大 ')
    .replace(/\\angle\b/g, ' 角 ')
    .replace(/\\triangle\b/g, ' 三角形 ')
    .replace(/\\alpha\b/g, ' 阿尔法 ')
    .replace(/\\beta\b/g, ' 贝塔 ')
    .replace(/\\gamma\b/g, ' 伽马 ')
    .replace(/\\delta\b/g, ' 德尔塔 ')
    .replace(/\\Delta\b/g, ' 德尔塔 ')
    .replace(/\\theta\b/g, ' 西塔 ')
    .replace(/\\lambda\b/g, ' 兰姆达 ')
    .replace(/\\mu\b/g, ' 缪 ')
    .replace(/\\pi\b/g, ' 派 ')
    .replace(/\\(sin|cos|tan|cot|log|ln|max|min)\b/g, ' $1 ')
    .replace(/\^\s*\{\s*([^{}]+?)\s*\}/g, (_m, exponent: string) => superscript(exponent))
    .replace(/\^\s*([0-9A-Za-z+\-])/g, (_m, exponent: string) => superscript(exponent))
    .replace(/_\s*\{\s*([^{}]+?)\s*\}/g, ' $1 ')
    .replace(/_\s*([0-9A-Za-z])/g, ' $1 ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/=/g, ' 等于 ')
    .replace(/\+/g, ' 加 ')
    .replace(/(?<=[\p{L}\p{N})\]])\s*[-−–—]\s*(?=[\p{L}\p{N}(])/gu, ' 减 ')
    .replace(/[−–—]/g, ' ')
    .replace(/×/g, ' 乘 ')
    .replace(/÷/g, ' 除以 ')
    .replace(/±/g, ' 正负 ')
    .replace(/≤/g, ' 小于等于 ')
    .replace(/≥/g, ' 大于等于 ')
    .replace(/≠/g, ' 不等于 ')
    .replace(/≈/g, ' 约等于 ')
    .replace(/</g, ' 小于 ')
    .replace(/>/g, ' 大于 ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return s
}

/**
 * Reduce one chunk of model Markdown to readable prose. Stateful streaming
 * concerns (fenced code across chunks) are handled by SpeechStream.
 */
export function cleanForSpeech(input: string): string {
  if (input === '') return ''
  let text = input.replace(/\r\n?/g, '\n')
  text = text.replace(/```[\s\S]*?```/g, '\n')
  const unclosed = text.indexOf('```')
  if (unclosed >= 0) text = text.slice(0, unclosed)
  text = text.replace(/<think[\s\S]*?<\/think>/gi, ' ')
  text = text.replace(/<[^>]+>/g, ' ')
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  text = text.split('\n').filter((line) => {
    const t = line.trim()
    if (t === '') return false
    if (/^\|.*\|$/.test(t)) return false
    if (/^[-*_]{3,}$/.test(t)) return false
    return true
  }).join('\n')
  text = text.replace(/\$\$[\s\S]+?\$\$/g, ' ')
  text = text.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (_m, inner: string) => ` ${speakFormula(inner)} `)
  text = text.split('\n').map((line) => line
    .replace(/^\s{0,3}>\s?/, '')
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s{0,3}[-*+]\s+/, '')
    .replace(/^\s{0,3}\d{1,3}[.)、]\s+/, ''),
  ).join('\n')
  text = text.replace(/`([^`\n]+)`/g, '$1')
  text = text.replace(/\*\*|__|~~/g, '')
  text = text.replace(/(?<![\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/g, '$1')
  text = text.replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, '$1')
  text = text.replace(/\$/g, ' ')
  return text.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim()
}

/** Whole-string convenience used by tests and non-streaming callers. */
export function toSpeechText(markdown: string): string {
  return cleanForSpeech(markdown)
}

