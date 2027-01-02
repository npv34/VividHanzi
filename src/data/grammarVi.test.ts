import { expect, it } from 'vitest'
import { fromBundledPoint } from '../features/grammar/grammar.ts'
import { grammarPoints } from './grammar.ts'
import { grammarVi } from './grammarVi.ts'

it('every bundled grammar note is in Vietnamese, each example included', () => {
  expect(Object.keys(grammarVi).sort()).toEqual(grammarPoints.map((point) => point.id).sort())
  for (const point of grammarPoints) {
    expect(grammarVi[point.id]!.examples, point.id).toHaveLength(point.examples.length)
    const note = fromBundledPoint(point, 'vi')
    expect(note.title).toBe(grammarVi[point.id]!.title)
    expect(note.examples.map((example) => example.zh)).toEqual(point.examples.map((example) => example.zh))
  }
})
