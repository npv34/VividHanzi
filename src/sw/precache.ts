// Pure on purpose: imported by both the service worker and a Node build script.
const SHELL = new Set(['index.html', 'manifest.webmanifest', 'favicon.svg'])
const DIRS = ['assets/', 'icons/', 'word-images/']

/** Files in dist/ (relative, '/' separated) that the service worker precaches. */
export function precacheList(files: readonly string[]): string[] {
  return files
    .filter((f) => !f.endsWith('.map') && !f.endsWith('.wasm') && (SHELL.has(f) || DIRS.some((d) => f.startsWith(d))))
    .sort()
}
