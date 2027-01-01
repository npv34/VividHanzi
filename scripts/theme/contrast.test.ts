import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest gives an empty string for `index.css?raw`
const read = (path: string) => readFileSync(path, 'utf8')
const css = read('src/index.css')

function colorsOf(start: string): Record<string, string> {
  const block = css.slice(css.indexOf(start)).split('\n}')[0]!
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+): (#[0-9a-f]{6})/g)].map((match) => [match[1]!, match[2]!]))
}

const light = colorsOf('@theme {')
const themes = { light, dark: { ...light, ...colorsOf("html[data-theme='dark'] {") } }

/** Relative luminance, as WCAG defines it. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].toSorted((x, y) => x - y)
  return (high! + 0.05) / (low! + 0.05)
}

const PAIRS: [text: string, backgrounds: string[]][] = [
  ...['ink', 'ink-muted', 'tone-1', 'tone-2', 'tone-3', 'tone-4', 'tone-5'].map((text): [string, string[]] => [
    text,
    ['paper', 'surface', 'accent-soft', 'success-soft', 'danger-soft'],
  ]),
  ['accent-strong', ['paper', 'surface', 'accent-soft']],
  ['success', ['success-soft']],
  ['danger', ['danger-soft']],
  ['on-accent', ['accent', 'accent-hover', 'success', 'danger']],
  ['on-gold', ['gold']],
  ['ink', ['gold-soft']],
  ['ink-muted', ['gold-soft']],
]

describe.each(['light', 'dark'] as const)('the %s theme', (theme) => {
  const colors = themes[theme]
  it.each(PAIRS.flatMap(([text, backgrounds]) => backgrounds.map((background) => [text, background] as const)))('%s reads on %s', (text, background) => {
    expect(colors).toHaveProperty(text)
    expect(colors).toHaveProperty(background)
    expect(contrast(colors[text]!, colors[background]!)).toBeGreaterThanOrEqual(4.5)
  })
})

it('the browser bar and the splash use the paper color', () => {
  const html = read('index.html')
  expect(html.split(themes.light.paper!)).toHaveLength(3)
  expect(html.split(themes.dark.paper!)).toHaveLength(2)
  const manifest = JSON.parse(read('public/manifest.webmanifest')) as Record<string, string>
  expect(manifest.background_color).toBe(themes.light.paper)
  expect(manifest.theme_color).toBe(themes.light.paper)
})

it('no text is faded: the accent has no contrast to spare for it', () => {
  // Except the keyboard hints: mouse users only, and never needed to answer
  const faded = globSync('src/**/*.tsx').filter((path) => !path.endsWith('Kbd.tsx') && /[ '"`]opacity-[6-9]\d\b/.test(read(path)))
  expect(faded).toEqual([])
})

it('a button sinks only where motion is welcome', () => {
  const [, still, moving] = /^([^]*)@media \(prefers-reduced-motion: no-preference\) \{([^]*?)\n\}/m.exec(css)!
  expect(still).not.toContain('translate: 0 var(--btn-lip)')
  expect(moving).toContain('translate: 0 var(--btn-lip)')
})
