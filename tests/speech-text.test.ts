import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanForSpeech, speakFormula } from '../src/host/speech-text.ts'

test('formula: powers, operators and fractions become short Chinese speech', () => {
  assert.equal(speakFormula('x^2+3x-4=0'), 'x 的平方 加 3x 减 4 等于 0')
  assert.equal(speakFormula('\\frac{1}{2}'), '1 除以 2')
  assert.equal(speakFormula('\\sqrt{9}=3'), '根号 9 等于 3')
  assert.equal(speakFormula('a \\pm b'), 'a 正负 b')
})

test('markdown: keeps prose, drops code blocks, tables, images and long display formulas', () => {
  const input = [
    '# 解题思路',
    '',
    '先看判别式 $x^2 + 3x - 4 = 0$。',
    '',
    '```python',
    'print("should not be spoken")',
    '```',
    '',
    '| 项 | 值 |',
    '| --- | --- |',
    '| a | 1 |',
    '',
    '![图](x.png)',
    '',
    '$$\\frac{-b+\\sqrt{\\Delta}}{2a}$$',
    '',
    '- **所以** [答案是](https://example.com)  `x = 1`。',
  ].join('\n')
  const spoken = cleanForSpeech(input)
  assert.match(spoken, /解题思路/)
  assert.match(spoken, /x 的平方 加 3x 减 4 等于 0/)
  assert.match(spoken, /所以 答案是 x = 1/)
  assert.doesNotMatch(spoken, /print|should not|项.*值|x\.png|frac|\\sqrt/)
  assert.doesNotMatch(spoken, /[*`#\[\]]/)
})

test('cleanForSpeech returns empty for non-spoken boilerplate', () => {
  assert.equal(cleanForSpeech('```\ncode only\n```'), '')
  assert.equal(cleanForSpeech('![only image](x.png)'), '')
})

