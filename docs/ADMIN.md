# Admin area

A separate web app (`admin/`) for managing accounts and, later, content. It is
built apart from the learner app, so none of its code ships to learners, and
its pages carry `noindex`. The interface is in Vietnamese and designed for
desktop.

Roles live in `public.profiles.role`: `user` (default), `teacher` or `admin`.
Only `admin` can use the Users page (change roles, ban, see a read-only study
summary of a user).

## Run it locally

Needs Docker running. The Supabase CLI is a dev dependency, so no global
install is needed.

1. Start the local stack. The first run downloads images and applies every
   migration in `supabase/migrations/`:

   ```bash
   npm run db:start
   npx supabase status       # prints the API URL, keys and the email inbox URL
   ```

2. Create `.env.development.local` (git-ignored) so the apps talk to the local
   stack instead of the hosted project in `.env.development`:

   ```
   VITE_SUPABASE_URL=http://127.0.0.1:54321
   VITE_SUPABASE_PUBLISHABLE_KEY=<anon / publishable key from supabase status>
   ```

3. Start the admin app:

   ```bash
   npm run dev:admin         # http://localhost:5174
   ```

4. Sign in with an email link. Local email never leaves your machine: open the
   inbox (Inbucket/Mailpit, usually http://127.0.0.1:54324; `supabase status`
   shows the port) and click the link. The local `supabase/config.jsonc` already allows redirects to
   `http://localhost:5173` and `http://localhost:5174`. Those `localhost` URLs
   belong only in local config; a real project lists only its own URLs in the
   dashboard (see below).
5. A new account is a `user`, so the admin area refuses it. Make yourself admin
   as described in "First admin" below, using the local database (for example
   Supabase Studio from `supabase status`).

Other commands:

| Command | What it does |
| --- | --- |
| `npm run db:test` | Runs the pgTAP tests in `supabase/tests/` against the local database |
| `npm run db:reset` | Recreates the local database from the migrations |
| `npm run db:stop` | Stops the local stack |
| `npm run build:admin` | Type-checks and builds the admin app into `dist-admin/` |
| `npm run preview:admin` | Serves that build locally on port 5174 |

`supabase/seed.sql` is test scaffolding for the local database only. It
creates a `tests` schema with `security definer` helpers that can create
users. `npx supabase db push` never runs it, and you must never run it against
a real project.

## Put it on a real Supabase project

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push                          # applies supabase/migrations/
npx supabase functions deploy admin-users
```

If the project already has `user_data` and `readings` from the old pasted
`schema.sql` / `readings.sql`, mark those two migrations as applied before the
push, otherwise `db push` fails on the existing policies (error 42710):

```bash
npx supabase migration repair --status applied 20261207000001 20261207000002
npx supabase db push
```

Migration `20261209000001_drop_readings.sql` drops the old private `readings`
table, irreversibly: export any old readings before running `db push`.

`admin-users` is the Edge Function that bans and unbans accounts; it refuses
to ban an admin (demote them first). The service role key is used only inside
the Edge Functions `admin-users`, `ai-fill`, `learner-insight` and
`lecture-ask`; Supabase
provides it to them as `SUPABASE_SERVICE_ROLE_KEY`. Never put that key in a `.env`
file or in browser code. The function is deployed with JWT verification on
(`supabase/config.jsonc`), and it also checks that the caller is an admin.

## AI fill

`ai-fill` is the Edge Function that fills in Vietnamese meanings with an
OpenAI-compatible chat provider. Only teachers and admins can call it. An
admin adds the provider (base URL, model, and the NAME of the key secret) in
the admin UI; the key itself is a Supabase secret.

```bash
npx supabase db push                               # 1. creates the AI tables
npx supabase functions deploy ai-fill
npx supabase functions deploy learner-insight      # weekly study notes for learners
npx supabase functions deploy lecture-ask          # learners' questions inside a lecture
npx supabase secrets set AI_KEY_OPENAI=sk-...      # name must match key_secret
```

The number of AI calls each user may make per day is set on the admin's AI
page ("Giới hạn lượt gọi AI", default 50, 0 turns AI off). The count starts again
at 00:00 UTC (07:00 in Vietnam). The `AI_DAILY_LIMIT` secret is only a fallback
if that setting can't be read.

Each `ai-fill` call counts against the daily limit as soon as it starts and is
given back if it fails on our side or the provider's: missing key, provider
HTTP error, network error, no provider configured. A timeout and an empty or
unreadable reply still count, because the provider may have billed them.

Secret names must match `AI_KEY_[A-Z0-9_]+`. Sample base URLs:

- `https://api.openai.com/v1`
- `https://api.deepseek.com/v1`
- `https://generativelanguage.googleapis.com/v1beta/openai`
- `https://api.groq.com/openai/v1`
- `https://openrouter.ai/api/v1`

