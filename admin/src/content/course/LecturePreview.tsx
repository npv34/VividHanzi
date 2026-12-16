import { HanziText } from '../../../../src/components/ui/HanziText.tsx'
import type { LectureBlock } from '../../../../src/features/content/lecture.ts'
import type { LocalizedText } from '../../../../src/features/content/types.ts'
import { text } from '../../text.ts'

const t = text.course.lecturePreview

function Both({ value }: { value: LocalizedText }) {
  return (
    <>
      <p className="whitespace-pre-line">{value.vi}</p>
      {value.en && <p lang="en" className="whitespace-pre-line text-ink-muted">{value.en}</p>}
    </>
  )
}

/** Every block of a lecture in full, in both languages, to read before publishing. */
export function LecturePreview({ blocks }: { blocks: LectureBlock[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {blocks.map((block, i) => (
        <li key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <p className="text-sm text-ink-muted">{text.course.lesson.lectureEditor.block(i + 1, block.type)}</p>
          {block.type === 'say' ? (
            <>
              <Both value={block.text} />
              {block.examples.length > 0 && (
                <ul aria-label={t.examples} className="flex flex-col gap-2">
                  {block.examples.map((example, e) => (
                    <li key={e} className="rounded-lg bg-paper p-2">
                      <HanziText className="text-xl">{example.zh}</HanziText> <span className="text-accent-strong">{example.pinyin}</span>
                      {example.meaning && <Both value={example.meaning} />}
                      {example.note && (
                        <div>
                          <p className="text-sm text-ink-muted">{t.note}</p>
                          <Both value={example.note} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {block.repeat && <p className="text-sm text-ink-muted">{t.repeat}</p>}
              {block.strokes && <p className="text-sm text-ink-muted">{t.strokes}</p>}
            </>
          ) : (
            <>
              <Both value={block.question.prompt} />
              {block.listen && (
                <p>
                  <span className="text-sm text-ink-muted">{t.listen}</span> <HanziText className="text-xl">{block.listen}</HanziText>
                </p>
              )}
              <ul aria-label={t.options} className="flex list-disc flex-col gap-1 pl-5">
                {block.question.options.map((option, o) => (
                  <li key={o}>
                    <Both value={option} />
                    {o === block.question.answer && <span className="text-sm font-semibold text-accent-strong">{t.right}</span>}
                  </li>
                ))}
              </ul>
              {block.explain && (
                <div>
                  <p className="text-sm text-ink-muted">{t.explain}</p>
                  <Both value={block.explain} />
                </div>
              )}
            </>
          )}
        </li>
      ))}
    </ol>
  )
}
