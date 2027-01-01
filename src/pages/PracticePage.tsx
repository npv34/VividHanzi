import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTrack } from '../features/analytics/useTrack.ts'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '../components/ui/Button.tsx'
import { ButtonLink } from '../components/ui/ButtonLink.tsx'
import { Loading } from '../components/ui/Loading.tsx'
import { Card } from '../components/ui/Card.tsx'
import { PageHeader } from '../components/ui/PageHeader.tsx'
import { CustomNotesView } from '../features/customSets/components/CustomNotesView.tsx'
import { useCustomSet } from '../features/customSets/customSetsContext.ts'
import { LoadEntries } from '../features/dictionary/components/LoadEntries.tsx'
import { useDictionary, useLoadItems } from '../features/dictionary/dictionaryContext.ts'
import { getStudyItem, getStudyItemId, type StudyItem, type StudyItemId } from '../features/dictionary/studyItem.ts'
import { useMyStudies } from '../features/myStudies/myStudiesContext.ts'
import { LearnSession } from '../features/practice/components/LearnSession.tsx'
import { PracticeSession } from '../features/practice/components/PracticeSession.tsx'
import { SessionStart } from '../features/practice/components/SessionStart.tsx'
import { EXERCISE_DEFINITIONS, getDefinitions, type ExerciseDefinition } from '../features/practice/exerciseDefinitions.ts'
import { exerciseLabel } from '../features/practice/exerciseLabels.ts'
import { MeaningResolverContext } from '../features/meanings/meaningContext.ts'
import type { MeaningResolver } from '../features/meanings/resolveMeaning.ts'
import { findGroup } from '../features/courses/path.ts'
import { usePublishedCourses } from '../features/courses/usePublishedCourses.ts'
import { pickLocalized } from '../features/content/localized.ts'
import { useMeaningResolverFactory } from '../features/meanings/useMeaningResolver.ts'
import { useGrammarNotes } from '../features/grammar/useGrammarNotes.ts'
import { askedAbout, isListeningQuestion, listeningQuestions, rebuildQuestion, wordOfQuestion } from '../features/lessons/questions.ts'
import { WaitForVoices } from '../features/lessons/LessonPlayer.tsx'
import { ReviewSession, type ReviewStep } from '../features/lessons/ReviewSession.tsx'
import type { LessonStep } from '../features/lessons/steps.ts'
import { useCourseProgress } from '../features/courses/courseProgressContext.ts'
import { RecallSession } from '../features/lessons/RecallSession.tsx'
import { SpeakingSession } from '../features/lessons/SpeakingSession.tsx'
import { hasMeaning, speakable, studiedSentences } from '../features/lessons/studiedSentences.ts'
import { canRecord } from '../features/speech/recorder.ts'
import { createSessionExercises, DEFAULT_SESSION_SIZE } from '../features/practice/session.ts'
import { reviewCandidates, selectQuickReview } from '../features/practice/quickReview.ts'
import type { Exercise, ExerciseType } from '../features/practice/types.ts'
import { getWritingMistakeIds, isWritable, lessonWritingIds, selectWritingItems, WRITING_MIN_LEVEL } from '../features/practice/writing.ts'
import { useProgress } from '../features/progress/progressContext.ts'
import { getMistakesToReview } from '../features/progress/mistakes.ts'
import { getDifficultItems } from '../features/progress/stats.ts'
import type { ProgressData } from '../features/progress/types.ts'
import { isWritingOnly, type Settings } from '../features/settings/settings.ts'
import { useSettings } from '../features/settings/settingsContext.ts'
import { useStudySets } from '../features/studySets/useStudySets.ts'
import { SessionTypeLabel } from '../features/studySets/components/SessionTypeLabel.tsx'
import { getLearnableItems, getReviewItems } from '../features/studySets/sessionItems.ts'
import { getSetPath, getSetSessionPath } from '../features/studySets/setPaths.ts'
import { getStudySet } from '../features/studySets/studySets.ts'
import type { StudySet } from '../features/studySets/types.ts'
import { usePublishedContent } from '../features/content/contentContext.ts'
import { canSpeak } from '../features/speech/speech.ts'
import { shuffle } from '../lib/random.ts'
import { t, type MessageKey } from '../i18n/index.ts'
import { NotFoundPage } from './NotFoundPage.tsx'
import { useLanguagePack } from '../languages/LanguagePackContext.ts'
import { exerciseTypesFor, progressInLanguage } from '../languages/practice.ts'
import { useLanguageWords, useStudyProgress } from '../languages/useStudyProgress.ts'

let nextSessionId = 0

/** The longest a session waits for published content on a slow connection. */
export const CONTENT_WAIT_MS = 3000

