# Bút Son

**A teaching centre's app for learning Chinese and Korean with its own curriculum.**

Bút Son is built on [VividHanzi](https://github.com/ItsCogo-lab/VividHanzi), the
free, open-source app by Arnau (ItsCogo-lab), under the MIT License (see
[LICENSE](LICENSE)). The original description follows.

**VividHanzi: a free, open-source web app for learning Chinese characters and vocabulary.**
Spaced repetition, stroke-by-stroke writing practice, tone-colored pinyin and a
full Chinese-English dictionary, in a clean interface that works on desktop and
phone.

**Try it: [npv34.github.io/VividHanzi](https://npv34.github.io/VividHanzi/)** · no account needed, no ads.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<p>
  <img src="docs/screenshots/home.png" alt="Home: daily goal, Today's Word and quick practice" width="62%">
  <img src="docs/screenshots/match-mobile.png" alt="Match exercise on a phone" width="28%">
</p>
<p>
  <img src="docs/screenshots/writing-mobile.png" alt="Writing practice on a phone" width="28%">
  <img src="docs/screenshots/dictionary-mobile.png" alt="Dictionary entry with example sentences" width="28%">
  <img src="docs/screenshots/progress.png" alt="Progress: activity calendar, charts and per-skill stats" width="34%">
</p>

## Features

- **HSK 1-4 vocabulary** (about 1,200 words) plus 17 hand-picked topic sets and
  your own custom sets. Import a set from a word list, a CSV or JSON.
- **Learn, then review.** New words are introduced one by one; you can mark
  the ones you already know or skip the ones you don't want to learn.
- **Spaced repetition** decides when each word comes back. Sessions start with
  what is due and give more exercises for your weaker skills (meaning, pinyin,
  tones, writing).
- **Many exercise types:** flashcards, meaning, hanzi, pinyin, tones, match
  pinyin, match meanings and writing.
- **Writing practice** stroke by stroke with hints, sized for phones.
- **Full dictionary** (CC-CEDICT, about 118,000 entries): stroke order
  animation, radicals, components, etymology and example sentences where every
  word is tappable.
- **Grammar notes** for 30 common particles and patterns, with examples.
- **Tone colors** for hanzi and pinyin, **dark mode**, installable as an app
  on your home screen.
- **Progress:** daily goal, activity calendar, streaks, accuracy charts,
  per-skill stats, difficult words and a Today's Word card (HSK 1-2 for beginners, then HSK 3-5).
- **Your data stays yours.** Progress is saved in your browser. Optionally
  sign in (Google or an email link) to sync it across devices.

## Contributing

Issues and pull requests are welcome. Read
[`CONTRIBUTING.md`](CONTRIBUTING.md) for how to set up the project, the
conventions and what to check before opening a pull request.

## Running it locally

Requires Node.js 22.22 or later.

```bash
npm install
npm run dev        # development server at http://localhost:5173
```

Without a Supabase project configured the app works the same, just without
accounts. See [`docs/ACCOUNTS.md`](docs/ACCOUNTS.md).

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-checks and builds the production version into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run typecheck` | Type-check only |
| `npm run lint` | Linter (oxlint) |
| `npm test` | Runs the tests once |
| `npm run test:watch` | Tests in watch mode |
| `npm run check` | Types + lint + tests (the same thing CI runs) |
| `npm run data:fetch` | Downloads the dataset sources (HSK list, CC-CEDICT, CVDICT, Unihan, Make Me a Hanzi, Tatoeba) |
| `npm run data:build` | Regenerates the dataset in `src/data/`, `public/strokes/` and `public/examples/` (see `docs/DATA_SOURCES.md`) |
| `npm run data:validate` | Validates the generated dataset without downloading anything |
| `npm run dev:admin` | Admin app dev server at http://localhost:5174 (see `docs/ADMIN.md`) |
| `npm run build:admin` | Type-checks and builds the admin app into `dist-admin/` |
| `npm run db:start` | Starts the local Supabase stack (needs Docker) |
| `npm run db:reset` | Recreates the local database from `supabase/migrations/` |
| `npm run db:test` | Runs the SQL (pgTAP) tests on the local database |
| `npm run seo:pages` | After a build, writes a static page per HSK character and word, `sitemap.xml` and `robots.txt` into `dist/` (needs `SITE_URL`; the Deploy workflow runs it) |

## Tech stack

React 19 · TypeScript (strict) · Vite · Tailwind CSS v4 · React Router ·
Hanzi Writer · Supabase (optional sync) · Vitest + Testing Library · oxlint.
Hosted on GitHub Pages.

## Project structure

```
docs/            Architecture, data sources, accounts and screenshots
scripts/dataset/ Script that generates the dataset from the sources
public/          Static files: icons, stroke data and example sentences for HSK
admin/           Admin app (users, roles; separate build)
supabase/        Migrations, tests and Edge Function for accounts and admin
src/
  app/           App shell, routes and navigation
  pages/         One page per app section
  features/      Domain logic and components (practice, srs, progress, dictionary,
                 grammar, sync, ...); logic is plain TypeScript, tested without React
  data/          Generated dataset (HSK 1-5, topic sets, grammar notes)
  lib/           Domain-free utilities (pinyin, dates, storage)
  components/ui/ Shared visual pieces
  i18n/          Interface texts and the t() function
```

How it fits together is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Data and credits

All linguistic data comes from open sources and is generated with a script;
nothing is written by hand or by AI here (CVDICT's Vietnamese was machine
translated and reviewed by its author, see below). Thanks to the people behind them:

- Meanings, readings and traditional forms: [CC-CEDICT](https://cc-cedict.org/wiki/) (CC BY-SA 4.0).
- Vietnamese meanings of HSK words and characters: [CVDICT](https://github.com/ph0ngp/CVDICT) by Phong Phan (CC BY-SA 4.0).
- HSK 2.0 word lists: [clem109/hsk-vocabulary](https://github.com/clem109/hsk-vocabulary) (MIT).
- Radicals and traditional forms of characters: [Unihan](https://www.unicode.org/reports/tr38/) (Unicode License v3).
- Components and etymology: [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) (LGPL 3.0+).
- Stroke order and stroke count: [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) (Arphic Public License).
- Example sentences: [Tatoeba](https://tatoeba.org) (CC BY 2.0 FR).
- Word pictures: [Twemoji](https://github.com/jdecked/twemoji) graphics (CC BY 4.0), chosen by hand for concrete words.
- Word frequency: [wordfreq](https://github.com/rspeer/wordfreq) (data CC BY-SA 4.0).
- Grammar notes are original explanations; the
  [Chinese Grammar Wiki](https://resources.allsetlearning.com/chinese/grammar/)
  is linked as further reading, not copied.

Details on versions and which source owns each field are in
[`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md).

## License

The source code is released under the [MIT License](LICENSE).

The linguistic data is not covered by the MIT License: each data file keeps
the license of its source (see above). In particular, the word and character
data derived from CC-CEDICT, CVDICT and wordfreq is shared under CC BY-SA 4.0, the
example sentences under CC BY 2.0 FR, the stroke data under the Arphic
Public License and the word pictures (Twemoji) under CC BY 4.0.
