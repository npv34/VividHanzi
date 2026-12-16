/** Plain TypeScript (no Deno APIs) so that vitest can test it. */

export const MAX_BODY_BYTES = 16 * 1024

/** The JSON body (null if unreadable), or tooLarge past 16 KB. Reading stops at the limit, whatever Content-Length says. */
export async function readJsonBody(request: Request): Promise<{ body: unknown } | { tooLarge: true }> {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) return { tooLarge: true }
  if (!request.body) return { body: null }
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY_BYTES) {
        reader.cancel().catch(() => {})
        return { tooLarge: true }
      }
      text += decoder.decode(value, { stream: true })
    }
    return { body: JSON.parse(text + decoder.decode()) }
  } catch {
    return { body: null } // rejected as bad_request by the caller
  }
}