/** True once `available`, and in any case after CONTENT_WAIT_MS. Latches: a later change must not unmount a running session. */
function useReleased(available: boolean): boolean {
  const [released, setReleased] = useState(available)
  if (available && !released) setReleased(true)
  useEffect(() => {
    if (released) return
    const timer = window.setTimeout(() => setReleased(true), CONTENT_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [released])
  return released
}

/**
 * Sessions that build on mount wait for published content, so they don't fix
 * dictionary meanings for good. They start as soon as the sync is done or the
 * cached content has been read and has something in it, and in any case after
 * CONTENT_WAIT_MS, so a slow connection never blocks them.
 */
function WaitForContent({ children }: { children: ReactNode }) {
  const { status, cacheRead, items, partial } = usePublishedContent()
  const released = useReleased(status === 'ready' || (cacheRead && items.length > 0 && !partial))
  if (!released) {
    return <Loading label={t('dictionary.loadingEntries')} shape="step" />
  }
  return children
}

/** The session's ✕: back to the page before, or to Study when the session is the app's first entry (idx is React Router's in-app index, unlike history.length). */
function useExitSession() {
  const navigate = useNavigate()
  return () => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate('/study'))
}

/**
 * A session with the Settings exercise types. With writing alone, the items
 * of the pool that can be written (none if nothing is known well enough to
 * read yet). `poolSize` tells an empty pool apart from nothing to write.
 */
/** The exercise types and wrong answers of the language being studied (see useSessionLanguage). */
type SessionLanguage = { types: ExerciseType[]; distractors: readonly StudyItem[] }

/** Practice of the language being studied: its words, the progress of its words, its exercise types. */
function useSessionLanguage() {
  const pack = useLanguagePack()
  const { settings } = useSettings()
  const { words, distractors } = useLanguageWords()
  return { code: pack.code, words, types: exerciseTypesFor(pack, settings.exerciseTypes), distractors }
}

function createPracticeSession(pool: readonly StudyItem[], progress: ProgressData, settings: Settings, meanings: MeaningResolver, lang: SessionLanguage, size: number = settings.sessionSize) {
  nextSessionId += 1
  const exercises: Exercise[] = isWritingOnly(lang.types)
    ? selectWritingItems(pool, progress, new Date(), size).map((item) => ({ type: 'writing', item }))
    : // Wrong answers come from the whole dictionary, even if the set is small
      createSessionExercises(pool, {
        progress,
        size,
        distractorPool: lang.distractors,
        definitions: getDefinitions(lang.types),
        writing: lang.types.includes('writing'),
        meanings,
      })
  return { id: nextSessionId, exercises, poolSize: pool.length, meanings }
}

/**
 * Study sessions. With a set, the URL sets the session context:
 * /study/practice?set=hsk-1&mode=learn (new vocabulary) or &mode=study
 * (review of what was learned; &scope=all includes what is not due yet).
 * With ?focus=difficult, a session with the difficult items (see isDifficult);
 * with ?focus=mistakes, the lesson questions of the book of mistakes;
 * with ?focus=listening, questions to hear about what was studied; with ?focus=speaking, its sentences to say, and with ?focus=recall, to say from their meaning;
 * with ?focus=writing, a writing-only session (see selectWritingItems); with
 * ?type=pinyin-choice (or any other type), a session of that type only.
 * Without a set, the mixed session over all vocabulary. The `key` makes
 * changing set or type create a new session. The mixed session and
 * a set's Study ask for the exercise types first (SessionStart).
 */
export function PracticePage() {
  const [searchParams] = useSearchParams()
  const studySets = useStudySets()
  const { status: contentStatus } = usePublishedContent()
  const setId = searchParams.get('set')
  // Anonymous count of the sessions opened, by kind (see analytics/events.ts)
  const kind = searchParams.get('focus') ?? searchParams.get('type') ?? (setId === null ? null : 'set')
  const track = useTrack()
  useEffect(() => {
    if (kind) track({ event: 'practice_open', detail: kind.slice(0, 40) })
    // track changes with the language and the setting: not a new session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind])
  if (searchParams.get('focus') === 'difficult') return <DifficultPractice />
  if (searchParams.get('focus') === 'review') return <QuickReviewPractice from="review" />
  if (searchParams.get('focus') === 'daily') return <QuickReviewPractice from="daily" />
  if (searchParams.get('focus') === 'mistakes') return <QuickReviewPractice from="mistakes" />
  if (searchParams.get('focus') === 'listening') return <QuickReviewPractice from="listening" />
  if (searchParams.get('focus') === 'speaking') return <SpeakingPractice />
  if (searchParams.get('focus') === 'recall') return <SpeakingPractice recall />
  const type = searchParams.get('type')
  if (searchParams.get('focus') === 'writing-mistakes') return <WritingPractice source={{ kind: 'mistakes' }} />
  const course = searchParams.get('course')
  const lesson = searchParams.get('lesson')
  if (searchParams.get('focus') === 'writing' && course !== null && lesson !== null) return <LessonWriting slug={course} lessonId={lesson} />
  if (searchParams.get('focus') === 'writing' || type === 'writing') return <WritingPractice source={{ kind: 'known' }} />
  if (type !== null) {
    const definition = EXERCISE_DEFINITIONS.find((candidate) => candidate.type === type)
    return definition ? <TypePractice key={type} definition={definition} /> : <NotFoundPage />
  }
  if (setId === null) return <Practice />

  const set = getStudySet(studySets, setId)
  const mode = searchParams.get('mode') ?? 'study'
  if (!set && contentStatus !== 'ready') {
    // The set may be published content that has not arrived yet
    return <Loading label={t('dictionary.loadingEntries')} shape="step" />
  }
  if (!set || (mode !== 'learn' && mode !== 'study')) return <NotFoundPage />
  const reviewAll = searchParams.get('scope') === 'all'
  return (
    <>
      <PageHeader title={set.name} />
      <div className="mb-4 sm:mb-6">
        <SessionTypeLabel type={mode} />
      </div>
      {/* A custom set can have non-HSK words: the session starts once they are loaded */}
      <LoadEntries itemIds={set.itemIds}>
        {mode === 'learn' ? (
          <WaitForContent>
            <LearnPractice key={`${set.id}:learn`} set={set} />
          </WaitForContent>
        ) : (
          <StudyPractice key={`${set.id}:study:${reviewAll}`} set={set} reviewAll={reviewAll} />
        )}
      </LoadEntries>
    </>
  )
}

/** Mixed session over all vocabulary (due reviews and new items). */
function Practice() {
  const exitSession = useExitSession()
  const dictionary = useDictionary()
  const { progress, recordResult } = useProgress()
  const { settings } = useSettings()
  // Each session fixes the meaning language when it is created (see useMeaningResolverFactory)
  const newMeanings = useMeaningResolverFactory(null)
  const lang = useSessionLanguage()
  const createSession = () => createPracticeSession(lang.words, progressInLanguage(progress, lang.code), settings, newMeanings(), lang)
  // useState with a function: the session is created once on entering, not on every render.
  // It uses the progress at that moment; answers do not change the ongoing session.
  const [session, setSession] = useState(createSession)
  const [started, setStarted] = useState(false)
  const [chooseOpen, setChooseOpen] = useState(false)

  return (
    <>
      <PageHeader title={t('practice.title')} description={t('practice.description')} />
      {started && session.exercises.length === 0 ? (
        <NothingToWrite onChooseTypes={() => {
          setChooseOpen(true)
          setStarted(false)
        }} />
      ) : started ? (
        // key: a new session mounts a new PracticeSession, with its state from scratch
        <MeaningResolverContext value={session.meanings}>
          <PracticeSession
            key={session.id}
            exercises={session.exercises}
            dictionary={dictionary}
            onResult={recordResult}
            onRestart={() => setSession(createSession())}
            onExit={exitSession}
          />
        </MeaningResolverContext>
      ) : (
        // The session is rebuilt with the exercise types just chosen
        <SessionStart
          chooseOpen={chooseOpen}
          onStart={() => {
            setSession(createSession())
            setStarted(true)
          }}
        />
      )}
    </>
  )
}

/**
 * A session of one exercise type only, whatever the Settings say, over
 * everything the user is studying: any item with progress (learned in a set,
 * or known from their HSK level), never new vocabulary. Items that can't be
 * asked that way (了 in a tone question, since it has two readings) are left
 * out; otherwise the usual priorities apply (see selectSessionItems).
 */
function TypePractice({ definition }: { definition: ExerciseDefinition }) {
  const progress = useStudyProgress()
  const [itemIds] = useState(() =>
    Object.values(progress.items)
      .filter((item) => item !== undefined)
      .map((item) => item.itemId),
  )
  const name = t(exerciseLabel(definition.type, useLanguagePack().code))

  return (
    <>
      <PageHeader title={t('practice.typeTitle', { type: name })} description={t('practice.typeDescription')} />
      {/* A custom set item can be non-HSK: its entry is loaded first */}
      <WaitForContent>
        <LoadEntries itemIds={itemIds}>
          <TypeSession itemIds={itemIds} definition={definition} />
        </LoadEntries>
      </WaitForContent>
    </>
  )
}

function TypeSession({ itemIds, definition }: { itemIds: readonly StudyItemId[]; definition: ExerciseDefinition }) {
  const lang = useSessionLanguage()
  const exitSession = useExitSession()
  const dictionary = useDictionary()
  const { progress, recordResult } = useProgress()
  const { sessionSize } = useSettings().settings
  const newMeanings = useMeaningResolverFactory(null)
  const createSession = (current: ProgressData) => {
    nextSessionId += 1
    const meanings = newMeanings()
    const pool = itemIds
      .flatMap((itemId) => getStudyItem(dictionary, itemId) ?? [])
      .filter((item) => definition.canBuild(item, lang.distractors))
    const exercises = createSessionExercises(pool, {
      progress: current,
      size: sessionSize,
      distractorPool: lang.distractors,
      definitions: [definition],
      meanings,
    })
    return { id: nextSessionId, exercises, meanings }
  }
  const [session, setSession] = useState(() => createSession(progress))

  if (session.exercises.length === 0) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-start gap-4">
        <p className="text-lg">{t('practice.typeEmpty')}</p>
        <ButtonLink to="/study" variant="secondary">
          {t('nav.study')}
        </ButtonLink>
      </Card>
    )
  }

  return (
    <MeaningResolverContext value={session.meanings}>
      <PracticeSession
        key={session.id}
        exercises={session.exercises}
        dictionary={dictionary}
        onResult={recordResult}
        onRestart={() => setSession(createSession(progress))}
        onExit={exitSession}
      />
    </MeaningResolverContext>
  )
}

/**
 * Session with the difficult items only. The list is taken on entering: an
 * item that stops being difficult during the session stays until it ends.
 */
function DifficultPractice() {
  const progress = useStudyProgress()
  const [itemIds] = useState(() => getDifficultItems(progress).map((item) => item.itemId))

  return (
    <>
      <PageHeader title={t('practice.difficultTitle')} description={t('practice.difficultDescription')} />
      {/* A custom set item can be non-HSK: its entry is loaded first */}
      <LoadEntries itemIds={itemIds}>
        <FocusSession
          itemIds={itemIds}
          empty={
            <>
              <p className="text-lg">{t('practice.difficultEmpty')}</p>
              <ButtonLink to="/profile/stats" variant="secondary">
                {t('profile.statsTab')}
              </ButtonLink>
            </>
          }
        />
      </LoadEntries>
    </>
  )
}

type ReviewSource = 'review' | 'mistakes' | 'listening' | 'daily'
const REVIEW_TEXTS = {
  review: { title: 'practice.reviewTitle', description: 'practice.reviewDescription', empty: 'practice.reviewEmpty' },
  daily: { title: 'daily.title', description: 'daily.description', empty: 'practice.reviewEmpty' },
  mistakes: { title: 'mistakes.title', description: 'mistakes.description', empty: 'mistakes.doneToday' },
  listening: { title: 'listening.title', description: 'listening.description', empty: 'listening.empty' },
} as const satisfies Record<ReviewSource, Record<string, MessageKey>>
/** Sentences in a listening session; the rest are words. */
const LISTENING_SENTENCES = 5
/** Questions by ear in the daily session: the skill learners find hardest. */
const DAILY_EAR_QUESTIONS = 2
/** Sentences in a speaking session. */
const SPEAKING_SENTENCES = 8

/** Home's daily quick review: lesson questions from the book of mistakes and learned words (see selectQuickReview); from the book's page, its questions only; or questions to hear about what was studied. */
function QuickReviewPractice({ from }: { from: ReviewSource }) {
  const progress = useStudyProgress()
  const exitSession = useExitSession()
  // Follows the answers: "again" finds the entries of the next words loaded
  const itemIds = useMemo(() => reviewCandidates(progress, new Date(), wordOfQuestion), [progress])
  // Phones list their voices late: without one, questions to listen to are left out
  const [listens] = useState(() => from === 'listening' || from === 'daily' || getMistakesToReview(progress.mistakes, new Date()).some(isListeningQuestion))
  // Entries that are slow or can't be loaded don't stop the review: it goes on without those words
  const loaded = useReleased(useLoadItems(itemIds) !== 'loading')
  const loading = t('dictionary.loadingEntries')
  const review = loaded ? <QuickReview from={from} /> : <Loading label={loading} shape="step" />

  return (
    <>
      <PageHeader title={t(REVIEW_TEXTS[from].title)} description={t(REVIEW_TEXTS[from].description)} />
      <WaitForContent>{listens ? <WaitForVoices loading={loading} onExit={exitSession}>{review}</WaitForVoices> : review}</WaitForContent>
    </>
  )
}

function QuickReview({ from }: { from: ReviewSource }) {
  const exitSession = useExitSession()
  const dictionary = useDictionary()
  const { courses } = usePublishedCourses()
  const { progress } = useProgress()
  const { progress: courseProgress } = useCourseProgress()
  const { settings } = useSettings()
  const newMeanings = useMeaningResolverFactory(null)
  const grammarNotes = useGrammarNotes()
  const lang = useSessionLanguage()
  const createSession = (all: ProgressData) => {
    // Review picks from the language being studied; the answers go into the whole progress
    const current = progressInLanguage(all, lang.code)
    const items = (id: StudyItemId) => getStudyItem(dictionary, id)
    const learned = (Object.keys(current.items) as StudyItemId[]).flatMap((id) => items(id) ?? [])
    const grammar = (slug: string) => grammarNotes.find((note) => note.id === slug)
    const deps = { courses, items, grammar, pool: lang.distractors, learned, canSpeak: canSpeak(lang.code), random: Math.random }
    const rebuilt = new Map<string, LessonStep>()
    const canAsk = (key: string) => {
      const step = rebuildQuestion(key, deps)
      if (step) rebuilt.set(key, step)
      return step !== null
    }
    const toReview = getMistakesToReview(current.mistakes, new Date())
    const pickListening = () => {
      const heard = listeningQuestions(studiedSentences(courses, courseProgress), learned.map(getStudyItemId))
      // Missed ones first; the rest change from one session to the next
      const missed = new Set(toReview.filter(isListeningQuestion))
      const inTurn = (keys: string[]) => shuffle(keys).toSorted((a, b) => Number(missed.has(b)) - Number(missed.has(a)))
      // A sentence or word is asked once, in one of its kinds (put in order or typed; its hanzi or its tones)
      const asked = new Set<string>()
      const newAndAskable = (key: string) => !asked.has(askedAbout(key) ?? key) && canAsk(key) && Boolean(asked.add(askedAbout(key) ?? key))
      const sentences = firstThat(newAndAskable, inTurn(heard.sentences), LISTENING_SENTENCES)
      return [...sentences, ...firstThat(newAndAskable, inTurn(heard.words), DEFAULT_SESSION_SIZE - sentences.length)]
    }
    // The daily session: as many as the daily goal, a couple of them by ear (see pickByEar)
    const ear = from === 'daily' && deps.canSpeak ? DAILY_EAR_QUESTIONS : 0
    const { questions, words } = from === 'review' || from === 'daily'
      ? selectQuickReview(current, new Date(), { questionWord: wordOfQuestion, hasEntry: (id) => items(id) !== undefined, canAsk, size: (from === 'daily' ? settings.dailyGoal : DEFAULT_SESSION_SIZE) - ear })
      : { questions: from === 'mistakes' ? firstThat(canAsk, toReview, DEFAULT_SESSION_SIZE) : pickListening(), words: [] }
    // By ear, about learned words not already in the session: their hanzi or their tones
    const pickByEar = () => {
      const taken = new Set<string>([...words, ...questions.flatMap((key) => wordOfQuestion(key) ?? [])])
      const heard = shuffle(listeningQuestions([], learned.map(getStudyItemId)).words)
      return firstThat((key) => !taken.has(askedAbout(key) ?? key) && canAsk(key) && Boolean(taken.add(askedAbout(key) ?? key)), heard, ear)
    }
    const byEar = ear > 0 ? pickByEar() : []
    const { exercises, ...session } = createPracticeSession(words.flatMap((id) => items(id) ?? []), current, settings, newMeanings(), lang, words.length)
    const steps = shuffle<ReviewStep>([
      ...exercises.map((exercise) => ({ step: { kind: 'practice' as const, exercise, section: 'check' as const } })),
      ...questions.map((question) => ({ step: rebuilt.get(question)!, question })),
      ...byEar.map((question) => ({ step: rebuilt.get(question)!, question, byEar: true as const })),
    ])
    return { ...session, steps }
  }
  const [session, setSession] = useState(() => createSession(progress))
  // Opened to review: straight to the first question. The types are in Settings
  const [started, setStarted] = useState(true)
  const [chooseOpen, setChooseOpen] = useState(false)

  if (session.poolSize === 0 && session.steps.length === 0) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-start gap-4">
        <p className="text-lg">{t(REVIEW_TEXTS[from].empty)}</p>
        <ButtonLink to={from === 'mistakes' ? '/study/mistakes' : '/courses'} variant="secondary">
          {t(from === 'mistakes' ? 'mistakes.title' : 'nav.courses')}
        </ButtonLink>
      </Card>
    )
  }
  if (!started) {
    // The session is rebuilt with the exercise types just chosen
    const start = () => {
      setSession(createSession(progress))
      setStarted(true)
    }
    return <SessionStart onStart={start} chooseOpen={chooseOpen} />
  }
  if (session.steps.length === 0) return <NothingToWrite onChooseTypes={() => {
          setChooseOpen(true)
          setStarted(false)
        }} />

  return (
    <MeaningResolverContext value={session.meanings}>
      <ReviewSession key={session.id} steps={session.steps} recap={from === 'daily'} onRestart={() => setSession(createSession(progress))} onExit={exitSession} />
    </MeaningResolverContext>
  )
}

