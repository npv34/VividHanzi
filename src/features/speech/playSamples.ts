/** Plays a piece of decoded sound (mono, 16 kHz); returns how to stop it. Call it from a tap: iOS plays nothing else. */
export function playSamples(samples: Float32Array<ArrayBuffer>, onEnd: () => void): () => void {
  const context = new AudioContext()
  void context.resume()
  const buffer = context.createBuffer(1, Math.max(1, samples.length), 16_000)
  buffer.copyToChannel(samples, 0)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(context.destination)
  source.onended = () => {
    void context.close()
    onEnd()
  }
  source.start()
  return () => source.stop()
}
