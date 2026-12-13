import { describe, it, expect } from 'vitest'
import { precacheList } from './precache.ts'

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