/** The first `count` that pass; no more are tried, since rebuilding a question takes work. */
function firstThat(passes: (key: string) => boolean, keys: readonly string[], count: number): string[] {
  const found: string[] = []
  for (const key of keys) {
    if (found.length === count) break
    if (passes(key)) found.push(key)
  }
  return found
}

/** Saying sentences of the lessons studied. */
function SpeakingPractice({ recall = false }: { recall?: boolean }) {
  return (
    <>
      <PageHeader title={t(recall ? 'recall.title' : 'speaking.title')} description={t(recall ? 'recall.description' : 'speaking.description')} />
      <WaitForContent>
        <Speaking recall={recall} />
      </WaitForContent>
    </>
  )
}

function Speaking({ recall }: { recall: boolean }) {
  const exitSession = useExitSession()
  const { courses } = usePublishedCourses()
  const { progress } = useCourseProgress()
  // Without a meaning there is nothing to say it from
  const pick = () => shuffle(speakable(studiedSentences(courses, progress)).filter(({ translation }) => !recall || hasMeaning(translation))).slice(0, SPEAKING_SENTENCES)
  const [session, setSession] = useState(() => ({ id: 0, sentences: pick() }))
  const recorder = canRecord()
  if (session.sentences.length === 0 || !recorder) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-start gap-4">
        <p className="text-lg">{t(!recorder ? 'speaking.noMicrophone' : recall ? 'recall.empty' : 'speaking.empty')}</p>
        <ButtonLink to="/courses" variant="secondary">
          {t('nav.courses')}
        </ButtonLink>
      </Card>
    )
  }
  const Session = recall ? RecallSession : SpeakingSession
  return <Session key={session.id} sentences={session.sentences} onRestart={() => setSession({ id: session.id + 1, sentences: pick() })} onExit={exitSession} />
}