The functions only call a base URL on one of these five hosts, over https
(`ALLOWED_PROVIDER_HOSTS` in `supabase/functions/_shared/aiProvider.ts`), and
never follow a redirect. Any other host answers `provider_not_allowed`; adding
a provider means adding its host there and redeploying the functions.

Never put a provider key in a `.env` file, in browser code, or in the admin
UI: the UI only stores the secret's name.

`learner-insight` writes a learner's weekly study note with the same active
provider. It is off until an admin turns on "Nhận xét học tập hằng tuần cho học
viên" in Cấu hình AI › Tính năng cho học viên. Each learner who studied that week costs at most one AI
call per week, and at most 3 attempts a week, failed ones included (then
`429 weekly_limit`); these calls do not count against the daily limit. Only the study
numbers are sent to the provider, never a name, email or user id.

### Asking the AI teacher

`lecture-ask` answers a learner's question about the lecture block on screen,
with the same active provider. It is off until an admin turns on "Học viên hỏi
giảng viên AI trong bài giảng" in Cấu hình AI › Tính năng cho học viên. While it is off, learners see no
button; a signed-out learner sees a link to sign in only while it is on.

- Limits: 10 questions per learner per day and 500 per day for the whole app.
  The day starts at 00:00 in Vietnam. They are constants in
  `supabase/functions/lecture-ask/ask.ts`; the learner app and Cấu hình AI
  state them too.
- These questions do not count against the teachers' daily AI limit.
- The app limit caps the cost, not availability: anyone can create an account,
  and 50 accounts asking 10 questions each use up the day for everybody.
- A provider HTTP error or network error gives the question back. A timeout or
  an unreadable reply counts, since it may have been billed.
- The provider gets the lesson title, the block, the question and at most two
  earlier exchanges about that block, never a name, email or user id. Questions
  and answers are not stored or logged; only the number asked per day is kept.

## Speech voices (Cấu hình AI › Giọng đọc)

Pre-generated speech for lessons, from Azure or ElevenLabs
(`docs/superpowers/specs/2026-12-17-tts-audio-design.md`). With "Dùng giọng đọc
tạo sẵn" on, the learner app plays the files (`src/features/speech/clipPlayer.ts`):
a line without a file is read by the device voice, as before. A slow button plays
the same file at the slow speed, pitch kept, so one file per text is made.
Files played once are kept in the `tts-1` cache for offline use.

- **Âm thanh bài học** counts the clips the app reads in the published content
  (`src/features/tts/clips.ts`: course words, sentences and their tiles,
  dialogues, lectures and listening questions, grammar examples, topic words;
  normal and slow) and how many have a file with the saved voices.
  **Tạo âm thanh còn thiếu** sends them to the `tts` function a few at a time.
- **File names** come from `supabase/functions/tts/clipKey.ts`: a hash of the
  provider, model, voice, speed, language and text. The function works the name
  out itself; a changed text or voice is another file, never a stale one. Each
  clip is `tts-audio/<name>.mp3` with `<name>.json` beside it (ElevenLabs'
  character timings, in ms).
- **Nghe lại và sửa cách đọc** lists the clips of the chosen scope (words with a
  polyphonic character first) to listen to. A wrong one gets a reading to say
  instead (a pinyin such as "zhǎng", or another word), tried with Nghe thử and
  saved in `tts_overrides`. It is made again at once. The fix holds for that
  text everywhere; it is part of the file name only when there is one, so the
  files made before stay valid. The learner app loads the fixes with the
  settings.
- **Speakers** of a lesson dialogue get a female or male voice in the dialogue
  editor (`dialogue.speakers`); unset ones alternate, female first.
- **Deploy:** `npx supabase db push --remote` (`20261222000001_tts_audio_list.sql`
  lets admins list the bucket, `20261223000001_tts_overrides.sql` keeps the
  fixed readings), then `npx supabase functions deploy tts`.

- **Keys:** entered on the page, kept encrypted in Supabase Vault
  (`tts_azure_key`, `tts_elevenlabs_key`). They are write-only: the page shows
  the last 4 characters and the date, and no admin can read a key back. Only
  the `tts` Edge Function reads them, through `tts_key()`, which only the
  service role may call. There is no `supabase secrets set` step.
- **Kiểm tra khoá** lists the provider's Chinese and Vietnamese voices: a wrong
  key or region says so.
