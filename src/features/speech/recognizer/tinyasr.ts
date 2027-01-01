/** The functions of tinyasr.wasm used here (its C API: include/tinyasr.h of github.com/dkaraush/tinyasr). Pointers are numbers. */
interface TinyAsr {
  memory: WebAssembly.Memory
  tinyasr_alloc(size: number): number
  tinyasr_dealloc(at: number, size: number): void
  tinyasr_load(asr: number, asrSize: number, vad: number, vadSize: number, error: number, errorSize: number): number
  tinyasr_file_new(models: number, lang: number, beam: number, error: number, errorSize: number): number
  tinyasr_file_push(file: number, samples: number, count: number): void
  tinyasr_file_finish(file: number): void
  tinyasr_file_next(file: number): number
  tinyasr_file_free(file: number): void
}

const ERROR_SIZE = 512
/** The width of the search the library uses by default. */
const DEFAULT_BEAM = 0

export interface Recognizer {
  /** What was said in a whole recording (mono, 16 kHz). */
  recognize(samples: Float32Array): string
}

/** Starts the recognizer for one language, from its .wasm and its model files (uncompressed). */
export async function createRecognizer(wasm: BufferSource, model: Uint8Array, voice: Uint8Array, language: string): Promise<Recognizer> {
  const { instance } = await WebAssembly.instantiate(wasm, { env: { now: () => performance.now() / 1000 } })
  const asr = instance.exports as unknown as TinyAsr

  // The memory can move when it grows: always looked at anew
  const put = (bytes: Uint8Array) => {
    const at = asr.tinyasr_alloc(bytes.length)
    if (at === 0) throw new RangeError('out of memory')
    new Uint8Array(asr.memory.buffer).set(bytes, at)
    return at
  }
  const read = (at: number) => {
    const memory = new Uint8Array(asr.memory.buffer)
    return new TextDecoder().decode(memory.slice(at, memory.indexOf(0, at)))
  }
  const error = asr.tinyasr_alloc(ERROR_SIZE)
  const modelAt = put(model)
  const voiceAt = put(voice)
  const models = asr.tinyasr_load(modelAt, model.length, voiceAt, voice.length, error, ERROR_SIZE)
  // Copied by the library
  asr.tinyasr_dealloc(modelAt, model.length)
  asr.tinyasr_dealloc(voiceAt, voice.length)
  if (models === 0) throw new Error(read(error))
  const code = put(new TextEncoder().encode(`${language}\0`))

  return {
    recognize(samples) {
      const file = asr.tinyasr_file_new(models, code, DEFAULT_BEAM, error, ERROR_SIZE)
      if (file === 0) throw new Error(read(error))
      const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
      const at = put(bytes)
      try {
        asr.tinyasr_file_push(file, at, samples.length)
        asr.tinyasr_file_finish(file)
        let text = ''
        for (let next = asr.tinyasr_file_next(file); next !== 0; next = asr.tinyasr_file_next(file)) {
          // Chinese comes character by character, Korean in pieces that say when a space comes before them
          for (const word of JSON.parse(read(next)) as { text: string }[]) text += word.text
        }
        return text.trim()
      } finally {
        asr.tinyasr_dealloc(at, bytes.length)
        asr.tinyasr_file_free(file)
      }
    },
  }
}