/** A session over a fixed list of items, or `empty` when none of them can be practiced. */
function FocusSession({ itemIds, empty }: { itemIds: readonly StudyItemId[]; empty: ReactNode }) {
  const lang = useSessionLanguage()
  const exitSession = useExitSession()
  const dictionary = useDictionary()
  const { progress, recordResult } = useProgress()
  const { settings } = useSettings()
  const newMeanings = useMeaningResolverFactory(null)
  const createSession = (current: ProgressData) => {
    const pool = itemIds.flatMap((itemId) => getStudyItem(dictionary, itemId) ?? [])
    return createPracticeSession(pool, current, settings, newMeanings(), lang)
  }
  const [session, setSession] = useState(() => createSession(progress))
  // Opened to review: straight to the first question. The types are in Settings
  const [started, setStarted] = useState(true)
  const [chooseOpen, setChooseOpen] = useState(false)

  if (session.poolSize === 0) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-start gap-4">{empty}</Card>
    )
  }
  if (!started) {
    // The session is rebuilt with the exercise types just chosen
    const start = () => {
      setSession(createSession(progress))
      setStarted(true)
    }
    return <SessionStart onStart={start} chooseOpen={chooseOpen} />
  }
  if (session.exercises.length === 0) return <NothingToWrite onChooseTypes={() => {
          setChooseOpen(true)
          setStarted(false)
        }} />

  return (
    <MeaningResolverContext value={session.meanings}>
      <PracticeSession
        key={session.id}
        exercises={session.exercises}
        dictionary={dictionary}
        onResult={recordResult}
        onRestart={() => setSession(createSession(progress))}
        onExit={exitSession}
      />
    </MeaningResolverContext>
  )
}

