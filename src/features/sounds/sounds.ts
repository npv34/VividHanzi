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
    whenVoiceIsDone(() => play(ctx, kind))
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
}
