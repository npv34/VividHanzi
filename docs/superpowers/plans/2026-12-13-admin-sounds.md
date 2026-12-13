# Admin-Uploaded Answer Sounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins upload the right/wrong/finish sounds in the admin app. The learner app plays those files and falls back to the synthesized sounds.

**Architecture:**
- **Storage:** a public Supabase Storage bucket `app-sounds` holds the files, and a one-row table `app_sounds` holds each sound's path. Only admins write either; anyone reads.
- **Admin:** a new page uploads and resets the files.
- **Learner app:** in the background it fetches the paths, keeps the files in Cache Storage, and hands the bytes to `sounds.ts`. `sounds.ts` decodes and plays them, or uses the synthesized sound.

**Tech Stack:** Supabase (Postgres RLS, Storage, pgTAP), React 19, TypeScript, Web Audio, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-admin-sounds-design.md`

## Global Constraints

- **Bucket:** `app-sounds`, public, `file_size_limit = 204800`. Allowed MIME types: `audio/mpeg`, `audio/mp4`, `audio/x-m4a`, `audio/aac`, `audio/wav`, `audio/x-wav`.
- **Accepted files:** extensions `.mp3`, `.m4a`, `.aac` and `.wav` only, checked by extension and not by `File.type`. At most 204800 bytes and at most 3 seconds long. The upload sends a `contentType` taken from the extension: `.mp3` → `audio/mpeg`, `.m4a` → `audio/mp4`, `.aac` → `audio/aac`, `.wav` → `audio/wav`.
- **File names:** `<kind>-<Date.now()>.<ext>`, where kind is one of `correct`, `wrong`, `finish`.
- **Table:** `public.app_sounds`, one row with `id boolean primary key default true check (id)`. Columns `correct`, `wrong` and `finish` are text and nullable; `updated_at` is `timestamptz`.
  - Anyone can read it, `anon` included. Only `public.is_admin()` can update it.
  - Nobody can insert or delete rows.
- **Learner app:**
  - Cache Storage name `vividhanzi-sounds`; localStorage key `hanzivocab.appSounds`.
  - Public URL: `{VITE_SUPABASE_URL}/storage/v1/object/public/app-sounds/{path}`.
  - Sound bytes never block start-up, and any failure falls back to the synthesized sound.
- **Admin texts are Vietnamese,** in `admin/src/text.ts`:
  - `navSounds`: 'Âm thanh'
  - `soundsTitle`: 'Âm thanh'
  - `soundsIntro`: 'Âm phát khi học viên trả lời và khi xong bài. Chưa tải lên thì dùng âm mặc định.'
  - `soundCorrect`: 'Đúng'
  - `soundWrong`: 'Sai'
  - `soundFinish`: 'Xong bài'
  - `soundPlay`: 'Nghe thử'
  - `soundUpload`: 'Tải lên'
  - `soundReset`: 'Dùng âm mặc định'
  - `soundDefault`: 'Đang dùng âm mặc định'
  - `soundCustom`: 'Đang dùng file đã tải lên'
  - `soundSaved`: 'Đã lưu âm mới'
  - `soundResetDone`: 'Đã quay về âm mặc định'
  - `soundBadType`: 'Chỉ nhận file mp3, m4a, aac hoặc wav.'
  - `soundTooBig`: 'File quá 200 KB.'
  - `soundTooLong`: 'Âm dài quá 3 giây.'
  - `soundUnreadable`: 'Không đọc được file âm thanh này.'
  - `soundFailed`: 'Không lưu được, thử lại.'
- **House style:** single quotes, no semicolons, never `prettier --write`. `npm run check` passes with lint at 0 warnings.
- **Deployment order:** the migration goes to the real project with `npx supabase db push --remote --yes` before the merge to `main`. This is done by the controller after asking the owner, not by a task.

## Review Focus

1. **The admin uploads a file but the row update fails** (for example the session expired). The uploaded file is removed again, the old sound stays, and the admin sees `soundFailed`. Owner: Task 2.
2. **Offline after one online open.** The learner still hears the uploaded sound, read from Cache Storage with the paths from localStorage. Owner: Task 3.
3. **The admin replaces a sound.** On the next open the old file is dropped from the cache and the new one plays once downloaded, with no stale sound after that. Owner: Task 3.
4. **A cached file that cannot be decoded** (corrupt, or an unsupported codec on that phone). The synthesized sound plays, and the failure is not retried on every answer. Owner: Task 3.
5. **A non-admin teacher opens `/sounds`.** They get the same not-allowed handling as `/ai`, and RLS refuses writes anyway. Owner: Tasks 1 and 2.

---

### Task 1: Bucket and table migration

**Files:**
- Create: `supabase/migrations/20261216000001_app_sounds.sql`
- Test: `supabase/tests/app_sounds.test.sql`, in the style of `ai_settings.test.sql`

- [ ] **Step 1: Write `app_sounds.test.sql`.** Use pgTAP, plan the count, and use `tests.create_user` and `tests.authenticate_as` as the existing tests do.

  | Who | Check |
  |---|---|
  | admin | the default row has `correct`, `wrong` and `finish` all null |
  | admin | can update `correct` to `'correct-1.mp3'` |
  | admin | delete fails with `42501` |
  | teacher | reads the row |
  | teacher | an update changes 0 rows |
  | anon | reads the row |
  | — | bucket `app-sounds` exists with `public = true` and `file_size_limit = 204800` |
  | teacher | an insert into `storage.objects` with `bucket_id = 'app-sounds'` fails |
  | admin | an insert into `storage.objects` with `bucket_id = 'app-sounds'` succeeds |

- [ ] **Step 2: Run it.** `npm run db:test`, which needs the local Supabase via Docker. Expected: FAIL, because the table is missing.

  If Docker or the local Supabase is unavailable, note it in the report. Step 4 then becomes reading the migration against the test by eye, and the real check happens at the controller's remote push.

- [ ] **Step 3: Write the migration.** It covers:
  - the table, RLS and grants, with the same shape as `ai_settings`;
  - an `updated_at` trigger, or a set in the update policy; your choice;
  - `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)`, using the values in Global Constraints;
  - insert, update and delete policies on `storage.objects` for `bucket_id = 'app-sounds' and public.is_admin()`;
  - comments in Vietnamese, like the other migrations.

- [ ] **Step 4: Run it.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `Sounds: app-sounds bucket and app_sounds settings row`.

### Task 2: Admin "Âm thanh" page

**Files:**
- Create: `admin/src/sounds/soundsApi.ts` with test `soundsApi.test.ts`
- Create: `admin/src/sounds/checkSoundFile.ts` with test `checkSoundFile.test.ts`
- Create: `admin/src/sounds/SoundsPage.tsx` with test `SoundsPage.test.tsx`
- Modify:
  - `admin/src/AdminRoutes.tsx`: route `sounds` inside `RequireAdmin`, after `ai`;
  - `admin/src/layout/AdminLayout.tsx`: a `NavLink` to `/sounds` after `/ai`;
  - `admin/src/text.ts`: the strings in Global Constraints;
  - `admin/src/test/fakeSupabase.ts`: add `storage.from(bucket)` with `upload`, `remove` and `getPublicUrl`, and record the calls. `upload` and `remove` can be made to fail through options. Also add `from(t).update().eq()` if it is missing.

**Interfaces:**
- Consumes: Task 1's table and bucket names.
- Consumes: `playSound(kind)` from `src/features/sounds/sounds.ts`, to preview the default.
- Produces:

```ts
export type SoundKind = 'correct' | 'wrong' | 'finish'        // import from src/features/sounds/sounds.ts
export type AppSounds = Record<SoundKind, string | null>
export async function getAppSounds(client: SupabaseClient): Promise<AppSounds>
export async function uploadSound(client: SupabaseClient, kind: SoundKind, file: File, previous: string | null, now?: () => number): Promise<string>
export async function resetSound(client: SupabaseClient, kind: SoundKind, previous: string | null): Promise<void>
export function soundPublicUrl(client: SupabaseClient, path: string): string
export type SoundCheck = { ok: true; contentType: string; ext: string } | { ok: false; reason: 'type' | 'size' | 'length' | 'decode' }
export async function checkSoundFile(file: File, measureSeconds: (file: File) => Promise<number>): Promise<SoundCheck>
```

`uploadSound` runs three steps in order:
1. upload to `<kind>-<now()>.<ext>` with the `contentType`;
2. update the row column;
3. remove `previous`, ignoring any error.

If step 2 fails, it removes the new file, then throws `toAdminApiError`. `resetSound` sets the column to null and then removes `previous`, ignoring errors. The default `measureSeconds` decodes with `new AudioContext().decodeAudioData(...)`, reads `duration`, and closes the context.

- [ ] **Step 1: Write the failing tests.**
  - `checkSoundFile.test.ts`:
    - `.ogg` → type;
    - 204801 bytes → size;
    - 3.2 s → length;
    - a measure that rejects → decode;
    - an `.MP3` named in upper case with `type: ''` → ok, `audio/mpeg`;
    - a `.wav` → `audio/wav`.
  - `soundsApi.test.ts`:
    - `uploads under a new name, saves the column, then removes the previous file`;
    - `removes the new file and throws when saving the column fails`;
    - `ignores a failure to remove the previous file`;
    - `resetSound clears the column and removes the file`;
    - `getAppSounds maps the row`.
  - `SoundsPage.test.tsx`, with the fake client:
    - `shows three rows with default/custom status`;
    - `rejects an .ogg with soundBadType and uploads nothing`;
    - `uploads a valid file, shows soundSaved and the custom status`;
    - `Dùng âm mặc định resets and shows soundResetDone`;
    - `a failed save shows soundFailed`;
    - `Nghe thử plays the default through playSound when no file` (mock `playSound`).
  - Routes test: a teacher at `/sounds` gets the same refusal as at `/ai`.

- [ ] **Step 2: Run them.** `npx vitest run admin/src/sounds admin/src/App.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement everything above.** Previewing an uploaded file uses `new Audio(soundPublicUrl(...)).play()`.

