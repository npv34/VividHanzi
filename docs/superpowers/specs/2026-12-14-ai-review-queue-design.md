# AI review for every kind in the review queue — Design

## Intent

The admin review queue ("Chờ duyệt") holds many items, and reading each one in full takes too long. AI already reads
grammar notes in the queue and labels each one "AI thấy ổn" or "Nên xem lại". This feature extends that to every
content kind (course, topic set, reading, grammar), so the admin reads closely only what AI flags. For a flagged
item, the admin sends it back to the teacher with AI's reasons already written in the note.

The owner cannot judge Chinese pronunciation by ear and depends on AI to catch errors. Learners see published content at
once, so **a person always publishes**.

## Goals

- One "AI soát" button in the review queue reviews every pending row of every kind shown, in batches, with progress and
  Stop. This is the same flow as today, widened.
- Each row gets one label: "AI thấy ổn", "Nên xem lại" with reasons, or "Chưa soát".
- A flagged row has a **"Trả lại"** action. It opens a dialog whose note is pre-filled with AI's reasons, one per line.
  The admin edits the note and sends it through the existing `request_changes`.
- The review page of a flagged item (`/content/:id/review`) pre-fills its "request changes" note the same way.
- "Chọn các mục AI thấy ổn" and bulk "Duyệt và xuất bản" keep working, now across all kinds.

## Non-goals

- AI publishes, sends back or edits anything by itself.
- Fixes suggested or applied by AI.
- Review results stored in the database, shared between admins, or run automatically on submit. This is the upgrade
  path if a second admin joins.
- The class membership "Chờ duyệt" (learners waiting to join a class).

## Anti-goals (a failure even if it works)

- **"AI thấy ổn" on content AI did not fully read.** No silent truncation. Content too long for one call is split. If
  any part of a row was not reviewed, the row is not "ok": it stays "Chưa soát", or shows "Nên xem lại" with the reason
  that part could not be reviewed.
- **A label that outlives the draft it describes.** Labels are keyed by `id` + `updatedAt`, as today.
- **A note sent without the admin seeing it.** "Trả lại" always shows the note for editing first.
- Breaking the existing grammar review, or losing labels already saved in the browser.

## Constraints

- Static SPA. AI calls go through the `ai-fill` edge function, which keeps the provider key server-side and applies the
  provider host allow-list. Admins only, as today.
- Each AI call is one charge. Batches must stay well inside the reply's `max_tokens` (`IMPORT_MAX_TOKENS`).
- Request parsing on the server validates and size-limits every field (trust boundary). The pattern to follow is
  `supabase/functions/ai-fill/grammarReview.ts`.
- Pure, Vitest-tested modules. No `prettier --write`.
- UI text is Vietnamese, in `admin/src/text.ts`.

## Approaches

1. **Widen the existing client-driven review to every kind (chosen).** Batches run from the list page, labels are kept
   in `localStorage`, and the server gets one new request kind. Smallest change, and it reuses the flow that already
   works for grammar. Its limit: labels live in one browser.
2. Same, but results stored in the database and possibly run on submit. All admins share labels, but it needs a
   migration and server-side runs, roughly twice the work, and spends AI calls on items nobody has opened yet. Not
   needed while there is one reviewer.
3. An "AI soát" button on each item's review page only. Smallest of all, but the admin still opens every item, so it
   does not solve the volume problem.

The owner picked 1.

## Decided

- AI flags only. A flagged item goes back to its teacher with AI's reasons pre-filled. The admin edits them before
  sending. *(owner)*
- Approach 1. *(owner)*
- The existing `localStorage` key and `StoredReview` shape stay, so grammar labels already saved survive. Content ids are
  unique across kinds, so one store serves all. *(Claude's call)*
- **Review units.** A row is split into units that each fit one call. The row is "ok" only if every unit came back ok.
  Otherwise it is flagged, with the issues of all its units. *(Claude's call)*
  - grammar note: one unit, as today;
  - topic set: one unit (name, description, every word with the teacher's Vietnamese meaning);
  - reading: one unit, or several runs of paragraphs if long (title, sentences with pinyin and translation, questions,
    vocabulary);
  - course: one unit per lesson (title, words with meanings, example sentences with blank, dialogue, questions with
    options and answer).
- **Issue text.** A course issue starts with its lesson's title, e.g. "Bài 3 · …". A row keeps at most about 10 issues,
  so the note stays readable.
- **What AI checks**, per kind, beyond what the editor's validation already blocks:
  - correct pinyin and tones;
  - Vietnamese translations and meanings that match the Chinese;
  - natural, grammatical Chinese;
  - questions whose marked answer is actually right;
  - anything misleading for a beginner.

  Small typos and different-but-correct wording are not issues, the same rule as the grammar prompt.
- **Cost guard.** The button shows the number of AI calls a run will make, e.g. "AI soát 12 mục (~45 lượt AI)". A run of
  more than **30 calls** asks for confirmation first. Stop is always available and keeps what finished. *(owner)*
- **Resubmitted drafts are reviewed whole again**, not only what changed: simpler, and "ok" always means AI read the
  current draft. *(Claude's call)*
- **Grammar notes over today's limits** (explanation > 4000 chars, > 8 examples) are no longer cut silently: such a note
  is labelled "Nên xem lại" with "Ghi chú quá dài, AI không đọc hết". `labelFor` checks the current draft's size, so an
  "ok" already saved for an over-long note (same `updatedAt`) is not shown as ok; other saved labels survive.
  *(Claude's call)*
- **Pre-filled note format:** "AI soát thấy:" then one "- " line per issue.

## Left to the builder

- Wire format: one new request kind (e.g. `content_review` with typed units), or one per kind. Unit field names and
  per-field limits.
- Exact unit size and batch size per kind, chosen so a batch fits `max_tokens` with room to spare.
- How a row whose units straddle batches is assembled, and what a Stop or error in the middle of a row leaves (it must
  not leave "ok").
- How topic-set words are sent. The item id holds the Chinese (`word:你好`). Adding the dictionary pinyin is optional.
- The "Trả lại" dialog: reuse `components/Dialog`, and the conflict handling the bulk publish dialog already has.
- Tests: server parsing, prompt building and reply parsing per kind; client unit splitting and row aggregation; list
  page labels and the "Trả lại" dialog; the review page pre-fill.
- Docs: a short note in `docs/ADMIN.md` under the review section.
