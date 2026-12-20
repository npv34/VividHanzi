import { describe, expect, it } from 'vitest'
import { buildChatRequest, parseChatReply, PROVIDER_BATCH, providerExtras, splitForProvider } from './provider.ts'

const asked = new Set(['a', 'b'])
const reply = (content: unknown) => ({ choices: [{ message: { content } }] })
const json = '{"items":[{"id":"a","vi":"xin chào"},{"id":"b","vi":"tốt"}]}'

describe('buildChatRequest', () => {
  it('builds a JSON-mode request with the items', () => {
    const items = [{ id: 'a', zh: '你好', pinyin: 'nǐ hǎo' }]
    const r = buildChatRequest('reading', items, 'deepseek-chat')
    expect(r.model).toBe('deepseek-chat')
    expect(r.max_tokens).toBe(4000)
    expect(r.response_format).toEqual({ type: 'json_object' })
    expect(r.messages[0].role).toBe('system')
    expect(r.messages[1]).toEqual({ role: 'user', content: JSON.stringify({ items }) })
  })
})

describe('buildChatRequest jsonMode', () => {
  it('omits response_format when jsonMode is false', () => {
    const r = buildChatRequest('reading', [], 'm', { jsonMode: false })
    expect('response_format' in r).toBe(false)
    expect(r.max_tokens).toBe(4000)
  })
})

describe('splitForProvider', () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), zh: '你' }))
  it('splits into sub-batches of at most PROVIDER_BATCH, keeping order', () => {
    expect(PROVIDER_BATCH).toBe(50)
    expect(splitForProvider(mk(200)).map((b) => b.length)).toEqual([50, 50, 50, 50])
    const parts = splitForProvider(mk(120))
    expect(parts.map((b) => b.length)).toEqual([50, 50, 20])
    expect(parts.flat().map((i) => i.id)).toEqual(mk(120).map((i) => i.id))
  })
  it('returns one batch for small input and none for empty', () => {
    expect(splitForProvider(mk(3))).toHaveLength(1)
    expect(splitForProvider([])).toEqual([])
  })
})

describe('parseChatReply', () => {
  const out = [{ id: 'a', vi: 'xin chào' }, { id: 'b', vi: 'tốt' }]
  it('reads plain, fenced and surrounded JSON', () => {
    expect(parseChatReply(reply(json), asked)).toEqual(out)
    expect(parseChatReply(reply('```json\n' + json + '\n```'), asked)).toEqual(out)
    expect(parseChatReply(reply('Đây là kết quả: ' + json + ' Hết.'), asked)).toEqual(out)
  })
  it('drops unknown ids and blank vi, trims and caps vi', () => {
    const c = JSON.stringify({ items: [{ id: 'z', vi: 'x' }, { id: 'a', vi: '  ' }, { id: 'b', vi: ' ' + 'v'.repeat(600) + ' ' }, { id: 'a', vi: 5 }] })
    expect(parseChatReply(reply(c), asked)).toEqual([{ id: 'b', vi: 'v'.repeat(500) }])
  })
  it('returns null for garbage or missing choices', () => {
    expect(parseChatReply(reply('không có json'), asked)).toBeNull()
    expect(parseChatReply(reply('{"foo":1}'), asked)).toBeNull()
    expect(parseChatReply(reply(null), asked)).toBeNull()
    expect(parseChatReply({}, asked)).toBeNull()
    expect(parseChatReply(null, asked)).toBeNull()
  })
})

describe('providerExtras', () => {
  it('turns thinking off for DeepSeek only', () => {
    expect(providerExtras('https://api.deepseek.com/v1')).toEqual({ thinking: { type: 'disabled' } })
    expect(providerExtras('https://api.deepseek.com')).toEqual({ thinking: { type: 'disabled' } })
    expect(providerExtras('https://api.openai.com/v1')).toEqual({})
    expect(providerExtras('not a url')).toEqual({})
  })

describe('Korean translation', () => {
  it('keeps the Chinese prompt as it was, and asks in Korean terms for a Korean course', () => {
    const zh = buildChatRequest('reading', [], 'm').messages[0].content
    expect(zh).toContain('dịch tiếng Trung sang tiếng Việt')
    expect(buildChatRequest('reading', [], 'm', {}, 'zh').messages[0].content).toBe(zh)
    const ko = buildChatRequest('reading', [], 'm', {}, 'ko').messages[0].content
    expect(ko).toContain('tiếng Hàn')
    expect(ko).not.toContain('pinyin')
    expect(ko).not.toContain('chữ Hán')
  })
})
})
