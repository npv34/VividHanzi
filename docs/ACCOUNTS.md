# Accounts and sync

Accounts are optional. Signed out, everything stays in localStorage as
before. Signed in (Google or an email link, from Profile), the user's data is
kept in sync across devices.

## Where the data lives

Supabase, in the `user_data` table (created by the migrations in `supabase/migrations/`): one row per user
holding the same JSON the app keeps in localStorage (progress, My Studies,
custom sets and settings) plus an `updated_at`. The table policies only let
each user read and write their own row, so the project URL and publishable key
can ship to the browser (`.env.production` and `.env.development`). Without a
key there are no accounts and the Profile card is hidden. Tests never have a
project configured.

`@supabase/supabase-js` is loaded with `import()` only when a project is
configured, so it is a separate chunk that signed-out users only download if
accounts are enabled.

## How syncing works

Code: `features/account/AccountProvider.tsx` and `features/sync/`.

- The data Providers save through an observed storage (`observeStorage`).
  Every real change is marked as pending and uploaded a few seconds later,
  batched.
- On sign-in, when returning to the app and when coming back online,
  `syncUserData` runs. `planSync` compares the cloud `updated_at` with the last
  one seen on this device and decides whether to push, pull, merge or do
  nothing.
- Downloaded data is normalized (`normalizeSnapshot`) so the Providers' first
  save doesn't look like a new change (jsonb reorders keys).
- When a sync changes what is stored, the data Providers are remounted (a new
  `key`) to load it.

## Merging

`merge.ts` runs only when both sides changed, or when data learnt signed out
meets the account for the first time:

- each character or word keeps the version reviewed most recently;
- each day keeps the record with the most answers (never added up);
- study sets and custom sets are joined; a custom set on both sides keeps the
  one edited most recently;
- settings from the current device win, except the language being studied: a side that has
  not chosen never erases it, and on sign-in the account's is used while the learner is asked
  which one to keep (`languages/accountLanguage.ts`, on this device only);
- deleting progress (Settings → Your data) leaves its date in `resetAt`. A copy
  that does not carry that date loses what is older than it, so the progress
  does not come back; what was studied later stays. Activity is kept by whole
  days: that copy keeps the day of the deletion only if it studied after it.
  When signed-out data joins an account nothing is dropped on either side.
  Limits: a device still running an app version from before `resetAt` drops
  the date when it uploads, so old progress can return until it updates, and
  the dates compared come from the devices' clocks.

Known limitation: a set removed on one device comes back if another device
still had it and both changed before syncing.

## Signing out and switching accounts

Data belongs to the account (devices can be shared, e.g. at the centre):

- Signing out uploads anything pending (syncing once more if a change came in
  meanwhile), then clears the learning data (`SYNCED_KEYS`) from the browser,
  signs out and reloads the page, so the next person starts clean and nothing
  old stays in memory. If the upload fails (offline), the user stays signed in
  and nothing is cleared.
- Any tab that sees the account change (signed out in another tab, or another
  account) reloads, so its in-memory data can't be written back.
- Signing in on a browser that holds another account's data (switching
  without signing out) replaces it with this account's copy, or
  starts empty if the account has none yet. It is never merged.
  The swap happens in one go without waiting on the network; the upload
  comes with the next sync, after the app reloaded the new account's data.
  The previous account's unsynced changes are kept aside under
  `hanzivocab.pending.<userId>` and merged back the next time it signs in on
  this browser. These keys are not removed on sign-out (they are someone's
  only copy) and have no expiry.
- What was learnt signed out (no account yet on this browser) is still merged
  into the first account that signs in.

The localStorage keys (`hanzivocab.*`, plus `hanzivocab.sync` for the sync
state) keep the app's old name on purpose, so saved progress survives.

## Readings

Readings (`/readings`) are texts split into words with pinyin, meanings and
sentence translations, read Du Chinese style. They are written by teachers and
published from the admin (see [`ADMIN.md`](ADMIN.md)), so everyone can read
them, signed in or not. They are cached with the rest of the published content,
so they also open offline.

## Asking the AI teacher

Inside a lecture, a signed-in learner can ask about the block on screen, if an
admin turned the feature on (see [`ADMIN.md`](ADMIN.md#asking-the-ai-teacher)).
It needs an account because of the limit of 10 questions a day. Signed out, the
button is a link to Profile. The question, the block and up to two earlier
exchanges go through the `lecture-ask` Edge Function to the AI provider,
without name, email or user id. They are not stored: the panel is empty again
on the next block. Supabase keeps only how many questions each account asked
per day (`lecture_ask_usage`, readable by the server alone, deleted with the
account).

## Setup (one time)

1. Create the tables: link the project and apply the migrations with
   `npx supabase link --project-ref <ref>` and `npx supabase db push`
   (details in [`ADMIN.md`](ADMIN.md)). Never run `supabase/seed.sql` on a real
   project; it is only for the local test database. If the project already has
   `user_data` / `readings` from the old `schema.sql` / `readings.sql`, run
   `npx supabase migration repair --status applied 20261207000001 20261207000002`
   before `npx supabase db push`.
2. Supabase → Authentication → Sign In / Providers → Google: client ID and
   secret from Google Cloud. The secret lives only in Supabase.
3. Google Cloud OAuth client: authorized JavaScript origins your app URL (the
   origin only, no path), your admin URL if you deploy the admin area, and
   `http://localhost:5173`; redirect URI
   `https://<project>.supabase.co/auth/v1/callback`.
4. Supabase → Authentication → URL Configuration: site URL your app URL;
   redirect URLs `<your app URL>/**` and `<your admin URL>/**` (if used).
   `localhost` URLs belong only in the local `supabase/config.jsonc`, never in
   the production project.
5. Check the hosted settings listed in
   [`ADMIN.md`](ADMIN.md#hosted-settings-to-check): Confirm email ON, minimum
   password length 8 or more, MFA for staff, and consider disabling password
   sign-up.