- [ ] **Step 4: Run them, then the full check.** Run the same command, then `npm run check`. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `Admin: Sounds page to upload or reset the right/wrong/finish sounds`.

### Task 3: The learner app plays the uploaded files

**Files:**
- Create: `src/features/sounds/soundFiles.ts` with test `soundFiles.test.ts`
- Modify: `src/features/sounds/sounds.ts` and its test
- Modify: `src/main.tsx`: start `syncSoundFiles` in the background, after the service worker registers, when `getSupabaseConfig()` returns a config.

**Interfaces:**
- Consumes: `SoundKind`.
- Produces:

```ts
// sounds.ts
export function setSoundFiles(files: Partial<Record<SoundKind, ArrayBuffer>>): void   // replaces the set; clears decoded buffers and failures
// soundFiles.ts
export type SoundPaths = Partial<Record<SoundKind, string>>
export async function fetchSoundPaths(config: SupabaseConfig, fetchFn: typeof fetch): Promise<SoundPaths>
export function soundFileUrl(config: SupabaseConfig, path: string): string
export async function syncSoundFiles(deps: { config: SupabaseConfig; fetchFn: typeof fetch; storage: Storage; cacheStorage?: CacheStorage; apply: (files: Partial<Record<SoundKind, ArrayBuffer>>) => void }): Promise<void>
```

