import type { ReactNode } from 'react'

export type MascotPose = 'idle' | 'talk' | 'happy' | 'cheer' | 'party' | 'wait'

const INK = '#2b2140'
const RED = '#d93a20'
const CREAM = '#fff1dc'
const line = { stroke: INK, strokeWidth: 5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** Where each hand goes from its shoulder: left, right. */
const HANDS: Record<MascotPose, readonly [readonly [number, number], readonly [number, number]]> = {
  idle: [[-14, 26], [14, 26]],
  talk: [[-14, 26], [24, -18]],
  happy: [[-24, -16], [24, -16]],
  cheer: [[-12, 24], [22, -26]],
  party: [[-20, -42], [20, -42]],
  wait: [[-8, 26], [8, 26]],
}
const MOVES: Record<MascotPose, string> = { idle: 'mascot-breathe', talk: 'mascot-breathe', happy: 'mascot-hop', cheer: 'mascot-tilt', party: 'mascot-hop', wait: 'mascot-tilt' }

function Arm({ x, side, to: [dx, dy] }: { x: number; side: -1 | 1; to: readonly [number, number] }) {
  const d = `M${x} 146q${side * 14} ${dy / 3} ${dx} ${dy}`
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke={INK} strokeWidth={15} />
      <path d={d} stroke={RED} strokeWidth={8} />
    </g>
  )
}

const Eye = ({ x, pose }: { x: number; pose: MascotPose }) =>
  pose === 'happy' || pose === 'party' ? (
    <path d={`M${x - 9} 137q9 -13 18 0`} fill="none" {...line} />
  ) : pose === 'wait' ? (
    <path d={`M${x - 8} 134h16`} fill="none" {...line} />
  ) : (
    <g className="mascot-blink">
      <ellipse cx={x} cy={134} rx={7} ry={9} fill={INK} />
      <circle cx={x + 2.5} cy={130.5} r={2.6} fill="#fff" />
    </g>
  )

const MOUTHS: Record<MascotPose, ReactNode> = (() => {
  const laugh = (
    <>
      <path d="M85 148h30q-2 19 -15 19t-15 -19z" fill={INK} />
      <path d="M92 162q8 -8 16 0q-8 9 -16 0z" fill="#ff8b8b" />
    </>
  )
  return {
    idle: <path d="M88 149q12 12 24 0" fill="none" {...line} />,
    talk: <ellipse className="mascot-talk" cx={100} cy={154} rx={9} ry={9} fill={INK} />,
    happy: laugh,
    party: laugh,
    cheer: (
      <>
        <path d="M91 152q9 8 18 0" fill="none" {...line} />
        <path d="M69 119l14 -6M131 119l-14 -6" fill="none" {...line} />
      </>
    ),
    wait: <circle cx={100} cy={153} r={4.5} fill={INK} />,
  }
})()

/**
 * The app's character: a child with a brush for hair. Decoration only: what it reacts to is said in words beside it.
 * To change how it looks, change this file; the movements are in index.css and stop under reduced motion.
 */
export function Mascot({ pose = 'idle', className = '' }: { pose?: MascotPose; className?: string }) {
  const [left, right] = HANDS[pose]
  return (
    <svg viewBox="20 -14 160 228" aria-hidden="true" data-mascot={pose} className={`shrink-0 overflow-visible ${className}`}>
      <g className={MOVES[pose]}>
        <ellipse cx={78} cy={202} rx={18} ry={9} fill="#a82713" {...line} />
        <ellipse cx={122} cy={202} rx={18} ry={9} fill="#a82713" {...line} />
        <Arm x={50} side={-1} to={left} />
        <Arm x={150} side={1} to={right} />
        <path d="M70 86C52 52 92 48 106 8C112 36 152 52 130 86Z" fill={CREAM} {...line} />
        <path d="M87 41C97 32 103 20 106 8C109 22 117 31 126 41C114 49 98 33 87 41Z" fill="#6a55a8" />
        <rect x={48} y={84} width={104} height={116} rx={46} fill={RED} {...line} />
        <rect x={62} y={78} width={76} height={17} rx={8} fill="#ffb41f" {...line} />
        <ellipse cx={100} cy={143} rx={45} ry={34} fill={CREAM} />
        <Eye x={77} pose={pose} />
        <Eye x={123} pose={pose} />
        {MOUTHS[pose]}
        <g fill="#ff9d8a" opacity={0.75}>
          <ellipse cx={63} cy={148} rx={7} ry={4.5} />
          <ellipse cx={137} cy={148} rx={7} ry={4.5} />
        </g>
      </g>
    </svg>
  )
}

/** The character with a speech bubble: what the question gives to hear or read. */
export function MascotSays({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full items-center justify-center gap-4">
      <Mascot pose="talk" className="w-[clamp(3.25rem,19vw,5.5rem)]" />
      <div className="relative min-w-0 rounded-2xl border-2 border-line bg-surface p-2 before:absolute before:top-1/2 before:-left-[9px] before:size-4 before:-translate-y-1/2 before:rotate-45 before:border-b-2 before:border-l-2 before:border-line before:bg-surface sm:p-3">
        <div className="relative">{children}</div>
      </div>
    </div>
  )
}
