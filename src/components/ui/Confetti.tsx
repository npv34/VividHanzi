import { seededRandom } from '../../lib/random.ts'

const COLORS = ['bg-accent', 'bg-gold', 'bg-success', 'bg-tone-4']
// A fixed seed: scattered, and the same on every render
const random = seededRandom(8)
const PIECES = Array.from({ length: 32 }, (_, index) => ({
  color: COLORS[index % COLORS.length]!,
  // One in each strip of the width, so no side stays empty
  left: `${((index + random()) / 32) * 100}%`,
  animationDelay: `${Math.round(random() * 600)}ms`,
}))

/** Paper falling once over the whole screen; nothing with "reduce motion". It never takes a tap. */
export function Confetti() {
  return (
    <div data-testid="confetti" aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 hidden overflow-hidden motion-safe:block">
      {PIECES.map(({ color, ...style }, index) => (
        <span key={index} style={style} className={`anim-fall absolute -top-4 h-3.5 w-2 rounded-xs ${color}`} />
      ))}
    </div>
  )
}