type WritingSource = { kind: 'known' } | { kind: 'lesson'; title: string; itemIds: StudyItemId[] } | { kind: 'mistakes' }

/** The words of a course lesson; a missing course or lesson is not found. */
function LessonWriting({ slug, lessonId }: { slug: string; lessonId: string }) {
  const { courses, status } = usePublishedCourses()
  const language = useSettings().settings.meaningLanguage
  const course = courses.find((candidate) => candidate.slug === slug)
  const group = course && findGroup(course.course, lessonId)
  if (!group) {
    if (status !== 'ready') return <Loading label={t('dictionary.loadingEntries')} shape="step" />
    return <NotFoundPage />
  }
  return <WritingPractice source={{ kind: 'lesson', title: pickLocalized(group.title, language), itemIds: lessonWritingIds(group) }} />
}

/**
 * Practice writing: only writing exercises, whenever the user wants, with
 * everything they can already read (any set, so entries may need loading),
 * or the words of a course lesson, or the words last written wrong.
 * It doesn't depend on the Settings switch, which is about Study sessions.
 */
function WritingPractice({ source }: { source: WritingSource }) {
  const progress = useStudyProgress()
  const [itemIds] = useState(() =>
    source.kind === 'lesson'
      ? source.itemIds
      : source.kind === 'mistakes'
        ? getWritingMistakeIds(progress)
        : Object.values(progress.items)
            .filter((item) => item !== undefined)
            .filter((item) => item.masteryLevel >= WRITING_MIN_LEVEL)
            .map((item) => item.itemId),
  )
  const title =
    source.kind === 'lesson'
      ? t('practice.writingLessonTitle', { lesson: source.title })
      : source.kind === 'mistakes'
        ? t('practice.writingMistakesTitle')
        : t('practice.writingTitle')

  return (
    <>
      <PageHeader title={title} description={t('practice.writingDescription')} />
      <WaitForContent>
        <LoadEntries itemIds={itemIds}>
          <WritingSession itemIds={itemIds} source={source} />
        </LoadEntries>
      </WaitForContent>
    </>
  )
}

