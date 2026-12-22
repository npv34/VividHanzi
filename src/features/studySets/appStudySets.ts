import { topicDefinitions } from '../../data/topics.ts'
import { hsk } from '../dictionary/hskData.ts'
import { createStudySets } from './studySets.ts'

let sets: ReturnType<typeof createStudySets> | undefined

/** The app's sets, built once from the dataset (after it loaded: see hskData.ts). */
export function getAppStudySets() {
  sets ??= createStudySets(hsk().hskDictionary, topicDefinitions)
  return sets
}