- **Nghe thử** reads a short sample in the chosen voice.
- **Monthly limit, Azure only:** each Azure call reserves its characters in
  `tts_usage` first and gives them back when it fails, so two tabs cannot pass
  it. The page shows it only with Azure chosen. ElevenLabs is capped by the
  plan bought there: past it, the page says the quota is used up.
- **ElevenLabs models** are read from its API once there is a key. A key
  without the Models permission gets the usual models listed instead.
- **Kiểm tra quyền** (ElevenLabs) tries each permission the app needs on its
  own: Voices, Models, Text to Speech (one character) and User (the plan, with
  the characters used). The key needs Text to Speech, Voices and Models.
- **Deploy:** `npx supabase db push --remote` for the
  `20261221000001_tts.sql` migration, then `npx supabase functions deploy tts`.

## Import a PDF textbook

In a course, click "Nhập từ PDF", pick the file, review the outline the AI
proposes, tick the lessons you want, then click "Dựng". Lessons are built one
by one and added to the course; save and submit as usual.

- Only PDFs with a text layer work (scans do not). The file never leaves the
  browser; only extracted text is sent to `ai-fill`.
- Cost: 1 AI call for the outline plus 1 per lesson. The sample 146-page
  textbook has 14 lessons, so 15 calls. The default daily limit is 50 calls per
  user, so a large book may need two days or a higher limit (set it in Cấu hình AI › Lượt dùng).
- Outline and lesson calls allow up to 8000 output tokens. For
  `api.deepseek.com` the function turns DeepSeek's thinking mode off, since it
  can use the whole budget and return no answer.
- After two failed lessons in a row the build stops, so no more calls are
  charged. Fix the provider and click "Dựng" again.
- To resume an interrupted import, open the same file again (it is matched by its
  name, size and page count).
- Items that need a look, and the "đã xem" marks you make on them, are kept in
  this browser (localStorage), not in the course. They show in the course
  overview and in the check column; a lesson is "ready" once it has no errors
  and every item is marked.
- Licensing: only import textbooks you have the right to use, and credit the
  source.

## First admin

Nobody can promote themselves, so the first admin is set with SQL. In Supabase
Dashboard → SQL Editor (the user must have signed in once so the profile
exists):

```sql
update public.profiles set role = 'admin' where email = '<email>';
```

After that, roles are changed on the admin Users page. An admin cannot change
their own role.

## Seed the built-in content

The 17 topic sets and the 31 grammar notes that ship with the app can be copied
into the content tables so they are managed from the admin area like any other
content. Run it **once**,
after the first admin exists:

```bash
SUPABASE_URL=https://<project>.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<service role key> \
ADMIN_EMAIL=<admin email> \
npm run content:seed
```

Each item is inserted as published (version 1) with the admin as author, and the
script prints `added topic_set <slug>` or `added grammar <slug>`. Running it
again is safe: items that already exist print `skip <kind> <slug>` and nothing is overwritten or deleted. If an earlier run
stopped half way (a set was created but not published), running it again
completes it and prints `repaired <kind> <slug>`; it only adds the missing rows, and
only for items that came from this seed. The Vietnamese texts (names,
descriptions, grammar titles, explanations and example translations) start
empty; fill them in from the admin area. Until then the learner app shows the
English text.

The service role key bypasses RLS. Set it only in the environment of the
machine running the command, and never commit it.

## Writing content

Teachers write drafts in the admin area and submit them for review. An admin
reviews each draft, then publishes it or sends it back with a note. The note
stays on the editor until the content is submitted again; sending several items
at once (or "AI hoàn thiện khoá") shows the notes and asks to confirm they are
handled, since that AI run does not read them. For a course, "AI đề xuất sửa
theo ghi chú" does: it reads the note with the chosen lessons (about one AI call
each) and proposes single changes, old and new side by side. Nothing is ticked
beforehand, and the ticked ones are saved to the draft. Once
published, the learner app picks the content up the next time it opens and
caches it, so it keeps working offline. Unpublishing a built-in topic set
brings back the app's original version for learners.

In the review queue an admin can have AI read every kind of content (topic
sets, grammar notes, readings, courses) and flag what needs a look. A long
course is read lesson by lesson and can take many AI calls; a run of more
than 30 calls asks first. Each call counts against the daily AI limit. A flagged item can be sent
back with AI's reasons already filled into the note, and the admin can edit it
before sending. AI only flags; nothing is published or sent back without a
click. The labels are kept in this browser only. While it runs, a window lists
every part with what AI checks in it and what it found; hiding the window does
not stop the run, leaving the page does.