function WritingSession({ itemIds, source }: { itemIds: readonly StudyItemId[]; source: WritingSource }) {
  const exitSession = useExitSession()
  const dictionary = useDictionary()
  const { recordResult } = useProgress()
  const progress = useStudyProgress()
  const { sessionSize } = useSettings().settings
  const newMeanings = useMeaningResolverFactory(null)
  const createSession = (current: ProgressData) => {
    nextSessionId += 1
    const pool = itemIds.flatMap((itemId) => getStudyItem(dictionary, itemId) ?? [])
    // Lesson: the lesson's own order, all of it. Mistakes: the ones still wrong now, most wrong first.
    const items =
      source.kind === 'lesson'
        ? pool.filter(isWritable)
        : source.kind === 'mistakes'
          ? getWritingMistakeIds(current)
              .flatMap((itemId) => getStudyItem(dictionary, itemId) ?? [])
              .filter(isWritable)
              .slice(0, sessionSize)
          : selectWritingItems(pool, current, new Date(), sessionSize)
    return { id: nextSessionId, exercises: items.map((item) => ({ type: 'writing' as const, item })), meanings: newMeanings() }
  }
  const [session, setSession] = useState(() => createSession(progress))

  if (session.exercises.length === 0) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-start gap-4">
        <p className="text-lg">{t(source.kind === 'mistakes' ? 'practice.writingMistakesEmpty' : 'practice.writingEmpty')}</p>
        <ButtonLink to={source.kind === 'mistakes' ? '/' : '/study'} variant="secondary">
          {t(source.kind === 'mistakes' ? 'nav.dashboard' : 'nav.study')}
        </ButtonLink>
      </Card>
    )
  }

  return (
    <MeaningResolverContext value={session.meanings}>
      <PracticeSession
        key={session.id}
        exercises={session.exercises}
        dictionary={dictionary}
        onResult={recordResult}
        onRestart={() => setSession(createSession(progress))}
        onExit={exitSession}
      />
    </MeaningResolverContext>
  )
}

