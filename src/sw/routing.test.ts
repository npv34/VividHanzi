import { describe, it, expect } from 'vitest'
import { chooseStrategy } from './routing.ts'

const scope = 'https://npv34.github.io/VividHanzi/'
const pre = new Set(['index.html', 'assets/a.js', 'word-images/x.svg'])
const get = (path: string, navigate = false) => ({ url: new URL(path, 'https://npv34.github.io').href, method: 'GET', navigate })

describe('chooseStrategy', () => {
  it('serves pages network-first, any depth', () => {
    expect(chooseStrategy(get('/VividHanzi/', true), scope, pre)).toBe('page')
    expect(chooseStrategy(get('/VividHanzi/courses/hsk1', true), scope, pre)).toBe('page')
  })
  it('serves precached files from the cache', () => {
    expect(chooseStrategy(get('/VividHanzi/assets/a.js'), scope, pre)).toBe('cache-first')
    expect(chooseStrategy(get('/VividHanzi/word-images/x.svg'), scope, pre)).toBe('cache-first')
  })
  it('stores strokes and examples on first use', () => {
    expect(chooseStrategy(get('/VividHanzi/strokes/4e00.json'), scope, pre)).toBe('cache-and-store')
    expect(chooseStrategy(get('/VividHanzi/examples/a.json'), scope, pre)).toBe('cache-and-store')
  })
  it('stores the scorer wasm on first use, without precaching it', () => {
    expect(chooseStrategy(get('/VividHanzi/assets/pronunciada-module-abc.wasm'), scope, pre)).toBe('cache-and-store')
  })
  it('leaves alone other origins, non-GET, outside the scope and unknown files', () => {
    expect(chooseStrategy({ url: 'https://x.supabase.co/rest/v1/content', method: 'GET', navigate: false }, scope, pre)).toBe('passthrough')
    expect(chooseStrategy({ ...get('/VividHanzi/assets/a.js'), method: 'POST' }, scope, pre)).toBe('passthrough')
    expect(chooseStrategy(get('/other/assets/a.js'), scope, pre)).toBe('passthrough')
    expect(chooseStrategy(get('/VividHanzi/sitemap.xml'), scope, pre)).toBe('passthrough')
  })
  it('ignores the query string when matching', () => {
    expect(chooseStrategy(get('/VividHanzi/assets/a.js?v=1'), scope, pre)).toBe('cache-first')
  })
})
