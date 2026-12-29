# Omni

A strength-training planner and log that adapts to you. It runs in the browser, installs to the iPhone home screen and works with no signal.

## Put it on your iPhone

1. In the GitHub repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. When the "Test and publish" run finishes, it shows the app's address.
3. Open that address in Safari on the iPhone, tap **Share**, then **Add to Home Screen**.
4. Always open Omni from its icon. Safari and the installed app keep separate data.

## Turn on login and sync

Until this is done, everything stays on the phone.

1. Create a free project at supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql` and run it.
3. Under **Authentication > Users**, add yourself with an email and password. Then turn off new sign-ups in the Authentication settings.
4. Under **Authentication > URL Configuration**, set the site URL to the app's address, so password reset links work.
5. In the GitHub repository, open **Settings > Secrets and variables > Actions > Variables** and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
6. Run "Test and publish" again. In Omni, go to **More > Account and sync** and log in.

The publishable key is meant to be public. Never add the secret key or the database password to this repository.

## Work on it

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Run locally |
| `npm test` | Training engine, app logic, sync and a simulated six-week block |
| `npm run test:rules` | Check that accounts can't see each other's data (needs PostgreSQL) |
| `npm run build` then `npm run test:browser` | Full first-use journey on a phone-sized screen, including offline (needs Playwright) |

- `src/engine/` is the training engine. It has no screens or network code. Every tunable number is in `src/engine/config.ts`.
- `scripts/tags.txt` holds the hand-made movement and joint tags. `npm run library` rebuilds the exercise library.
- `docs/SPEC.md` explains the rules and the research behind them.

## Limits

Omni does not diagnose injuries and is not medical advice. A physiotherapist should review its injury rules before anyone but the owner uses it.

## Credits

Exercise text: [Free Exercise DB](https://github.com/yuhonas/free-exercise-db), public domain. Its photos are not used. Typeface: Instrument Sans, SIL Open Font License.