/** Marks the set as studied today on the first action of each session. */
function useMarkSetStudied(set: StudySet) {
  const { markSetStudied } = useMyStudies()
  const [markedSession, setMarkedSession] = useState<number>()
  return (sessionId: number) => {
    if (markedSession === sessionId) return
    markSetStudied(set.id)
    setMarkedSession(sessionId)
  }
}

/**
 * Study: review. Only already learned items of the set go in, due ones first.
 * If none are due, reviewing anyway is offered (scope=all), but an unlearned
 * item never slips in.
 */
function StudyPractice({ set, reviewAll }: { set: StudySet; reviewAll: boolean }) {
  const lang = useSessionLanguage()
  const exitSession = useExitSession()
  const dictionary = useDictionary()
  const { progress, recordResult } = useProgress()
  const { settings } = useSettings()
  const markStudied = useMarkSetStudied(set)
  const newMeanings = useMeaningResolverFactory(set.id)

  const createSession = (current: ProgressData) => {
    const { due, upToDate } = getReviewItems(set, dictionary, current, new Date())
    const pool = reviewAll ? [...due, ...upToDate] : due
    return { ...createPracticeSession(pool, current, settings, newMeanings(), lang), learnedCount: due.length + upToDate.length }
  }
  const [session, setSession] = useState(() => createSession(progress))
  const [started, setStarted] = useState(false)
  const [chooseOpen, setChooseOpen] = useState(false)

  if (session.poolSize === 0) {
    return session.learnedCount === 0 ? (
      <EmptySession set={set} message={t('session.studyEmpty')}>
        <ButtonLink to={getSetSessionPath(set, 'learn')}>{t('session.startLearning')}</ButtonLink>
      </EmptySession>
    ) : (
      <EmptySession set={set} message={t('session.studyUpToDate')}>
        <ButtonLink to={getSetSessionPath(set, 'study', { reviewAll: true })}>{t('session.reviewAnyway')}</ButtonLink>
      </EmptySession>
    )
  }
  if (!started) {
    const start = () => {
      setSession(createSession(progress))
      setStarted(true)
    }
    return <SessionStart onStart={start} chooseOpen={chooseOpen} />
  }
  if (session.exercises.length === 0) return <NothingToWrite onChooseTypes={() => {
          setChooseOpen(true)
          setStarted(false)
        }} />

  return (
    <MeaningResolverContext value={session.meanings}>
      <PracticeSession
        key={session.id}
        exercises={session.exercises}
        dictionary={dictionary}
        onResult={(result) => {
          recordResult(result)
          markStudied(session.id)
        }}
        onRestart={() => setSession(createSession(progress))}
        onExit={exitSession}
        notice={reviewAll && <p className="text-sm text-ink-muted">{t('session.reviewingAll')}</p>}
      />
    </MeaningResolverContext>
  )
}

