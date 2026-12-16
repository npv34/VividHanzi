import { describe, expect, it } from 'vitest'
import { requiresOptions } from './requiresOptions.ts'

const c = (slug: string, requires?: string) => ({ slug, title: slug.toUpperCase(), ...(requires && { requires }) })
const slugs = (...args: Parameters<typeof requiresOptions>) => requiresOptions(...args).map((o) => o.slug)

describe('requiresOptions', () => {
  it('leaves out the course itself and those that already need it, directly or not', () => {
    const courses = [c('one'), c('two', 'one'), c('three', 'two'), c('other')]
    expect(slugs('one', undefined, courses)).toEqual(['other'])
    expect(slugs('three', 'two', courses)).toEqual(['one', 'two', 'other'])
  })
  it('keeps a saved course that is gone, and ends on a circle of other courses', () => {
    expect(requiresOptions('one', 'gone', [c('one')])).toEqual([{ slug: 'gone', title: 'gone' }])
    expect(slugs('x', undefined, [c('a', 'b'), c('b', 'a')])).toEqual(['a', 'b'])
  })
})
