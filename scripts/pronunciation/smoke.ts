/**
 * Scores recorded sentences with the real scorer, against targets built by target.ts.
 * Not run in CI. Needs ok1/bad1/ok2/bad2/ok3/bad3 .wav (mono 16 kHz) in the folder:
 *   node scripts/pronunciation/smoke.ts <folder>
 * Regenerate them with `say -v Tingting -o <name>.wav --data-format=LEI16@16000 "<text>"`:
 *   ok1 我家有四口人  bad1 我家有丝口人  ok2 你好，我是学生  bad2 你号，我是学生  ok3 他是我的老师  bad3 他是我的捞湿
 * Expect: bad1 四4>1, bad2 好3>4, bad3 老3>4, each with tone_prob < 0.1; no syllable of ok1-3 below 0.1.
 */
import { readFileSync } from 'node:fs'
import { createScorer } from 'pronunciada'
import { referenceFromPinyin } from '../../src/features/speech/pronunciation/target.ts'

/** What the scorer returns per syllable (the package types leave it open). */
interface SyllableScore {
  text: string
  tone_expected: number
  tone_heard: number
  tone_prob?: number
}

const folder = process.argv[2]
if (!folder) throw new Error('usage: node scripts/pronunciation/smoke.ts <folder with the wav files>')

const sentences = {
  1: { reading: 'wǒ jiā yǒu sì kǒu rén', text: '我家有四口人' },
  2: { reading: "nǐ'hǎo ， wǒ shì xué'shēng", text: '你好，我是学生' },
  3: { reading: "tā shì wǒ de lǎo'shī", text: '他是我的老师' },
}

/** 16-bit samples after the data chunk (the file has a JUNK chunk, so not at byte 44). */
function samples(file: string): Float32Array {
  const bytes = readFileSync(file)
  const start = bytes.indexOf('data') + 8
  const out = new Float32Array((bytes.length - start) >> 1)
  for (let i = 0; i < out.length; i++) out[i] = bytes.readInt16LE(start + 2 * i) / 32768
  return out
}

const scorer = await createScorer({ lang: 'zh' })
for (const n of [1, 2, 3] as const) {
  const { reading, text } = sentences[n]
  const target = JSON.stringify(referenceFromPinyin(reading, text))
  for (const name of [`ok${n}`, `bad${n}`]) {
    const result = scorer.score(samples(`${folder}/${name}.wav`), target)
    const syllables = result.words.flatMap((w) => (w.syllables ?? []) as SyllableScore[])
    console.log(name, result.prob.toFixed(2), syllables.map((s) => `${s.text}${s.tone_expected}>${s.tone_heard}(${(s.tone_prob ?? NaN).toFixed(3)})`).join(' '))
  }
}
