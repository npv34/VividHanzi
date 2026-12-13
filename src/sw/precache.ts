// Pure on purpose: imported by both the service worker and a Node build script.
const SHELL = new Set(['index.html', 'manifest.webmanifest', 'favicon.svg'])
const DIRS = ['assets/', 'icons/', 'word-images/']

/** Files in dist/ (relative, '/' separated) that the service worker precaches. */
export function precacheList(files: readonly string[]): string[] {
  return files
    .filter((f) => !f.endsWith('.map') && !f.endsWith('.wasm') && (SHELL.has(f) || DIRS.some((d) => f.startsWith(d))))
    .sort()
}

/** A cache the new service worker deletes on activate: an older app shell, never a cache the app keeps itself. */
export function isOldAppCache(name: string, precache: string, runtime: string): boolean {
  return name.startsWith('vividhanzi-') && name !== precache && name !== runtime
}
