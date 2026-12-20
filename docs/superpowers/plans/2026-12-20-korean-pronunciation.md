# Korean pronunciation scoring — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** score Korean lesson sentences on the device with Pronunciada's Korean bundle.
**Spec:** docs/superpowers/specs/2026-12-20-korean-pronunciation-design.md

## Review Focus
- Switching language in one session (a Chinese lesson then a Korean one): the scorer reloads, an old result is not shown for the new language.
- Korean sentences with numbers, Latin letters or punctuation: the target still builds (or is null, never throws).
- A sentence the Python front-end gives no word for (only punctuation): no target, no scoring offered.

### Task 1: Korean target (port of ko.py)
- [ ] Fixtures: `koreanTarget.fixtures.json` = Python `target_from_reference(KoG2P()(text))` for ~40 sentences covering liaison, clusters, ㅎ rules, nasalisation, lateralisation, tensification, palatalisation, 밟, ㅢ, numbers with counters, %, decimals, Latin, punctuation, cross-word alternatives.
- [ ] Test `koreanTarget.test.ts`: `referenceFromHangul(text)` deep-equals each fixture; `koreanSentenceTarget(sentence)` null for no Hangul.
- [ ] Implement `src/features/speech/pronunciation/koreanTarget.ts`; widen target types (`lang: 'zh' | 'ko'`, `tone: number | null`, `tense: boolean | null`).

### Task 2: scorer per language
- [ ] Tests (scorer.test.ts): `load('ko')` posts `{type:'load', lang:'ko'}`; ready state carries `lang`; `load('zh')` after ko ready reloads; same lang resolves at once.
- [ ] Worker: one scorer, freed and replaced on another language.

### Task 3: judge and practice UI
- [ ] Tests: `judgeKorean` unclear/good/mistakes (score < 7); PronunciationPractice with a Korean sentence loads `ko`, scores and shows word chips and the Korean tip.
- [ ] Implement; `npm run check`, `npm run build`.
