import { Link } from 'react-router'
import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { LockIcon } from '../../../components/ui/icons.tsx'
import { t, tCount } from '../../../i18n/index.ts'
import type { CourseContent, LessonContent } from '../../content/course.ts'
import { pickLocalized } from '../../content/localized.ts'
import type { ContentLanguage } from '../../content/types.ts'
import { partName, requiredParts, testOutPart, type LessonGroup } from '../coursePath.ts'
import { groupStatus, isStarted } from '../path.ts'
import type { CourseState } from '../progress.ts'

/** Where the centers of the nodes are, in percent of the width: the path winds, and starts over every four lessons. */
const CENTERS = [38, 18, 38, 62]
const centerOf = (index: number) => CENTERS[index % CENTERS.length]!

const CheckIcon = () => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-7">
    <path d="m5 12 5 5 9-10" />
  </svg>
)

/** From the center of a node (36px down its row) to the next one's, whatever the height of the row. */
function PathLine({ from, to }: { from: number; to: number }) {
  return (
    <svg aria-hidden="true" data-testid="path-line" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute top-[36px] left-0 h-full w-full">
      <path d={`M${from} 0C${from} 50 ${to} 50 ${to} 100`} vectorEffect="non-scaling-stroke" className="fill-none stroke-line" strokeWidth={14} />
    </svg>
  )
}

type LessonPathProps = {
  /** The course's address. */
  base: string
  course: CourseContent
  /** The lessons of the chapter. */
  groups: LessonGroup[]
  /** The number of its first lesson in the whole course. */
  firstNumber: number
  state: CourseState | undefined
  /** The part to study next, in any chapter. */
  next: LessonContent | undefined
  language: ContentLanguage
}

/** The lessons of a chapter as a winding path; the one being studied has its card with "Continue". */
export function LessonPath({ base, course, groups, firstNumber, state, next, language }: LessonPathProps) {
  return (
    <ol className="mx-auto max-w-sm">
      {groups.map((group, index) => {
        const title = pickLocalized(group.title, language)
        const isCurrent = group.parts.some((p) => p.id === next?.id)
        const status = groupStatus(course, state, group.id)
        const center = centerOf(index)
        const titleOnLeft = center > 50
        const nodeClass = `raised flex items-center justify-center rounded-full ${
          status === 'done'
            ? 'size-16 bg-success text-on-accent [--edge:var(--color-success-edge)]'
            : isCurrent
              ? 'size-[72px] bg-accent text-on-accent [--edge:var(--color-accent-edge)]'
              : status === 'locked'
                ? 'size-16 border-2 border-line bg-paper text-ink-muted'
                : 'size-16 border-2 border-accent bg-surface text-accent-strong [--edge:var(--color-accent)]'
        }`
        const hanzi = isCurrent ? [...group.parts[0]!.title.vi].find((ch) => /\p{Script=Han}/u.test(ch)) : undefined
        const required = requiredParts(group)
        const done = required.filter((p) => state?.lessons[p.id]).length
        return (
          <li key={group.id} className="relative pb-6 last:pb-0">
            {index < groups.length - 1 && <PathLine from={center} to={centerOf(index + 1)} />}
            <Link
              to={`${base}/lessons/${group.id}`}
              // The title takes the side with more room, 12px from the widest node
              style={titleOnLeft ? { paddingRight: `calc(${100 - center}% + 48px)` } : { paddingLeft: `calc(${center}% + 48px)` }}
              className={`relative z-10 flex min-h-[72px] items-center ${titleOnLeft ? 'justify-end text-right' : ''} ${status === 'locked' ? 'text-ink-muted' : ''}`}
            >
              <span style={{ left: `calc(${center}% - 36px)` }} className={`absolute top-0 flex size-[72px] items-center justify-center ${isCurrent ? 'anim-bob' : ''}`}>
                <span className={nodeClass}>
                  {status === 'done' ? <CheckIcon /> : status === 'locked' ? <LockIcon className="size-6" /> : <span className="text-2xl font-bold">{hanzi ?? firstNumber + index}</span>}
                </span>
              </span>
              <span className="min-w-0 font-medium wrap-anywhere">{title}</span>
              {status === 'done' && <span className="sr-only">{t('courses.done')}</span>}
              {status === 'locked' && <span className="sr-only">{t('courses.locked')}</span>}
            </Link>
            {isCurrent && next && (
              <div className="relative z-10 mt-3 rounded-2xl border border-line bg-surface p-4 shadow-md">
                <p className="mb-2 w-fit rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-strong">{t('courses.hereNow')}</p>
                <p className="font-semibold">{title}</p>
                <div className="my-2 flex gap-1" aria-hidden="true">
                  {required.map((p) => (
                    <span key={p.id} className={`h-1.5 flex-1 rounded-full ${state?.lessons[p.id] ? 'bg-success' : 'bg-line'}`} />
                  ))}
                </div>
                <p className="mb-3 text-sm text-ink-muted">
                  {`${partName(next, language)} · ${tCount(required.length, 'lessonOverview.progressOne', 'lessonOverview.progress', { done, total: required.length })}`}
                </p>
                <ButtonLink to={`${base}/lessons/${next.id}`} className="w-full">
                  {t(isStarted(state) ? 'courses.continue' : 'courses.begin')}
                </ButtonLink>
                {testOutPart(group) && (
                  <Link to={`${base}/lessons/${group.id}/test`} className="mt-1 flex min-h-11 items-center justify-center text-sm text-ink-muted hover:underline">
                    {t('courses.testOut')}
                  </Link>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