Grammar notes work the same way: a note has a title, a sentence pattern, an
explanation and examples. Tatoeba examples keep their id, author and English
text, because the Tatoeba license (CC BY 2.0 FR) requires attribution; a
teacher only adds the Vietnamese translation. Examples a teacher writes
themselves need a Vietnamese translation too. Unpublishing a built-in grammar
note brings back the app's original version.

### Lectures

A lesson can start with a lecture ("Bài giảng" tab in the lesson editor): up to
30 blocks, one phone screen each.

- **Lời giảng**: a short talk (Vietnamese required, at most 600 characters)
  with up to 4 examples. Pinyin is filled in from the hanzi; check it. Each
  example can have its own "lời giảng" (Vietnamese and English, at most 400
  characters each): what it means, how to say it, how to remember it. "Đọc
  theo" lets the learner record the first example, "cách viết" shows its
  strokes (it must be a single hanzi).
- **Câu đố**: a question with its options, optionally hanzi the device reads
  aloud, and an explanation shown after the answer. A wrong one is asked again
  at the end.

The AI teacher reads the talk, then for each example the hanzi, its "lời giảng"
(its meaning when there is none) and the hanzi again slowly. Only Vietnamese
and hanzi are read: a learner who sees the texts in English hears the samples.
Hanzi inside a talk are read by the Chinese voice. Keep pinyin in the examples'
pinyin field: the Vietnamese voice misreads it. To show a sound, use a hanzi
that has it (知 for zh), since a voice cannot read a lone consonant.

