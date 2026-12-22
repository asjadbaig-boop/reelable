# AI Reel Maker

**Status on 2026-12-22: Phases 0 to 3 are built and work on this Mac from the command line.** One command turns a raw phone video into a finished "New arrival" reel. There is no web page, login, database or online storage yet: those are Phases 4 and 5. Phase 4 starts only after the owner says "go ahead".

## Start here

**Make a reel in five steps**

1. Put the raw video in `/test-clips`. Use the original phone file, not one sent through WhatsApp.
2. Put the shop's files in `/test-assets` (see the table below).
3. Check that `.env.local` has the three keys and `MOCK_AI=false`.
4. Run, for a Hindi speaker (leave out `--language hindi` for an Odia speaker):
   ```
   npm run reel -- "test-clips/my video.mp4" --name shop1 --language hindi --photo my-photo
   ```
5. Watch `/out/shop1/reel.mp4`. Correct words in `/out/shop1/words.txt`, then run `npm run rerender -- shop1`. That is free.

**Where files go** (none of these folders are in Git)

| What | Where | Notes |
| --- | --- | --- |
| Raw videos | `/test-clips` | Put quotes around names with spaces |
| Logo | `/test-assets/logo` | The first PNG, JPG or WebP by name is used. The brand colour comes from its background |
| Product photos | `/test-assets/products` | Up to 6. A plain background is cut out. `--photo name` picks one, otherwise all are used |
| Music | `/test-assets/music` | Used only with a `.txt` licence note of the same name next to it |
| Price and offer | `/test-assets/brand.json` | See below |
| Finished reels | `/out/<name>` | Made by the program |

`brand.json` looks like this. An empty field is hidden. Text is shown exactly as typed, and nothing else is ever claimed:

```json
{ "businessName": "", "price": "₹3,000", "offer": "Buy 1 Get 1 Free", "phone": "" }
```

The videos, `/test-assets`, `/out` and `.env.local` exist only on this Mac. **GitHub is not a backup of them.**

## 1. What it is and who it is for

A mobile-first web app. A shop owner (first target: cloth sellers in India) supplies a raw phone video of themselves talking, a few product photos, a logo and a business name. The app returns a finished 9:16 reel (1080x1920 MP4) with pauses removed, captions, text graphics, photos, logo, music and an end card.

For the MVP the app's owner is the only user. They visit clients, upload from their phone and show the result.

## 2. Architecture and data flow

**Today:** everything runs on the Mac. Files are read from `/test-clips` and `/test-assets`, small copies go to Sarvam, Gemini and Claude, and the result is written to `/out`.

**Planned for Phases 4 and 5:**

```
Phone / laptop browser ---- video, photos (signed URLs) ----+
        |                                                   |
        v                                                   v
Next.js web app  ------>  Supabase                    Cloudflare R2
(local, then Vercel)      (login, data, job queue)    (all files)
                                ^                           ^
                                |                           |
                          Worker on the Mac ----------------+
                          FFmpeg, Remotion
                                |
                                v
                          Sarvam, Gemini, Claude
```

1. The browser uploads files straight to R2 with short-lived signed URLs.
2. The web app creates a job row in Supabase.
3. The worker claims the job, processes it, and uploads the result to R2.
4. The browser shows progress and then the finished reel.

The web app never processes video. The worker makes only outgoing connections, so no tunnel is needed. The Mac must be on, awake and online.

## 3. Folder structure

```
/worker/src             the video pipeline and all commands
/worker/remotion        what is drawn on the video: template, captions, fonts, colours, movements
/worker/remotion/parts  reusable animated parts: hook title, price tag, offer badge, end card ...
/worker/test            automatic tests
/worker/assets/models   two small local models: voice detector, face detector
/worker/assets/music    empty, planned for music in Phase 4
/shared                 edit plan form (plan.ts) and API prices (prices.ts)
/web                    empty, for the Next.js app in Phase 4
/supabase/migrations    empty, for the database in Phase 4
/test-clips             raw videos (not in Git)
/test-assets            logo, products, music, brand.json (not in Git)
/out                    finished reels; /out/cache holds paid AI answers (not in Git)
PROJECT.md  CLAUDE.md  .env.example  .gitignore
```

One repository using npm workspaces. One `.env.local` in the root is used by the worker, and later by the web app too.

## 4. Pages (planned, Phase 4)

| Page | What it does |
| --- | --- |
| `/login` | Email and password. No sign-up. Every other page needs login |
| `/` | Editor online/offline, "Make new reel", recent reels, Retry for failed ones |
| `/new` | Business, video (MP4/MOV, max 3 min and 500 MB), 0-6 photos, price, offer, language, captions, style, music |
| `/reels/[id]` | Progress, then player, before/after, share, download, fix and re-render, closed "Details" with time and cost |
| `/businesses` | Name, logo, brand colour, phone/WhatsApp, address, default language |

