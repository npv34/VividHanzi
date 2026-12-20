import type { LanguageCode } from '../../../../src/languages/index.ts'

export interface CourseChoice {
  slug: string
  title: string
  requires?: string | undefined
  /** Unset for a saved choice that is no longer listed. */
  language?: LanguageCode
}

/** Courses that may come before `slug`: not itself, nor one that already needs it. A saved choice that is gone stays listed, by its slug. */
export function requiresOptions(slug: string, saved: string | undefined, courses: readonly CourseChoice[]): CourseChoice[] {
  const needs = (start: CourseChoice) => {
    const seen = new Set<string>()
    for (let c: CourseChoice | undefined = start; c && !seen.has(c.slug); c = courses.find((o) => o.slug === c!.requires)) {
      if (c.slug === slug) return true
      seen.add(c.slug)
    }
    return false
  }
  const options = courses.filter((c) => !needs(c))
  return saved === undefined || options.some((c) => c.slug === saved) ? options : [...options, { slug: saved, title: saved }]
}