"AI soạn bài giảng" drafts the blocks from "Bài này cần giảng gì?". It costs
one AI call and can take up to two minutes (at most 16000 output tokens, so the
provider's model must allow that many); the dialog can be closed meanwhile,
but stay in the course. An existing lecture is replaced only after you agree.
The draft is not saved by itself: read it, fix it, then save. The reviewer
reads the whole lecture on the review page ("Đọc bài giảng"). The AI writes a
"lời giảng" for every example once `ai-fill` is deployed with this version.

A lesson needs new words or a lecture. Where a lesson has both, the lecture is
optional for learners and suggested first, so adding one to a published lesson
does not reopen that lesson for those who finished it. Adding words to a
lecture-only lesson does reopen it: add the new lesson at the end of the
course, not before where learners are. A lesson inserted before them pulls
them back to it and can relock a lesson. To add theory to a running course,
put the lecture inside an existing lesson that has words. A lecture is
finished by reaching its end, whatever the score.

### The intro course

Tick "Khoá nhập môn cho người mới" in the course information. The course then
comes first in the list, "Mới bắt đầu" on a newcomer's Home opens it, and it
has no placement test ("Kiểm tra xếp lớp" goes to the lowest other course).
When it is finished the learner is sent on to a course in progress, else their
class's course, else the lowest one. No other course is locked behind it. Use
one intro course only.

### Readings

A reading is written by pasting its Chinese text, not by typing every word:

1. Type the Chinese title and paste the text (one paragraph per line; a line
   written `Name: speech` becomes a speaker and their sentence), then press
   "Tạo bản nháp". The editor splits the sentences and words and fills in the
   pinyin it is sure of.
2. Check the pinyin of the words the editor flags (outlined in red). A word
   with several possible readings (长 cháng / zhǎng, a lone 儿) shows one
   button per reading; the editor never guesses. Words can be merged with the
   next one or split into single characters, and added to the new words.
3. Write the Vietnamese translation of the title and of every sentence; they
   are required. Vietnamese meanings of words, the English texts and the
   questions' translations are recommended and only show as warnings. The
   dictionary's English meaning appears as a hint in the field, but is never
   saved.
4. Save, then submit for review, like any other content. Published readings
   are what learners see in the app.

"Nhập từ JSON (định dạng cũ)" loads a reading in the old JSON format into
the draft, replacing its whole content after a confirmation. Text taken from
a textbook is copyrighted: use the import only for a private draft and never
submit or publish it.

Switching to the new reading storage drops the old `readings` table. If your
Supabase project still has readings you want to keep, export them to JSON
before running `supabase db push`.

## Class progress

A class page has a Progress section for the teacher: one row per member, with
lessons done per class course, the date of the last new lesson (with a warning
after 7 days without one) and when the member last synced. It is read-only and
comes from the progress each member's app has synced; only the class courses'
progress is returned, nothing else in a member's data.

## Redirect URLs and Google sign-in

The admin app is served from its own address ("your admin URL"), so sign-in
has to allow it:

- Supabase → Authentication → URL Configuration → Redirect URLs: add
  `<your admin URL>/**`. Never add `localhost` URLs to the production
  project; local work uses the local stack, whose `supabase/config.jsonc`
  already allows them.
- Google Cloud → the OAuth client → Authorized JavaScript origins: add your
  admin URL (and `http://localhost:5174` for local work). The redirect URI
  stays `https://<project>.supabase.co/auth/v1/callback`.

Keep the learner app's entries too (see [`ACCOUNTS.md`](ACCOUNTS.md)).

### Hosted settings to check

These live in the Supabase dashboard, not in the repository:

- Authentication → Sign In / Providers → Email: "Confirm email" ON.
- Minimum password length 8 or more.
- MFA for staff (teachers and admins).
- Consider disabling password sign-up if everyone signs in with Google or an
  email link.
- Redirect URLs list only real app and admin URLs, no `localhost`.

## Deploy to Cloudflare Pages

Create a Pages project from the repository with:

| Setting | Value |
| --- | --- |
| Build command | `npm run build:admin` |
| Build output directory | `dist-admin` |
| Environment variable `NODE_VERSION` | `22` |
| Environment variable `VITE_SUPABASE_URL` | your project URL |
| Environment variable `VITE_SUPABASE_PUBLISHABLE_KEY` | your publishable (anon) key |

Both `VITE_` values are public by design. The admin app is a single-page app
with client-side routes. Cloudflare Pages serves `index.html` for unknown
paths as long as there is no `404.html` in the output, so deep links and
reloads work without extra config. Do not add a `404.html`.

## Deploy order

Run `npx supabase db push` (the migrations) before or together with deploying
the learner app. Until then, the learner app's request for published content
fails harmlessly with 404s in the console.

### A course that needs another one first

In the course details, "Phải học xong khoá nào trước?" picks one course the
learner must finish first. The locked course stays in the list with a lock and
a link to the other one. It opens by itself when:

- every required part of the first course is done;
- the learner already studies the locked course;
- the locked course belongs to one of the learner's classes;
- the first course is no longer published.

It guides the learning path and is not security: the check runs in the app.
Reload admin tabs opened before this field existed, as they drop it on saving.

### Releasing lectures and the intro course

Merging (pushing) to `main` deploys the learner app by itself
(`.github/workflows/deploy.yml`), and a Cloudflare Pages project connected to
the repo builds the admin app too. So do steps 1 to 3 from the branch
**before merging**, and merge for step 4. Everyone must reload any open admin
tab before writing or reviewing a lecture: old admin code silently drops
lectures, or the examples' "lời giảng", when it saves, and shows no change when
reviewing.

In this order:

1. `npx supabase db push`: `20261220000001_course_lecture.sql` and
   `20261220000002_lecture_ask.sql`.
2. Deploy `lecture-ask`, `ai-fill` (lecture drafts and the review of lectures)
   and `learner-insight` (its request reader moved to `_shared/`).
3. Check `lecture-ask` signed out: `{"peek": true}` must answer 200, and a
   question must answer 401.

   ```bash
   URL=https://<project>.supabase.co/functions/v1/lecture-ask
   curl -i "$URL" -H "apikey: <publishable key>" -H 'Content-Type: application/json' \
     -d '{"peek":true}'
   curl -i "$URL" -H "apikey: <publishable key>" -H 'Content-Type: application/json' \
     -d '{"language":"vi","lesson":"x","block":"x","question":"x","history":[]}'
   ```
4. Merge to `main`: the learner app and the admin app deploy.
5. Only then publish the intro course. An older app ignores lectures and would
   show it as an empty course. A teacher should read every lesson and listen to
   it on a phone first.
6. Turn on "Học viên hỏi giảng viên AI trong bài giảng" when you want it.

## Security notes

- Permissions are enforced by row level security and SQL functions in the
  database, not by hiding the admin address or by the admin UI. Anyone can
  open the admin URL; without the `admin` role the database refuses the data.
- A banned teacher loses staff rights at once: `is_teacher_or_admin()` checks
  the ban on every call. Signing the account out still waits for its current
  access token to expire (1 hour at most), so the learner app keeps working
  until then. Admins cannot be banned; demote them first.
- A teacher can save and submit only drafts they wrote; admins can edit any.
- The service role key exists only inside the `admin-users`, `ai-fill`,
  `learner-insight` and `lecture-ask` Edge Functions.

## Deleting drafts

A draft that was never published can be deleted from its editor ("Thêm thao tác" menu, then "Xoá bản nháp"). Only the author or an admin can do it, and the slug must be typed back to confirm. Content that was ever published cannot be deleted; use "Gỡ xuất bản" instead.
