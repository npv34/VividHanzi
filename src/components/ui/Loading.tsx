import { useEffect, useState, type ReactNode } from 'react'
import { t } from '../../i18n/index.ts'
import { Card } from './Card.tsx'
import { Mascot } from './Mascot.tsx'

const SLOW_MS = 6000

/** A grey bar or block where text or a picture will be. */
const Bone = ({ className }: { className: string }) => <span className={`block rounded-lg bg-line ${className}`} />

const Row = () => (
  <div className="flex min-h-14 items-center gap-3 px-1 py-2">
    <Bone className="size-8 shrink-0 rounded-full!" />
    <span className="flex flex-1 flex-col gap-2">
      <Bone className="h-4 w-2/5" />
      <Bone className="h-3 w-3/5" />
    </span>
    <Bone className="h-3 w-10" />
  </div>
)

const Lines = ({ widths }: { widths: string[] }) => widths.map((width, i) => <Bone key={i} className={`h-4 ${width}`} />)

const BigCard = () => (
  <Card className="flex flex-col gap-4">
    <Bone className="h-3 w-24" />
    <Bone className="h-6 w-3/5" />
    <Bone className="h-4 w-2/5" />
    <Bone className="h-2 w-full rounded-full!" />
    <Bone className="h-11 w-full rounded-xl!" />
  </Card>
)

const SmallCard = () => (
  <Card className="flex flex-col gap-3">
    <Bone className="h-5 w-1/2" />
    <Bone className="h-3 w-4/5" />
    <Bone className="h-2 w-full rounded-full!" />
  </Card>
)

/** The outline of what is on its way, so nothing jumps when it comes. */
const SHAPES = {
  courses: (
    <>
      <BigCard />
      <Bone className="mt-2 h-5 w-32" />
      <SmallCard />
      <SmallCard />
    </>
  ),
  course: (
    <>
      <Card className="flex flex-col gap-4">
        <Bone className="h-7 w-3/5" />
        <Bone className="h-4 w-2/5" />
        <Bone className="h-2 w-full rounded-full!" />
      </Card>
      <Card>
        <Bone className="mb-3 h-5 w-2/5" />
        {[0, 1, 2, 3].map((i) => <Row key={i} />)}
      </Card>
    </>
  ),
  lesson: (
    <>
      <Bone className="h-4 w-32" />
      <Bone className="h-7 w-4/5" />
      <Bone className="h-2 w-full rounded-full!" />
      <Bone className="h-11 w-48 rounded-xl!" />
      <Card>{[0, 1, 2, 3, 4].map((i) => <Row key={i} />)}</Card>
    </>
  ),
  step: (
    <Card className="flex flex-col items-center gap-5">
      <Bone className="size-28 rounded-2xl!" />
      <Bone className="h-5 w-24" />
      <Bone className="h-4 w-40" />
      <span className="flex w-full flex-col gap-3">
        <Bone className="h-12 w-full rounded-xl!" />
        <Bone className="h-12 w-full rounded-xl!" />
      </span>
    </Card>
  ),
  reading: (
    <>
      <Bone className="h-7 w-1/2" />
      <Card className="flex flex-col gap-4">
        <Lines widths={['w-full', 'w-11/12', 'w-4/5', 'w-full', 'w-3/5']} />
      </Card>
    </>
  ),
  list: (
    <>
      <SmallCard />
      <SmallCard />
      <SmallCard />
    </>
  ),
  /** Inside Home's "Today" card. */
  today: (
    <>
      <Bone className="h-4 w-40" />
      <span className="flex gap-3">
        <Bone className="h-11 w-36 rounded-xl!" />
        <Bone className="h-11 w-36 rounded-xl!" />
      </span>
    </>
  ),
  /** This week's note on Home: the text, its buttons and the line under them. */
  note: (
    <>
      <Lines widths={['w-full', 'w-11/12', 'w-full', 'w-3/5']} />
      <span className="flex gap-2">
        <Bone className="h-11 w-28 rounded-xl!" />
        <Bone className="h-11 w-28 rounded-xl!" />
      </span>
      <Bone className="h-3 w-4/5" />
    </>
  ),
  /** One line inside a card that is already there. */
  line: <Bone className="h-5 w-3/5" />,
} as const

export type LoadingShape = keyof typeof SHAPES

/**
 * Shown while data loads. It fades in after a moment (index.css), so what comes from the cache shows no flash.
 * `label` is for screen readers; after a while a line says that the network is slow.
 */
export function Loading({ label, shape }: { label: ReactNode; shape: LoadingShape }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="loading-in flex w-full flex-col gap-4">
      {slow && <Mascot pose="wait" className="mx-auto w-20" />}
      <p role="status" className={slow ? 'text-center text-sm text-ink-muted' : 'sr-only'}>
        {slow ? t('loading.slow') : label}
      </p>
      <div aria-hidden="true" data-shape={shape} className="flex flex-col gap-4 motion-safe:animate-pulse">
        {SHAPES[shape]}
      </div>
    </div>
  )
}
