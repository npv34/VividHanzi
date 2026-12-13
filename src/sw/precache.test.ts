import { describe, it, expect } from 'vitest'
import { precacheList, isOldAppCache } from './precache.ts'
import { SOUNDS_CACHE } from '../features/sounds/soundFiles.ts'

describe('precacheList', () => {
  it('keeps the app shell, assets, icons and word images, sorted', () => {
    expect(precacheList([
      'index.html', '404.html', 'sw.js', 'manifest.webmanifest', 'favicon.svg', 'logo.svg',
      'assets/index-a.js', 'assets/index-a.js.map', 'assets/index-b.css',
      'icons/icon-192.png', 'word-images/1f30a.svg',
      'strokes/4e00.json', 'examples/x.json', 'vocabulary/谢谢/index.html', 'sitemap.xml', 'robots.txt',
    ])).toEqual([
      'assets/index-a.js', 'assets/index-b.css', 'favicon.svg', 'icons/icon-192.png',
      'index.html', 'manifest.webmanifest', 'word-images/1f30a.svg',
    ])
  })

  it('drops .wasm files', () => {
    expect(precacheList(['index.html', 'assets/a.js', 'assets/pronunciada-module-x.wasm'])).toEqual(['assets/a.js', 'index.html'])
  })
})

describe('isOldAppCache', () => {
  it('drops older versions of the app shell, keeps the current ones', () => {
    expect(isOldAppCache('vividhanzi-1b547ca3', 'vividhanzi-3c28ffef', 'vividhanzi-runtime')).toBe(true)
    expect(isOldAppCache('vividhanzi-3c28ffef', 'vividhanzi-3c28ffef', 'vividhanzi-runtime')).toBe(false)
    expect(isOldAppCache('vividhanzi-runtime', 'vividhanzi-3c28ffef', 'vividhanzi-runtime')).toBe(false)
  })

  it('never drops the caches the app keeps itself: the admin sounds and the tone scorer', () => {
    expect(isOldAppCache(SOUNDS_CACHE, 'vividhanzi-3c28ffef', 'vividhanzi-runtime')).toBe(false)
    expect(isOldAppCache('pronunciada-1', 'vividhanzi-3c28ffef', 'vividhanzi-runtime')).toBe(false)
  })
})