/** Learn: introduces set items that have not been learned yet. */
function LearnPractice({ set }: { set: StudySet }) {
  const exitSession = useExitSession()
  const dictionary = useDictionary()
  const { progress, introduceItem, markItemKnown, setItemExcluded } = useProgress()
  // In a custom set, the user's notes accompany the entry
  const customSet = useCustomSet(set.type === 'custom' ? set.id : undefined)
  const { sessionSize } = useSettings().settings
  const markStudied = useMarkSetStudied(set)
  const newMeanings = useMeaningResolverFactory(set.id)

  const createSession = (current: ProgressData) => {
    nextSessionId += 1
    return { id: nextSessionId, items: getLearnableItems(set, dictionary, current).slice(0, sessionSize), meanings: newMeanings() }
  }
  const [session, setSession] = useState(() => createSession(progress))

  if (session.items.length === 0) {
    return (
      <EmptySession set={set} message={t('session.learnEmpty')}>
        <ButtonLink to={getSetSessionPath(set, 'study')}>{t('session.study')}</ButtonLink>
      </EmptySession>
    )
  }

  return (
    <MeaningResolverContext value={session.meanings}>
      <LearnSession
        key={session.id}
        items={session.items}
        dictionary={dictionary}
        onLearned={(item) => {
          introduceItem(getStudyItemId(item))
          markStudied(session.id)
        }}
        onKnown={(item) => {
          markItemKnown(getStudyItemId(item))
          markStudied(session.id)
        }}
        onExcluded={(item) => setItemExcluded(getStudyItemId(item), true)}
        onExit={exitSession}
        renderExtra={customSet && ((item) => <CustomNotesView set={customSet} item={item} />)}
        extraShowsNotes={customSet !== undefined}
        summaryActions={
          <>
            <ButtonLink to={getSetSessionPath(set, 'study')} replace variant="secondary">
              {t('learn.reviewNow')}
            </ButtonLink>
            <Button onClick={() => setSession(createSession(progress))}>{t('learn.more')}</Button>
          </>
        }
      />
    </MeaningResolverContext>
  )
}

/** Session without items: explains why and offers the action that makes sense. It never switches type on its own. */
function EmptySession({ set, message, children }: { set: StudySet; message: string; children: ReactNode }) {
  return (
    <Card className="mx-auto flex max-w-xl flex-col items-start gap-4">
      <p className="text-lg">{message}</p>
      <div className="flex flex-wrap gap-2">
        {children}
        <ButtonLink to={getSetPath(set)} variant="secondary">
          {t('session.backToSet', { name: set.name })}
        </ButtonLink>
      </div>
    </Card>
  )
}

/** Writing alone was chosen, but none of the session's items can be written yet. */
function NothingToWrite({ onChooseTypes }: { onChooseTypes: () => void }) {
  return (
    <Card className="mx-auto flex max-w-xl flex-col items-start gap-4">
      <p className="text-lg">{t('practice.writingOnlyEmpty')}</p>
      <Button onClick={onChooseTypes}>{t('practice.chooseOtherTypes')}</Button>
    </Card>
  )
}