Designed for a 390 px wide phone first. Large buttons, simple words, light theme, one accent colour.

## 5. Database (planned, Phase 4)

Row level security on every table.

- `businesses`: id, owner_id, name, logo_key, brand_color, phone, address, default_language, created_at
- `reels`: id, owner_id, business_id, status, progress, raw_video_key, photo_keys, price, offer, language, caption_script, style, music_on, transcript, analysis, edit_plan, output_key, thumbnail_key, error_message, attempts, created_at, updated_at
  - extra columns: `cut_video_key` (re-render needs it after raw footage is deleted), `cut_list` (which parts were kept), `music_track`, `claimed_at` (to detect stuck jobs), `job_type` (`full` or `rerender`)
- `cost_logs`: id, reel_id, service, units, estimated_cost_inr, created_at
- `worker_status`: id, last_seen_at

Statuses: `uploading, queued, preparing, transcribing, analysing, planning, rendering, done, failed`.

The worker claims jobs with a SQL function (`FOR UPDATE SKIP LOCKED`), sends a heartbeat every 15 seconds, runs one job at a time and resets stuck jobs. Maximum 3 attempts.

## 6. Pipeline

This is what `npm run reel` does, in order. "Paid" steps use an outside service; all others run free on the Mac.

| Step | What happens | Who does it |
| --- | --- | --- |
| 1. Prepare | Turn upright, 30 fps, normal colours, take out the sound | FFmpeg |
| 2. Find speech | Voice detector and measured room noise | Silero (local) |
| 3. Words | Every word with its time, from the original sound | **Sarvam** (paid) |
| 4. Languages | Language and letters of each word | **Gemini** (paid) |
| 5. Second hearing | Each phrase again; only marks doubtful words `CHECK` | **Sarvam** (paid) |
| 6. Watch | Weak takes, times when the product is visible, warnings | **Gemini** (paid) |
| 7. Plan | Which graphics on which words. Checked by code, one retry | **Claude** (paid) |
| 8. Cut | Pauses, "hmm", weak takes and remarks after the end go, in one pass. Noise reduction, volume, 9:16 | FFmpeg |
| 9. Faces and colour | Where the face is; light colour correction from the skin | YuNet (local), FFmpeg |
| 10. Draw | 1080x1920, 30 fps, with captions and graphics | Remotion |
| 11. Sound | Voice, quiet music, sound effects | FFmpeg and own code |

Paid answers are remembered in `/out/cache`. Running the same video again with the same settings pays nothing. Deleting that folder means paying again. If a paid step fails, the program stops and says why; it does not keep trying. Gemini has one backup model, see "When Gemini is busy".

Planned for Phase 4: thumbnail, upload, "done" status, deleting old files, and continuing a failed job from the failed step.

Upright video is scaled and centred on the face. Landscape video sits over a blurred background.

### The cutter (Phase 1)

`npm run cut -- "test-clips/<file>"`. Files in `/worker/src`:

| File | Job |
| --- | --- |
| `cli.ts` | Reads the command and prints the result |
| `cut.ts` | Runs the steps in order; holds the gentle, normal and tight presets; writes the JSON |
| `prepare.ts` | Upright, 30 fps, H.264, normal colour (HDR converted), sound extracted |
| `speech.ts` | Finds speech |
| `ranges.ts` | Time calculations only: what to keep and remove, and `mapTime` to move times to the cut video |
| `face.ts` | Finds the main face 3 times per second |
| `denoise.ts` | Noise reduction |
| `render.ts` | Joins sound and picture, layout, volume, final MP4 |

How speech is found:

1. The Silero voice detector gives a 0-1 score for every 32 ms.
2. The background noise is measured where the detector hears no voice.
3. Speech grows outwards while the sound is still above the background (max 0.35 s), which protects soft word endings.
4. Unsure voice-like sounds, such as a "hmm", are removed (the owner confirmed the one in the first clip is not a word). `gentle` keeps them. With captions on, an unsure sound is kept when Sarvam hears a real word there. Thumps and breaths are never kept.
5. If the voice is less than 8 dB above the room, the clip counts as noisy: the detector accepts less certain speech and padding grows by 0.1 s.
6. If no speech is found, nothing is removed.

Cuts are placed on whole video frames and rounded away from speech. One frame is exactly 1600 sound samples, so sound and picture cannot drift. Joins in the sound are blended over 20 ms. `planCuts` accepts `extraRemove` ranges for weak takes and filler words later (`--remove 3.2-4.5` uses it now).

