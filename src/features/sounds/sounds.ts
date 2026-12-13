export type SoundKind = 'correct' | 'wrong' | 'finish'

/** One note: frequency (Hz), start and length (s) from now. */
type Note = [frequency: number, start: number, length: number]

// Synthesized, so no files: a rising pair for right, one soft low note for wrong, a short arpeggio to finish
const SOUNDS: Record<SoundKind, Note[]> = {
  correct: [
    [784, 0, 0.12],
    [1175, 0.1, 0.2],
  ],
  wrong: [[220, 0, 0.3]],
  finish: [
    [523, 0, 0.18],
    [659, 0.15, 0.18],
    [784, 0.3, 0.18],
    [1047, 0.45, 0.55],
  ],
}
const PEAK = 0.18
/** A sound waits for the Chinese voice to finish, checking this often, but no longer than MAX_WAIT_MS (Chrome can stay "speaking"). */
const WAIT_STEP_MS = 100
const MAX_WAIT_MS = 1500

let context: AudioContext | undefined

// The admin's uploaded sounds: bytes, decoded once on first play; a file that won't decode is
// not tried again (until new files arrive) and the synthesized sound plays instead
const FILE_GAIN = 0.8
let files: Partial<Record<SoundKind, ArrayBuffer>> = {}
let decoded: Partial<Record<SoundKind, Promise<AudioBuffer | undefined>>> = {}

/** Uses these uploaded files from now on, replacing any before; `{}` = only built-in sounds. */
export function setSoundFiles(next: Partial<Record<SoundKind, ArrayBuffer>>): void {
  files = next
  decoded = {}
}

function decodedFile(ctx: AudioContext, kind: SoundKind): Promise<AudioBuffer | undefined> | undefined {
  const bytes = files[kind]
  if (!bytes) return undefined
  decoded[kind] ??= ctx.decodeAudioData(bytes.slice(0)).catch(() => undefined)
  return decoded[kind]
}

function audio(): AudioContext | undefined {
  if (context) return context
  const Ctor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext
  if (!Ctor) return undefined
  context = new Ctor()
  return context
}

/** Plays a feedback sound. Never throws: a browser that can't play just stays silent. */
export function playSound(kind: SoundKind): void {
  try {
    // Made and resumed now, inside the tap, or iOS keeps it silent
    const ctx = audio()
    if (!ctx) return
    // iOS also reports 'interrupted' after a call or coming back from the background
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
    const file = decodedFile(ctx, kind)
    whenVoiceIsDone(() => {
      if (!file) return play(ctx, kind)
      void file.then((buffer) => (buffer ? playBuffer(ctx, buffer) : play(ctx, kind)))
    })
  } catch {
    // No sound is better than a broken lesson
  }
}

function speaking(): boolean {
  return (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis?.speaking === true
}

function whenVoiceIsDone(run: () => void, waited = 0): void {
  if (!speaking() || waited >= MAX_WAIT_MS) return run()
  setTimeout(() => whenVoiceIsDone(run, waited + WAIT_STEP_MS), WAIT_STEP_MS)
}

function playBuffer(ctx: AudioContext, buffer: AudioBuffer): void {
  try {
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    source.buffer = buffer
    gain.gain.value = FILE_GAIN
    source.connect(gain)
    gain.connect(ctx.destination)
    source.start(ctx.currentTime)
  } catch {
    // No sound is better than a broken lesson
  }
}

function play(ctx: AudioContext, kind: SoundKind): void {
  try {
    const now = ctx.currentTime
    for (const [frequency, start, length] of SOUNDS[kind]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = kind === 'wrong' ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(frequency, now + start)
      gain.gain.setValueAtTime(0.0001, now + start)
      gain.gain.linearRampToValueAtTime(PEAK, now + start + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + start)
      osc.stop(now + start + length)
    }
  } catch {
    // No sound is better than a broken lesson
  }
}

export function resetSoundsForTests(): void {
  context = undefined
  setSoundFiles({})
}
