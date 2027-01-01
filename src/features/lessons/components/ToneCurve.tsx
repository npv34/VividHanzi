import { t } from '../../../i18n/index.ts'
import type { CurvePoint } from '../../speech/pitch.ts'

/** How each tone goes when it is said well, in semitones around the usual pitch: 5 is the neutral tone, short and light. */
const SHAPES: Record<number, [at: number, semitones: number][]> = {
  1: [[0, 4.5], [0.5, 4.5], [1, 4.5]],
  2: [[0, -2], [0.35, -1.5], [1, 5]],
  3: [[0, -2], [0.45, -6.5], [0.65, -6.5], [1, -2.5]],
  4: [[0, 6], [0.3, 4.5], [1, -5.5]],
  5: [[0.25, 0.5], [0.75, -1.5]],
}

const WIDTH = 300
const HEIGHT = 120
const x = (at: number) => 40 + at * (WIDTH - 60)
/** Nine semitones up and down fill the picture; a voice beyond stays at its edge. */
const y = (semitones: number) => HEIGHT / 2 - (Math.max(-9, Math.min(9, semitones)) / 9) * (HEIGHT / 2 - 10)
const line = (points: [number, number][]) => points.map(([at, semitones], i) => `${i ? 'L' : 'M'}${x(at).toFixed(1)} ${y(semitones).toFixed(1)}`).join('')

/** The tone to say beside the one that was said. Only to see the difference: the checker decides what is right. */
export function ToneCurve({ expected, mine }: { expected: number; mine: readonly CurvePoint[] }) {
  const stroke = { fill: 'none', strokeWidth: 6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <figure className="flex flex-col gap-2">
      <svg aria-hidden="true" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full rounded-xl bg-paper">
        {[-6, 0, 6].map((level) => (
          <path key={level} d={`M40 ${y(level)}H${WIDTH - 20}`} className="stroke-line" />
        ))}
        <text x="8" y={y(6) + 4} className="fill-ink-muted text-[11px]">{t('lesson.speak.high')}</text>
        <text x="8" y={y(-6) + 4} className="fill-ink-muted text-[11px]">{t('lesson.speak.low')}</text>
        <path d={line(SHAPES[expected || 5] ?? [])} {...stroke} className="stroke-success" />
        {mine.length > 0 && <path data-testid="my-curve" d={line(mine.map(({ at, semitones }) => [at, semitones]))} {...stroke} strokeDasharray="1 10" className="stroke-danger" />}
      </svg>
      <figcaption className="flex flex-wrap justify-center gap-x-5 text-sm">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-1.5 w-5 rounded-full bg-success" />
          {t('lesson.speak.curveModel')}
        </span>
        {mine.length > 0 ? (
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="flex gap-1">
              {[0, 1, 2].map((dot) => (
                <span key={dot} className="size-1.5 rounded-full bg-danger" />
              ))}
            </span>
            {t('lesson.speak.curveMine')}
          </span>
        ) : (
          <span className="text-ink-muted">{t('lesson.speak.curveNone')}</span>
        )}
      </figcaption>
    </figure>
  )
}