Picture: upright video fills the frame with an 8% zoom, which gives room to move towards the face. Every second part is zoomed 6% more so a join looks intended (`--punch 1` turns this off). Video wider than 0.8 of its height is shown whole over a blurred copy.

Noise reduction: the filter (FFmpeg `afftdn`) learns the room noise from a quiet moment of the same clip and lowers it by about 9 dB (`--denoise 0-30`, 0 is off). Noisy clips get half strength, because strong filtering would eat into the voice. Every clip's noise is brought to one level first, because the filter barely works on loud noise. Pauses are found in the original sound, not the filtered one.

Volume: one steady change to -16 LUFS plus a peak limiter.

The JSON file holds times in seconds of the original video.

### Captions (Phase 2)

`npm run captions -- "test-clips/<file>"` makes a simple video with captions only: no graphics, music, Gemini or Claude. For a finished reel use `npm run reel`.

| File | Job |
| --- | --- |
| `sarvam.ts` | Sends speech in parts under 28 s, tries again when Sarvam is busy, sample words for `MOCK_AI=true` |
| `listen.ts` | Remembers each transcript in `/out/cache`, so the same clip is never paid for twice |
| `transcript.ts` | Missing word times, protecting words, removing fillers, moving times |
| `pages.ts` | Groups words into short lines: up to 4 words or 20 letters, new line at sentence ends and at pauses, also pauses that were cut out |
| `captions.ts` and `/worker/remotion` | Draws the video; the sound is copied unchanged |
| `sarvam-test.ts` | `npm run sarvam-test`: compares 3 language settings in both scripts on one clip |

In this command only, letters are chosen with `--script`: `english` (default), `native` (own script, but English words stay in English letters and numbers become digits such as ₹50), or `exact` (own script, word for word, numbers as spoken). For the first clip, which mixes Odia and Hindi, use `--language odia --script exact`. The Hindi setting rewrote Odia speech as Hindi, so do not use it for Odia speakers.

Each caption is one line, 400 px from the bottom, with smaller letters when the line is long. Instagram publishes no exact margins for normal Reels, so check on a phone.

Fillers ("hmm", "umm") never appear in captions, and are cut from the video only when there is space on both sides. Files made with sample words have `MOCK` in their name.

### Caption language rule (standing rule)

**Each word appears in the language it was spoken in: Odia in Odia script, Hindi in Devanagari, English in English letters. Never translate or swap scripts, even within one sentence.**

No single Sarvam setting does this, so three answers are combined (`language.ts`):

1. Sarvam `verbatim` gives the words and their times. The setting is the speaker's main language (`--language`).
2. Gemini listens to the sound with that list and gives each word's language and its own letters. It cannot add, drop or move words.
3. Sarvam `codemix` hears each phrase again with automatic language. This never changes a word. It only marks words where the two hearings disagree as `CHECK`.

What was tried on the first clip (2026-12-22): `codemix` + Odia keeps English in English letters but turns "fifty rupees" into "₹50"; the Hindi setting translates Odia into Hindi; phrase by phrase finds the language of a phrase, not of a word. Gemini, listening without seeing Sarvam's words, heard almost the same sentence.

### The reel (Phase 3)

`npm run reel -- "test-clips/<file>" [options]` makes a folder `/out/<name>`. Options:

- `--name x`, `--assets folder`
- `--language hindi` or `odia` (default): the main language of the speaker. Other languages in the sentence still get their own letters
- `--photo <file name>`: use only this product photo (can be repeated)
- `--stills`: draw only pictures of the key moments, into `/out/<name>/stills`. Also works with `rerender`
- `--words-only`: stop after the words and show them with the cost
- `--keep-all`: keep weak takes and remarks after the end (pauses and "hmm" are still cut)

| File | What it is |
| --- | --- |
| `reel.mp4` | The finished reel |
| `words.txt` | Every word with its language. Correct the text, then re-render |
| `edit.json` | The plan, colour, music, sound effects. Can be changed by hand, then re-render |
| `stills/` | Pictures of the key moments, made with `--stills` |
| `before-after.jpg` | Colour: top row before, bottom row after |
| `cost.json` | What each service cost for this reel, and the seconds of the last run |
| `analysis.json`, `state.json`, `cut.mp4`, `cut.json` | Needed for a re-render, do not change |
| `graded-<code>.mp4` | The cut video with corrected colours, kept so that a re-render can skip that step. Made again by itself when the cut or the colours change, or when it is deleted |