**`syncSoundFiles` behaviour:**
1. **Read the paths.** Try `fetchSoundPaths`; on success, save them to `hanzivocab.appSounds`. On failure, use the saved paths, or `{}`.
2. **Get the bytes.** For each path, read from cache `vividhanzi-sounds` by its URL. On a miss, fetch it, and keep it only if `ok`.
3. **Clean up.** Delete cache entries whose URL is not among the current paths.
4. **Hand over.** Call `apply` with the bytes it got.
5. **Never throw.** Each sound is independent: one failing sound does not drop the others.

**`sounds.ts` changes.** `playSound` still makes and resumes the context synchronously, and still waits for the voice. Then:
- if a file exists for the kind, use its decoded `AudioBuffer`. Decode once on first use with `decodeAudioData(bytes.slice(0))`, then cache the buffer;
- play the buffer through a `GainNode` at gain 0.8;
- if decoding fails, remember the failure for that kind, play the synthesized sound now, and never try that kind again until the next `setSoundFiles`;
- without a file, play the synthesized sound as today.

- [ ] **Step 1: Write the failing tests.**
  - `soundFiles.test.ts`, with a fake fetch and a fake `CacheStorage` over a Map:
    - `fetches paths, downloads, caches and applies each file`;
    - `offline: uses saved paths and cached files`;
    - `a changed path drops the old cached file and applies the new one`;
    - `a 404 for one file still applies the others`;
    - `never throws when everything fails` (it applies `{}`);
    - `soundFileUrl builds the public URL`.
  - `sounds.test.ts`, extending the fake context with `decodeAudioData` and `createBufferSource`:
    - `plays an uploaded file instead of the synthesized notes`;
    - `decodes once for repeated plays`;
    - `a file that fails to decode falls back to the synthesized sound and is not decoded again`;
    - `setSoundFiles({}) returns to the synthesized sound`.

- [ ] **Step 2: Run them.** `npx vitest run src/features/sounds`. Expected: FAIL.

- [ ] **Step 3: Implement the module and the changes, and wire `main.tsx`:**
  `void syncSoundFiles({ config, fetchFn: fetch, storage: localStorage, cacheStorage: globalThis.caches, apply: setSoundFiles })`

- [ ] **Step 4: Run them, then the full check.** Run the same command, then `npm run check`. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `Sounds: play the admin's uploaded files, kept for offline; synthesized fallback`.
