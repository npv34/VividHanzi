/** What the checker and the end-of-speech detector work with. */
const SAMPLE_RATE = 16_000

/** Turns sound at `rate` into 16 kHz, piece by piece: each sample out is the average of the ones it stands for. */
export function createDownsampler(rate: number): (input: Float32Array) => Float32Array {
  const step = rate / SAMPLE_RATE
  let sum = 0
  let count = 0
  // How much of the current output sample is still to come, in input samples
  let left = step
  return (input) => {
    const out: number[] = []
    for (const sample of input) {
      sum += sample
      count += 1
      left -= 1
      if (left <= 0) {
        out.push(sum / count)
        sum = 0
        count = 0
        left += step
      }
    }
    return Float32Array.from(out)
  }
}

/**
 * Listens to a microphone stream while it is recorded, giving its sound as mono 16 kHz pieces;
 * returns how to stop. Does nothing where the browser has no Web Audio: recording works without it.
 * shortcut: ScriptProcessorNode is deprecated but works everywhere without a separate file,
 * upgrade to an AudioWorklet when a browser drops it.
 */
export function listenToStream(stream: MediaStream, onSamples: (samples: Float32Array) => void): () => void {
  if (typeof AudioContext === 'undefined') return () => {}
  const context = new AudioContext()
  // The permission question can outlast the tap: the context may start suspended
  void context.resume()
  const source = context.createMediaStreamSource(stream)
  const processor = context.createScriptProcessor(4096, 1, 1)
  const downsample = createDownsampler(context.sampleRate)
  processor.onaudioprocess = (event) => onSamples(downsample(event.inputBuffer.getChannelData(0)))
  source.connect(processor)
  // It only runs when connected; its output stays silent, so nothing is played back
  processor.connect(context.destination)
  return () => {
    processor.onaudioprocess = null
    source.disconnect()
    processor.disconnect()
    void context.close()
  }
}