`npm run rerender -- <name>` draws it again from these files, `brand.json` and the photos. It removes the keys from memory first, so it cannot call a paid service. A full run keeps old `words.txt` and `edit.json` as `...-before-<date>`. All AI answers are remembered in `/out/cache`.

| Code | Job |
| --- | --- |
| `reel.ts` | Runs the steps in order |
| `gemini.ts`, `analyse.ts` | Gemini connection (nothing stored, waiting limit, backup model) and the video question. Small copies are sent |
| `planner.ts`, `/shared/plan.ts` | Claude's rules, one retry with the reasons, Zod forms |
| `timeline.ts` | Word numbers to times; refuses plans that break the rules |
| `layout.ts` | Places on the screen, safe area, keeping the face free |
| `cutout.ts` | Takes a plain background off the product photo and logo, on this computer. Not clean: the photo is shown on a card |
| `sfx.ts` | Sound effects calculated by our own code (no recordings, no licence), timed to the graphics |
| `grade.ts`, `music.ts`, `assets.ts`, `render-reel.ts` | Colour, sound, logo and files, stills, final video |
| `mock.ts` | Sample answers for `MOCK_AI=true` |

**The AI plans, our code draws.** Claude gives word numbers, never times, prices or claims. The hook can only be the owner's offer, the owner's price, or the speaker's own words. The call to action comes from a fixed list. A sound or remark after the last word of the message is cut and printed. A weak take is cut only when Gemini is at least 80% sure and Claude agrees; `--keep-all` brings it back for free.

**Face and product stay free.** In the product scene the speaker moves into their own window. Product scenes and offer strips are refused at moments when the product is visible in the video. Hook, strip and large words go to the free room above the head or below the chin, worked out from the face in every moment. The logo takes the top corner that is freer. When the face comes close to the camera, the picture moves up so the captions stay below the beard; the strip left at the bottom is filled with a soft stretch of the picture, behind Instagram's own text. Hair may be cropped or touched, the face may not. When there is no free room, the program prints "Look at ..." with the times.

**When Gemini is busy.** The main model has 20 seconds to start answering. When it is busy (error 429 or 5xx), silent, or loses the connection, the backup model is asked once. The main model is then left alone for 10 minutes, so the next questions of the same run go straight to the backup. No model gets the same question twice. When the backup fails too, the program stops and says why.

