/** Pages where a banner would cover the buttons: a practice session, a lesson, the placement test. */
export function isBusyPath(pathname: string): boolean {
  return pathname.startsWith('/study/practice') || /^\/courses\/[^/]+\/(lessons\/|placement)/.test(pathname)
}