- Answers arrive in pieces. The clock measures silence, not the whole answer: even after its first piece, an answer takes about 20 seconds to arrive, and longer for a longer video. A model that is working is left alone, for up to 5 minutes. A main model that goes silent for 20 seconds in the middle is stopped too.
- The backup may be silent for up to 3 minutes, because there is no third model to ask and waiting is not billed.
- Google does not bill a request that was refused, or stopped before its first piece. After that it "may be billed" up to the last piece (Google's billing page, 2026-12-22). The program says which of the two it was.
- The model, its cost, its time and the reason for a switch are printed and saved in `cost.json`.
- Settings: `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL`, `GEMINI_TIMEOUT_SECONDS`. A model without a price in `/shared/prices.ts`, or a time limit that is not a number, is refused before anything is paid.

**`brand.json`**: `businessName`, `price`, `offer`, `phone`. An empty field is hidden. Text is shown exactly as typed.

**Colour** (`edit.json`, `grade`): `on`, `exposure` (1 = unchanged), `contrast`, `warmth` (0 = unchanged), `saturation`. Measured from the skin, with small limits. Product photos are never changed.

**Sound effects** (`edit.json`, `effects`): `on`, `volume` (1 = normal, 0 to 3).

**Music** (`edit.json`, `music`): `on`, `file`, `startSeconds`, `underSpeech`, `endCard` (loudness; the voice is -16). A track is used only when a `.txt` licence note with the same name is next to it. Current track: "Verano Sensual", Kevin MacLeod, incompetech.com, CC BY 4.0. **The credit in the note must go in the Instagram caption.**

### Edit plan and editing components

The exact form is in `/shared/plan.ts` (`Plan` and `Edit`). Example:

```json
{
  "hook": {"show": "offer", "fromWord": 1, "toWord": 1, "kickerFrom": 14, "kickerTo": 15},
  "removeWeakTakes": [1],
  "showcases": [{"photo": 1, "fromWord": 44, "toWord": 50, "priceAtWord": 45, "offerAtWord": 47}],
  "offerStrips": [{"fromWord": 69, "toWord": 76, "show": "both"}],
  "heroWords": [{"fromWord": 54, "toWord": 57, "icon": "place"}],
  "zooms": [{"fromWord": 14, "toWord": 15, "kind": "punch"}, {"fromWord": 26, "toWord": 34, "kind": "slow"}],
  "highlightWords": [14, 15, 23],
  "callToAction": "Visit our shop today"
}
```

| Part (`/worker/remotion/parts`) | Plan field | What it does |
| --- | --- | --- |
| `hook-title` | `hook` | Offer, price or quote in the first 2.3 s, with a small line of spoken words above it |
| `product`, `deal`, `price-tag`, `offer-badge` | `showcases` | Product springs in with a soft shadow, then the swinging price tag, then the offer badge, each on its word. Must end 2.5 s before the end card |
| `deal` | `offerStrips` | Price and offer below the face |
| `hero-words` | `heroWords` | 2 to 5 spoken words, large, instead of the caption |
| `speaker` | `zooms` | Quick punch-in or slow push; the chin never reaches the captions |
| `captions` | `highlightWords` | Words pop up when said; a pill slides to the current word |
| `logo`, `backdrop`, `end-card` | `callToAction` | Logo with a passing light, colour sweep, end card |

Colours come from the logo (`theme.ts`). Movements are in `motion.ts`. Plans with the older `productCards` still work.

### Templates

`new_arrival` is **built** (see the parts above). Planned for Phase 6: `offer` (bold price badge, strong colour, quick zooms) and `shop_intro` (calm, logo and address). All share word-by-word captions, corner logo, photos, end card, Instagram safe area, and one font: Poppins for English and Hindi, Noto Sans Oriya for Odia. Music is lowered under speech; an empty music folder means no music.

## 7. Outside services

Checked on 2026-12-22. Prices change, so check again before relying on them.

Sarvam, Gemini and Claude are in use today. Supabase, R2 and Vercel are planned.

| Service | Use | Why | Price seen |
| --- | --- | --- | --- |
| Sarvam `saaras:v4` | Speech to text, and the second hearing | Hindi, Odia and mixed speech, word times, Latin or native script | Rs 0.49/min + GST |
| Gemini `gemini-3.8-flash` | Language of each word, and watching the video | Accepts sound and video directly | Per 1M tokens: $0.75 in / $3.75 out until 2026-12-31, then $1.50 / $7.50 |
| Gemini `gemini-3.6-flash` | Backup when 3.8 is busy or silent | Same questions, same price | Same as 3.8 |
| Claude `claude-sonnet-5-6` | Edit plan | Follows a strict JSON format | Per 1M tokens: $2 in / $10 out |
| Claude `claude-haiku-5-5` | Cheaper option | Same API | Per 1M tokens: $0.10 in / $0.50 out |
| Remotion | Render | Video made with React, runs locally | Free for individuals and companies up to 3 employees |
| Supabase | Login, database | Free plan is enough | Free; pauses after 1 week of inactivity |
| Cloudflare R2 | Files | No download charges, no 50 MB limit | 10 GB free |
| Vercel | Hosts `/web` | Simple Next.js hosting | Hobby is non-commercial only; Pro is $20/month |

Odia's Sarvam language code is `od-IN`. Automatic detection is `unknown`.

### What a reel costs

Real numbers from `cost.json`, at Rs 92.4 per dollar. Tax is not included.

| Reel | Raw clip | Sarvam | Gemini | Claude | Total |
| --- | --- | --- | --- | --- | --- |
| First clip (Odia) | about 25 s | Rs 0.43 | Rs 2.68 | Rs 2.50 | **Rs 5.61** |
| Second clip (Hindi) | 33 s | Rs 0.63 | Rs 3.92 | Rs 3.88 (two tries) | **Rs 8.42** |

- Expect about Rs 6 to 9 for a 30 second clip. A re-render costs nothing.
- Claude costs about Rs 2 to 2.50 per try, and gets a second try when its first plan breaks a rule.
- Gemini's price doubles on 2027-01-01, which adds about Rs 3 to 4 per reel.

### How long it takes

Measured on this Mac on 2026-12-22 with the second clip (33 s), old and new program in turns.

| What | Before | Now |
| --- | --- | --- |
| Re-render after correcting words | 47 s | **35 s** |
| Re-render after changing colours, or the first one of an older reel | 47 s | 44 s |
| New reel, without waiting for Sarvam, Gemini and Claude | 70 s | **63 s** |
| Pictures of the key moments (`--stills`) | 19 s | 10 s |
| Gemini, language of each word, on a very busy day | 131 s | 80 s |

- Gemini: both times the main model refused and the backup answered. Before, the refusal alone could take up to a minute; now it can cost 20 seconds at most (2 seconds in this test). The backup then waited 58 seconds in Google's own queue and needed 21 seconds for the answer. Our program cannot shorten that queue. A quiet day has not been measured yet.
- Sarvam takes about 5 s and Claude about 10 s per plan.
- A whole new reel on a very busy day: about 4.5 minutes before, about 3.5 now (added up from the parts above, not measured in one go).
- Most of the remaining time (about 32 s) is the drawing of 988 pictures by Remotion.
- Tested and not worth it: more pictures at the same time (slower), Remotion's newer video part (14% slower), a smaller blurred strip, more encoder threads (no gain).

Package versions seen: Next.js 16.5.3, React 19.3.1, Remotion 4.0.551, Tailwind 4.3.5, Zod 4.6.7.

## 8. Setup and environment variables

`.env.example` has only the names, with the usual values explained in comments. Real values go in `.env.local`, which is never in Git. `SILENCE_...` settings change `npm run cut` and `npm run captions` only; `npm run reel` always uses the normal preset. The retention, Supabase and R2 names are not used by any code yet.

Names: `MOCK_AI`, `FFMPEG_PATH`, `FFPROBE_PATH`, `SILENCE_MIN_SECONDS`, `SILENCE_PADDING_SECONDS`, `SILENCE_NOISE_DB`, `RAW_RETENTION_DAYS`, `CUT_RETENTION_DAYS`, `SARVAM_API_KEY`, `SARVAM_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL`, `GEMINI_TIMEOUT_SECONDS`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

From zero on a Mac:

1. Install Node.js 24 and Homebrew.
2. `brew install ffmpeg-full` (the normal `ffmpeg` build lacks the `zscale` filter needed for HDR phone video).
3. `cp .env.example .env.local` and fill in the values. `npm run cut` needs no keys. `npm run reel` needs the Sarvam, Gemini and Claude keys and `MOCK_AI=false`.
4. `npm install`

Checklist by phase:

- [x] Phase 1: test clips in `test-clips` (two so far; an iPhone HDR clip and a clip filmed in a shop are still wanted)
- [x] Phase 2: Sarvam key in `.env.local`, and `MOCK_AI=false`
- [x] Phase 3: Gemini key with billing on; Claude API key with credit; licensed music; sample logo and photos
- [ ] Phase 4: Supabase project and one user, public sign-ups off; R2 subscription, private bucket, API token
- [ ] Phase 5: Vercel account

## 9. Run, test, deploy

```
npm run cut -- "test-clips/my video.mp4"                   # normal
npm run cut -- "test-clips/my video.mp4" --preset gentle   # or tight
npm run cut -- --help                                      # all options
npm run sarvam-test -- "test-clips/my video.mp4"           # compare Sarvam settings (about Rs 1.50)
npm run captions -- "test-clips/my video.mp4"              # cut and add captions
npm run reel -- "test-clips/my video.mp4" --name shop1     # finished reel (about Rs 6-9 for a 30 s clip)
npm run rerender -- shop1                                  # again after corrections, free
npm run rerender -- shop1 --stills                         # only pictures of the key moments, about 10 s
npm run reel -- "test-clips/my video.mp4" --words-only     # only the words, before paying for the rest
MOCK_AI=true npm run reel -- "test-clips/my video.mp4"     # try with sample answers, free
npm test                                                   # automatic tests
npm run typecheck
```

Results go to `/out`. The two HDR tests are skipped unless `FFMPEG_PATH` points to `ffmpeg-full`. FFmpeg 7 or newer is needed.

Planned: `npm run dev` starts web and worker; a second command starts only the worker under `caffeinate`. Only `/web` is deployed to Vercel.

## 10. Decisions and reasons

| Decision | Reason |
| --- | --- |
| Worker separate from web app | Video work is too long and heavy for Vercel functions |
| R2 instead of Supabase Storage | Supabase's free plan limits files to 50 MB |
| Paths to FFmpeg come from env | `ffmpeg-full` is not on the normal path, and Linux paths differ |
| New Supabase key types | Supabase is retiring the old `anon` and `service_role` keys in early 2027 |
| Analyse before cutting | One cut instead of two |
| Cut video is kept for re-renders | Raw footage is deleted after 7 days, cut videos after 30. Both configurable. The cleanup command comes in Phase 4 |
| Product cut-out by our own code | Free and private; works only on plain backgrounds, and refuses instead of showing a bad edge |
| Poppins font | Drawn for Latin and Devanagari together, open licence (SIL OFL), looks more modern than Noto Sans |
| Stills before the full render | Layout faults are found in 10 to 20 s instead of a minute |
| Fast encoder setting (`veryfast`) with a higher quality level: cut video crf 14, finished video crf 16 | Less time, same picture. All 988 pictures were compared with an almost uncompressed version: VMAF 98.8 before and now, worst picture 92.8 before and 93.4 now. Before: `medium` with crf 19 and 18 |
| Colour-corrected video is kept | Word corrections do not change it, so making it again wasted about 8 s per re-render |
| Waiting limit for the first sign of an answer, not for the whole answer | Even after its first piece an answer takes about 20 s to arrive. Stopping it would pay for nothing, while stopping before the first piece is free |
| Local face detection (YuNet) | Free, private, several looks per second |
| Local voice detector (Silero) instead of `silencedetect` | Volume alone cannot tell a thump from a word. On the first real clip a fixed -30 dB level would have removed quiet speech |
| Code inserts price and contact details | The AI can never change a number |
| Caption script fixed per reel | Changing it needs another paid Sarvam call, which re-render must not make |
| Normal preset, with small zoom changes | Chosen by the owner after watching all three versions |
| Captions are planned from the original sound | Words found by Sarvam can stop a cut, and one transcript works for every cutting style |
| Uploads in parts | A dropped mobile connection does not restart a 500 MB upload |
| TypeScript 6.0.3 | Tested 2026-12-22: Next.js 16.5.3 and Remotion 4.0.551 both install and build cleanly with it |
| Node.js runs the TypeScript files directly | No build step. Needs Node 24 |

## 11. Known issues and next steps

**To decide or check by the owner**

- Second reel: the video shows one blue cloth, the photo a stack of 12 handkerchiefs. Do Rs 3,000 and Buy 1 Get 1 Free fit that stack?
- Second reel: the speaker says the details are below, but name and phone are empty. Put them in the Instagram caption.
- Doubtful words are marked `CHECK` in `/out/final-test/words.txt`. Also check the spelling of the place name there.
- The credit for the music must go in the Instagram caption.
- Are the sound effects quiet enough? This can only be judged by ear.

- **The GitHub repository is public** (seen 2026-12-22): anyone can read the code and this document. To change it: GitHub, Settings, General, Danger Zone, Change visibility. Until then, write no client details here.

**Known problems**

- When the face fills the picture, there is little room for graphics, so the price and offer below the chin are small. Hold the phone further away.
- Hindi with English is proven on the second clip. Hindi mixed into Odia has **not been proven yet**.
- The first clip has almost no free room at the start, so the hook touches the beard there.
- The program only warns when the product in the video differs from the photo.
- The AI plan varies between runs. For the second clip, the product scene was shortened and the place card added by hand in `edit.json`.
- Google's Gemini was overloaded on 2026-12-22. The main model (3.8 Flash) refused every time. The backup (3.6 Flash) gave all real answers, but refused once too. When both refuse, wait a few minutes and run the same command again; answers that were already paid for are used again.
- The answer in pieces is proven with the backup model only, because the main model refused. Both use the same connection.
- Noise reduction can differ very slightly between two runs of the same clip (seen once in 5 runs, about 44 dB below the voice, so it should not be audible). It was already so before. A re-render always uses the saved sound.
- "Exact" word times inside a phrase come from Sarvam and cannot be measured separately.
- Each reel now needs more disk space: about 167 MB instead of 65 MB for a 33 s clip (cut video 58 MB, colour-corrected video 68 MB, finished reel 41 MB). `graded-<code>.mp4` can be deleted at any time.
- The template has only been tested with one photo at a time, one logo and upright videos.
- If the speaker says another price than `brand.json`, the program only warns. The owner must decide.
- Only two real clips have been tested. Both are quiet, SDR, 478x850 and recorded indoors. HDR, landscape, rotated and noisy cases were tested with generated or altered videos, not real ones.
- In very loud noise (voice only about 4 dB above the room) a soft "hmm" can still be cut. Word times from Phase 2 can improve this.
- Noise reduction makes soft word endings a little softer. It lowers steady noise only, not voices, horns or music.
- An upright 9:16 video has little spare picture, so a face near the edge moves towards the centre but does not reach it.
- Low-resolution video, such as clips sent through WhatsApp, looks soft at 1080x1920. Use the original file.
- `caffeinate` does not keep a MacBook awake with the lid closed. Keep it open and plugged in.
- Sharing a video file from the browser needs HTTPS, so Share can only be tested on a phone after Phase 5. Download works before that.

### Next steps

1. The owner watches `/out/final-test/reel.mp4` and corrects words or details.
2. **Phase 4, on this Mac:** the web app (Next.js) with login and pages; **Supabase** for login, database and job queue; **Cloudflare R2** for videos and photos, private, with short-lived links; the worker picks up jobs from the queue. Also in this phase:
   - After a word correction, draw only the seconds that changed instead of the whole reel (postponed by the owner on 2026-12-22 until the web app).
   - Do not upload `graded-<code>.mp4`; the worker can make it again. Delete it together with the cut video when the time for keeping customer videos is over.
   - The free 10 GB of R2 now holds fewer cut videos, because they are about 1.8 times larger.
3. **Phase 5:** put the web app on **Vercel** and test it on a phone with mobile data. The worker stays on the Mac, because video work must never run on Vercel.
4. **Phase 6:** the other two templates, correcting words in the browser, polish.

### Phases

| Phase | Build | Done when |
| --- | --- | --- |
| 0 (built) | Plan and documents | Plan approved |
| 1 (built) | Command line: video in, pauses removed, 9:16 MP4 out | No chopped words on test clips |
| 2 (built) | Sarvam transcript and Remotion captions | Hindi, Hinglish and Odia captions are correct |
| 3 (built, owner to approve the reel) | Gemini, Claude plan, photos, logo, music, one template | The reel is postable |
| 4 | Web app, Supabase, R2, job queue, all pages | A reel can be made from the browser |
| 5 | Vercel and phone testing on mobile data | Works from the phone away from home |
| 6 | Other two templates, re-render editing, polish | Ready to show a client |

### Later (not in the MVP)

Payments, credits, public sign-up, Google login, auto-posting, AI voiceover, AI-generated video, multi-user roles.

## 12. Changelog

| Date | What changed | Why | Files |
| --- | --- | --- | --- |
| 2026-12-22 | Phase 0 plan, folders and documents | Project start | `PROJECT.md`, `CLAUDE.md`, `.env.example`, `.gitignore`, empty folders |
| 2026-12-22 | Phase 0 approved. Phase 1: command line cutter with local voice and face detection, tests, three presets. `test-clips` and `out` ignored by Git. `SILENCE_THRESHOLD_DB` replaced by `SILENCE_NOISE_DB`; retention settings added | Phase 1 | `worker/`, `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `PROJECT.md` |
| 2026-12-22 | Phase 1 approved with changes: noise reduction added, "hmm" sounds removed. Phase 2 started: Sarvam connection, comparison command, transcript cache, Remotion captions in English, Hindi and Odia letters, sample mode. Real Sarvam test still to do | Owner feedback, Phase 2 | `worker/`, `shared/prices.ts`, `package.json`, `package-lock.json`, `PROJECT.md` |
| 2026-12-22 | First real Sarvam test. Added `--script exact` (Sarvam `verbatim`). Captions are one line and break where the speaker paused | Owner wants every word as spoken in Odia letters; two-line captions covered the face | `worker/src/cli.ts`, `sarvam.ts`, `transcript.ts`, `pages.ts`, `worker/remotion/`, `worker/test/transcript.test.ts`, `PROJECT.md` |
| 2026-12-22 | Caption language rule: every word in its own language and letters, doubtful words marked, `words.txt` for free corrections. Phase 3: Gemini analysis, Claude plan checked with Zod, New arrival template, `brand.json`, music, light colour correction, cost log, free re-render | Owner request, Phase 3 | `worker/`, `shared/`, `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `CLAUDE.md`, `PROJECT.md` |
| 2026-12-22 | Final end-to-end test with a Hindi clip. New look: reusable animated parts, product and logo cut-out, price tag, offer badge, large words, punch and slow zooms, sliding caption pill, end card, own sound effects, Poppins. New plan form (old plans still work), `--language`, `--photo`, `--stills`, `--words-only`. Graphics placed by the real chin position. Remarks after the message are cut | Owner found the last style too basic | `worker/`, `shared/plan.ts`, `package-lock.json`, `PROJECT.md` |
| 2026-12-22 | Documents brought up to date with Phase 3: "Start here", where files go, real pipeline order, cost per reel, known problems, next steps. `.env.example` now has names only, with usual values in comments. No program code changed | Owner request, so the project can be understood later | `PROJECT.md`, `CLAUDE.md`, `.env.example` |
| 2026-12-22 | Faster with the same picture quality: fast encoder setting with a higher quality level for the cut and the finished video; colour-corrected video kept between re-renders. Gemini: answers arrive in pieces, `GEMINI_TIMEOUT_SECONDS` added, the backup is asked once when the main model is busy or silent, a busy model is left alone for 10 minutes, and model, cost, time and reason are printed and saved. Settings are checked before anything is paid | Owner approved speed ideas 1 to 3 (idea 4, drawing only changed seconds, waits for the web app) and wanted no long waits for a busy model | `worker/src/gemini.ts`, `reel.ts`, `grade.ts`, `render-reel.ts`, `render.ts`, `captions.ts`, `ffmpeg.ts`, `worker/test/`, `.env.example`, `PROJECT.md` |
