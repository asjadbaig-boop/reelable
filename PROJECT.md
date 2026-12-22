# AI Reel Maker

**Status on 2026-12-23: Phases 0 to 4 are built, and the code is ready for Phase 5 (online with Vercel).** Reels are made in a web app in the browser, or from the command line. The web app can run on Vercel or on this Mac. The videos are always made on this Mac. Still open in Phase 5: the owner's steps in section 8, "Put the web app online", and the phone test there. Phase 6 starts only after the owner says "go ahead".

## Start here

**Make a reel with the phone (live site)**

1. First time only: the steps in section 8, "Put the web app online".
2. On the Mac, run `npm run worker`. This is the editor. The Mac stays awake until Ctrl+C. Leave the window and the lid open and the charger connected.
3. On the phone, open the live address, log in and press "New reel". Choose the video, photos and logo, type price and offer, and press "Make my reel".
4. Watch the reel. Correct words, price or offer below it and press "Make the reel again". That is free.

**Make a reel with everything on this Mac**

1. First time only: do the four settings in section 8. `npm run check` says what is still missing. It is free and never shows a key.
2. Run `npm run dev`. It starts the web app and the editor together. Leave the window open.
3. Open http://localhost:3000 and go on as in steps 3 and 4 above. Ctrl+C in the window stops everything.

Use only one of the two commands at a time, because both take reels from the same queue.

A real reel costs about Rs 6 to 9. To try everything for free, write `MOCK_AI=true` in front: `MOCK_AI=true npm run worker`. The captions are then sample words.

**Make a reel from the command line**

1. Put the raw video in `/test-clips`. Use the original phone file, not one sent through WhatsApp.
2. Put the shop's files in `/test-assets` (see the table below).
3. Check that `.env.local` has the three AI keys and that `MOCK_AI` is not `true`.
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
| Music for the web app | `/worker/assets/music` | The first track with a licence note is used. An empty folder means no music |

In the web app the video, photos, logo, price and offer come from the page, not from these folders.

`brand.json` looks like this. An empty field is hidden. Text is shown exactly as typed, and nothing else is ever claimed:

```json
{ "businessName": "", "price": "₹3,000", "offer": "Buy 1 Get 1 Free", "phone": "" }
```

The videos, `/test-assets`, `/worker/assets/music`, `/out` and `.env.local` exist only on this Mac. **GitHub is not a backup of them.**

## 1. What it is and who it is for

A mobile-first web app. A shop owner (first target: cloth sellers in India) supplies a raw phone video of themselves talking, a few product photos, a logo and a business name. The app returns a finished 9:16 reel (1080x1920 MP4) with pauses removed, captions, text graphics, photos, logo, music and an end card.

For the MVP the app's owner is the only user. They visit clients, upload from their phone and show the result.

## 2. Architecture and data flow

```
Phone / laptop browser ---- video, photos (links with a time limit) ----+
        |                                                               |
        v                                                               v
Next.js web app  ------>  Supabase                               Cloudflare R2
(Vercel, or this Mac)     (login, data, job queue)               (all files, private)
                                ^                                       ^
                                |                                       |
                          Worker on the Mac ----------------------------+
                          FFmpeg, Remotion
                                |
                                v
                          Sarvam, Gemini, Claude
```

1. The browser sends the files straight to R2, with links that work for one file and a limited time. Files over 8 MB go in parts, so a lost connection repeats one part and not the whole file. Uploads go on while you look at other pages of the app.
2. "Make my reel" puts the reel into the queue. The queue is the table `reels` in Supabase.
3. The worker takes the reel, gets its files, makes the reel with the pipeline in section 6 and stores the result in R2.
4. The page asks every 2 seconds how far it is, and then shows the reel.

The live site and the web app on this Mac are the same program with the same database and files. A reel sent from either one waits in the same queue, and the worker on the Mac makes it. While the worker is off, the page says "Editor offline" and the reel waits.

The web app never processes video. The worker makes only outgoing connections, so no tunnel is needed. The Mac must be on, awake and online. The command line works without Supabase and R2: files come from `/test-clips` and `/test-assets`, the result goes to `/out`.

Who gets which keys:

| Program | Keys |
| --- | --- |
| Browser | None. It only gets links with a time limit. The login is in cookies that scripts cannot read |
| Web app | The two `NEXT_PUBLIC_SUPABASE_...` and the four `R2_...` values. Not the secret Supabase key, no AI key |
| Worker | All |
| One reel being made (its own process) | Only the AI keys. For corrections not even those, so a paid call is impossible |

## 3. Folder structure

```
/web                    the web app (Next.js): app = pages, components, lib = login, data, uploads, vercel.json = settings for Vercel
/worker/src             the video pipeline, all commands, and the worker for the web app
/worker/remotion        what is drawn on the video: template, captions, fonts, colours, movements
/worker/remotion/parts  reusable animated parts: hook title, price tag, offer badge, end card ...
/worker/assets/models   two small local models: voice detector, face detector
/worker/assets/music    music for the web app with its licence notes (not in Git)
/shared                 used by both sides: edit plan form (plan.ts), API prices (prices.ts), caption lines (pages.ts),
                        what a reel is and all limits (reels.ts), file store (storage.ts), which setting belongs where (settings.ts)
/supabase/migrations    the database, run once in the SQL Editor of Supabase
/scripts                npm run dev and npm run check
/web/test  /worker/test  /shared/test  /supabase/test    automatic tests
/test-clips             raw videos (not in Git)
/test-assets            logo, products, music, brand.json (not in Git)
/out                    finished reels; /out/web = working files of the web app; /out/cache = paid AI answers (not in Git)
PROJECT.md  CLAUDE.md  .env.example  .gitignore
```

One repository using npm workspaces. One `.env.local` in the root is used by everything. `npm run dev` hands the web app only the six values it needs.

## 4. Pages

| Page | What it does |
| --- | --- |
| `/login` | Email and password. No sign-up. Every other page needs the login |
| `/` | All reels with picture and status, "New reel", editor online/offline, how many reels were made today |
| `/new` | Video (MP4 or MOV, up to 3 minutes and 500 MB), business, up to 6 product photos (also HEIC), price, offer, main language, template, music. Shows the upload of each file. "Make my reel" can be pressed before the uploads are finished |
| `/reels/[id]` | Live progress. Then Before/After player, Share, Download, notes, music credit, corrections and the AI cost. When it stopped: the reason in plain words, and Retry |
| `/businesses` | Name, logo, phone and main language, saved once and used in every reel |

Designed for a phone first and checked from 320 to 1280 px wide. Light theme, one accent colour, Poppins for headings.

**Corrections** on the reel page: tap a word to change it, empty it to hide it. Doubtful words are marked with the reason. The play button next to a line plays only that line. Price, offer, business name and phone can be changed too. Nothing is translated or corrected by itself. A word can have up to 60 letters.

## 5. Database

`supabase/migrations/0001_reels.sql`, run once by hand. Five tables, all with Row Level Security: a user sees only their own lines, and nobody sees anything without a login.

| Table | Holds |
| --- | --- |
| `businesses` | Name, phone, logo, main language |
| `reels` | Details as typed, names of the files in R2, place in the queue, result, words and plan for corrections |
| `cost_logs` | One line for each paid AI answer. Stays when a reel is deleted |
| `worker_status` | When the worker was last heard from. "Editor online" = in the last 45 seconds |
| `settings` | The daily limit |

A user can only open an empty reel. Everything after that goes through three functions that check first: `submit_reel` (files, business, daily limit), `fix_reel` (corrections) and `retry_reel`.

Statuses: `uploading`, `queued`, `working`, `done`, `failed`.

**The queue**

- `claim_reel` gives the oldest waiting reel to one worker (`FOR UPDATE SKIP LOCKED`), so no reel is made twice at the same time. One worker makes one reel after the other.
- The worker reports every 2 seconds while it works. When it is silent for 2 minutes, the reel is given out again. At most 3 tries.
- Each claim has a new secret number. A worker that has lost its claim stops and cannot change the reel any more.
- A busy AI service is tried again after 3 minutes and a crash after 20 seconds, but never by itself when the useless answer was already paid for. Everything else stops at once and says why.
- A reel that takes more than 30 minutes is stopped. Ctrl+C, or closing the window, gives the reel back to the queue, which does not count as a try.

**Daily limit:** `DAILY_REEL_LIMIT` new reels for each user, 10 when empty, counted from midnight in India. Corrections and Retry do not count. The worker copies the number into the database when it starts.

## 6. Pipeline

This is what `npm run reel` and the web app do, in order. "Paid" steps use an outside service; all others run free on the Mac.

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

### Reels from the web app (Phase 4)

The worker uses the same steps. Files in `/worker/src`:

| File | Job |
| --- | --- |
| `worker.ts` | Takes reels from the queue, gets and stores the files, saves result and costs, cleans up once an hour |
| `job.ts` | Makes one reel in its own process, so it can be stopped completely together with its FFmpeg and Chrome |
| `web-files.ts` | Makes phone photos ready (HEIC, turned, wide colours), makes the small "before" video and the thumbnail |
| `pieces.ts` | Keeps the drawn video in pieces of 2 seconds. After a correction only the pieces that changed are drawn again. Also used by `npm run rerender` |
| `plain.ts` | Errors in plain words, and whether trying again makes sense |

What is kept, and for how long:

| Files | Deleted after |
| --- | --- |
| Raw video in R2 and on the Mac | 7 days (`RAW_RETENTION_DAYS`) |
| Cut video, photos, logo copy and "before" video in R2 | 30 days (`CUT_RETENTION_DAYS`). No corrections after that |
| Finished reel and its thumbnail in R2 | Never |
| Uploads that were never sent | 1 day |
| Working files on the Mac, `/out/web/<reel>`, about 250 MB each | 3 days without use. A later correction gets the cut video from R2 again, which takes longer |

The clean-up runs while the worker is on. The details of an error are in `/out/web/<reel>/log.txt`. When a correction leaves no room for a graphic, the web app leaves it out and says so; the command line stops and explains instead.

### Layout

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
| `/shared/pages.ts` | Groups words into short lines: up to 4 words or 20 letters, new line at sentence ends and at pauses, also pauses that were cut out |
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
| `pieces/` | The drawn video in pieces of 2 seconds, so that a correction draws only what changed. Can be deleted at any time |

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

All are in use. Vercel starts with the steps in section 8.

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
| Vercel | Hosts `/web` | Simple Next.js hosting | Hobby is free, but not for business; Pro is $20/month |

Odia's Sarvam language code is `od-IN`. Automatic detection is `unknown`.

### What a reel costs

Real numbers from `cost.json`, at Rs 92.4 per dollar. Sarvam's numbers include 18% GST. For Gemini and Claude any tax comes on top.

| Reel | Raw clip | Sarvam | Gemini | Claude | Total |
| --- | --- | --- | --- | --- | --- |
| First clip (Odia) | about 25 s | Rs 0.43 | Rs 2.68 | Rs 2.50 | **Rs 5.61** |
| Second clip (Hindi) | 33 s | Rs 0.63 | Rs 3.92 | Rs 3.88 (two tries) | **Rs 8.42** |
| Second clip again, made in the web app | 33 s | Rs 0.63 | Rs 4.05 | Rs 4.03 (two tries) | **Rs 8.70** |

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

In the web app, same clip as an iPhone HDR file (25 MB), measured on 2026-12-22 and 23 from the press of the button:

| What | Time |
| --- | --- |
| Upload of the video | 16 s, depends on the connection |
| Whole new reel with sample answers, so without waiting for the AI services | 112 s |
| Retry with the real AI services, when words and languages were already paid for and remembered | 145 s |
| Corrections: a word or two and the price | 32 to 33 s, Rs 0 |
| The same after the working files on the Mac were deleted | 79 s |

A completely new reel on a busy day at Google therefore takes about 4 minutes plus the upload (added up: 145 s, and 80 s for the languages; not measured in one go).

Package versions seen: Next.js 16.5.3, React 19.3.1, Remotion 4.0.551, Tailwind 4.3.5, Zod 4.6.7.

## 8. Setup and environment variables

`.env.example` has only the names, with the usual values explained in comments. Real values go in `.env.local`, which is never in Git.

| Names | For |
| --- | --- |
| `MOCK_AI` | `true` = sample answers, free |
| `SARVAM_API_KEY`, `SARVAM_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL`, `GEMINI_TIMEOUT_SECONDS`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` | AI services. Worker only |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Web app and worker |
| `SUPABASE_SECRET_KEY` | Worker only. It can see and change everything |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Web app (server side) and worker |
| `DAILY_REEL_LIMIT`, `RAW_RETENTION_DAYS`, `CUT_RETENTION_DAYS` | Limits of the web app. Read by the worker when it starts |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Where FFmpeg is |
| `SILENCE_MIN_SECONDS`, `SILENCE_PADDING_SECONDS`, `SILENCE_NOISE_DB` | Only `npm run cut` and `npm run captions` |
| `APP_URL` | Only `npm run check`: the address of the live site. Empty = only this computer is checked |

### Settings by hand for the web app

`npm run check` shows which of these are still open.

1. **Cloudflare**, R2 object storage, your bucket, Settings, CORS Policy, "Add CORS policy", tab JSON. Paste this and save. It allows the browser to send files from this address (the live address is added in "Put the web app online"):
   ```json
   [{"AllowedOrigins":["http://localhost:3000"],"AllowedMethods":["GET","PUT","HEAD"],"AllowedHeaders":["Content-Type"],"ExposeHeaders":["ETag","Content-Length"],"MaxAgeSeconds":3600}]
   ```
   Leave "Public access" of the bucket off.
2. **Supabase**, Authentication, Sign In / Providers: turn off "Allow new users to sign up". Leave Email on.
3. **Supabase**, Authentication, Users, "Add user", "Create new user": email and a strong password, tick "Auto Confirm User".
4. **Supabase**, SQL Editor, "New query": paste everything from `supabase/migrations/0001_reels.sql` and press Run. Only once. It is all or nothing: after an error nothing has changed.

### Put the web app online

Only `/web` goes to Vercel. The videos are still made on the Mac. Most settings come from the repository, so only the Root Directory and the six values are entered by hand. Nothing here costs money.

| Setting in Vercel | Value | Set by |
| --- | --- | --- |
| Root Directory | `web` | **by hand** |
| Include files outside the root directory in the Build Step | on, because of `/shared` | already on |
| Framework | Next.js | `web/vercel.json` |
| Build Command, Output Directory | leave them as they are | Vercel |
| Install Command | `npm ci --workspace=@reel-maker/web`, which leaves out the large packages of the worker | `web/vercel.json` |
| Node.js | 24 | `web/package.json` |
| Function region | `dub1` (Dublin), because the Supabase project is in Ireland (`eu-west-1`) | `web/vercel.json` |

| Name | Secret? | Type in Vercel |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | no | Config |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | no | Config |
| `R2_ACCOUNT_ID` | no | Config |
| `R2_BUCKET` | no | Config |
| `R2_ACCESS_KEY_ID` | **yes** | Secret |
| `R2_SECRET_ACCESS_KEY` | **yes** | Secret |

`SUPABASE_SECRET_KEY` and the three AI keys never go to Vercel. The build stops with a plain sentence when one of the six is missing, or when one of these four is there. The lists are in `/shared/settings.ts`.

1. Copy the six lines without showing them:
   ```
   grep -E '^(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|R2_ACCOUNT_ID|R2_BUCKET|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY)=' .env.local | pbcopy
   ```
2. **Vercel**, log in with GitHub. "Create New", "Project", "Import" next to the repository. Root Directory: "Edit", `web`. Environment Variables: click into the field "Key" and paste. Set the two R2 keys to the type Secret. "Deploy".
3. Copy the address under "Domains" on the page of the project. The longer addresses of single deployments are only for the owner, and uploads do not work there.
4. Add `APP_URL=https://YOUR-ADDRESS.vercel.app` to `.env.local` and run `npm run check`. It prints the text for Cloudflare with this address already in it.
5. **Cloudflare**, R2 object storage, your bucket, Settings, CORS Policy: replace the text with the printed one and save. It looks like this:
   ```json
   [{"AllowedOrigins":["http://localhost:3000","https://YOUR-ADDRESS.vercel.app"],"AllowedMethods":["GET","PUT","HEAD"],"AllowedHeaders":["Content-Type"],"ExposeHeaders":["ETag","Content-Length"],"MaxAgeSeconds":3600}]
   ```
6. **Supabase**, Authentication, URL Configuration, "Site URL": replace `http://localhost:3000` with the live address and save. It is only used in emails. Nothing is needed under "Redirect URLs", because the login uses a password.
7. Run `npm run check` until everything is ok.
8. Start with a free test: `MOCK_AI=true npm run worker`, then the phone test below.

Do not write the live address into this file, because the repository is public.

**After that,** every push to `main` goes live by itself. Vercel leaves out pushes that change only the worker. When a new version is bad: Vercel, the project, "Instant Rollback" brings back the one before. After changing a value in Vercel, deploy again: "Deployments", the newest one, "Redeploy".

**Vercel Pro ($20 a month)** is needed as soon as the app is used for business, for example for clients. The free Hobby plan is only for "personal or non-commercial use" (Vercel's terms, read on 2026-12-23). Trying it out as the owner is fine. The technical limits of Hobby are far away, because the videos never pass through Vercel.

### Phone test

With Wi-Fi off, so it runs over mobile data. The first round is free with `MOCK_AI=true npm run worker`. A finished reel is about 40 MB, and Before and After are loaded only when they are played.

- [ ] The live address opens the login page. A wrong password gives a plain message. The right one shows the reels
- [ ] "Editor online" at the top. After Ctrl+C on the Mac it says "Editor offline"
- [ ] New reel with a video from the camera and a photo. The upload shows its progress, and goes on after looking at another page of the app
- [ ] Switch to another app for a moment during the upload and come back: it goes on or can be tried again
- [ ] "Make my reel", close the page, open it again: the progress is still there
- [ ] Before and After play with sound
- [ ] Share sends the video to WhatsApp or Instagram. Download saves it
- [ ] Correct a word and the price: ready in about 35 seconds, and the AI cost stays the same
- [ ] One real reel with `npm run worker`: right words, right price and offer
- [ ] Log out, then open the address of the reel: the login page comes

### From zero on a Mac

1. Install Node.js 24 and Homebrew.
2. `brew install ffmpeg-full` (the normal `ffmpeg` build lacks the `zscale` filter needed for HDR phone video).
3. `cp .env.example .env.local` and fill in the values. `npm run cut` needs no keys. `npm run reel` needs the Sarvam, Gemini and Claude keys. The web app needs all of them.
4. `npm install`
5. For the web app: the settings by hand above, music with its licence note in `/worker/assets/music`, then `npm run check`.

On Linux the worker also needs `pkill` (package `procps`).

Checklist by phase:

- [x] Phase 1: test clips in `test-clips` (two so far; an iPhone HDR clip and a clip filmed in a shop are still wanted)
- [x] Phase 2: Sarvam key in `.env.local`, and `MOCK_AI=false`
- [x] Phase 3: Gemini key with billing on; Claude API key with credit; licensed music; sample logo and photos
- [x] Phase 4: Supabase project, R2 bucket, all values in `.env.local`
- [x] Phase 4: the four settings by hand above (`npm run check` was all ok on 2026-12-23)
- [ ] Phase 5: the steps in "Put the web app online", then the phone test

## 9. Run, test, deploy

```
npm run dev                                                # web app and worker together, real AI (about Rs 6-9 per reel)
MOCK_AI=true npm run dev                                   # the same with sample answers, free
npm run worker                                             # only the worker, for the live site. Keeps the Mac awake. Real AI
MOCK_AI=true npm run worker                                # the same with sample answers, free
npm run check                                              # is everything set up, also the live site? free
```

Without the web app:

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

Results go to `/out`. The two HDR tests are skipped unless `FFMPEG_PATH` points to `ffmpeg-full`. FFmpeg 7 or newer is needed. The database tests run the real SQL file in a small Postgres inside the test (PGlite), without any connection to Supabase.

`npm run dev` can only be opened on this Mac (`localhost`), not from the phone. The phone uses the live site.

`npm run worker` keeps the Mac awake with the Mac's own tool `caffeinate`, which ends together with the worker. The screen may go dark. On Linux this part is left out. The worker says so when another one was online in the last 45 seconds. After a restart of the Mac it must be started again by hand.

Only `/web` is deployed, see "Put the web app online" in section 8.

## 10. Decisions and reasons

| Decision | Reason |
| --- | --- |
| Worker separate from web app | Video work is too long and heavy for Vercel functions |
| R2 instead of Supabase Storage | Supabase's free plan limits files to 50 MB |
| Paths to FFmpeg come from env | `ffmpeg-full` is not on the normal path, and Linux paths differ |
| New Supabase key types | Supabase is retiring the old `anon` and `service_role` keys in early 2027 |
| Analyse before cutting | One cut instead of two |
| Cut video is kept for re-renders | Raw footage is deleted after 7 days, cut videos after 30. Both configurable |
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
| The queue is a table in Supabase | No extra service. A reel and its place in the queue can never disagree |
| The browser never talks to Supabase. The login is in cookies that scripts cannot read | Fewer ways to steal a login, and the rules are in one place |
| The page asks for news (every 2, 4 or 20 seconds) | Simpler than a permanent connection, and works in every mobile network |
| Each reel is made in its own process | It can be stopped completely, and a crash does not take the worker down |
| The drawn video is kept in pieces of 2 seconds | After a correction only the changed seconds are drawn again (idea 4 of the speed list) |
| The web app has no secret Supabase key | It acts as the logged-in user, so a mistake in a page cannot show data of someone else |
| Vercel's functions run in Dublin | The database is in Ireland, and a page asks it several times. The phone asks Vercel only once |
| Settings for Vercel are in the repository | Less to click, nothing to forget, and the worker's large packages are not installed there |
| The build in Vercel stops when a value is missing, or a key of the worker is there | A mistake shows at once and in plain words, not later on the phone. AI keys do not lie where nobody needs them |
| The worker itself keeps the Mac awake | One command, and it can never stay awake by mistake after the worker has ended |
| Own small code for R2 on top of `aws4fetch` | Only a few questions are needed; the official AWS package is many times larger |

## 11. Known issues and next steps

**To decide or check by the owner**

- **Put the web app online:** the steps in section 8, then the phone test there.
- **Vercel Pro** before the app is used for clients, see section 8.
- The Supabase project is in Ireland. From India, a page therefore opens a little slower than with a project in Mumbai (about 0.2 seconds, estimated). A project cannot move, so changing this means a new project in Mumbai and `bom1` in `web/vercel.json`. If wanted, best before real client data is in it.
- Watch `/out/phase4-test/reel.mp4`, the first reel made in the browser with the real AI services. The word "Lane" is marked as doubtful there.
- **When Gemini is busy:** accept the wait, or pay about Rs 3 to 4 more per reel for Google's "priority" lane? See "Known problems".
- Second reel: the video shows one blue cloth, the photo a stack of 12 handkerchiefs. Do Rs 3,000 and Buy 1 Get 1 Free fit that stack?
- Second reel: the speaker says the details are below, but name and phone are empty. Put them in the Instagram caption.
- Doubtful words are marked `CHECK` in `/out/final-test/words.txt`. Also check the spelling of the place name there.
- The credit for the music must go in the Instagram caption.
- Are the sound effects quiet enough? This can only be judged by ear.

- **The GitHub repository is public** (seen 2026-12-22): anyone can read the code and this document. To change it: GitHub, Settings, General, Danger Zone, Change visibility. Until then, write no client details here.

**Known problems**

- **The live site itself is not tested yet**, because it does not exist before the owner's steps. Tested on this Mac: Vercel's own build program with these settings, the packages for Linux, and the finished build together with `npm run worker` as two separate programs, with the real bucket and a normal browser.
- **No whole reel has gone through the real Supabase project yet.** Its settings are all ok, but the table was still empty on 2026-12-23. The queue was tested with a stand-in that uses the same kind of database and the real SQL file. The first free test reel proves it.
- If the repository is made private while the Vercel plan is Hobby, Vercel refuses new versions until the commits carry an email address that belongs to the owner's GitHub account. Now they carry an automatic one from this Mac.
- For Supabase, all logins of the live site come from the same few addresses. It allows 30 at once and 150 in 5 minutes, which is plenty for one user.
- A finished reel has about 40 MB for 35 seconds. That is a lot for mobile data. Planned for Phase 6: a lighter file for watching, the full one for download.
- Which music is used cannot be chosen in the web app, only on or off.
- Old browsers may show no preview for a HEIC photo or an HEVC video. The reel itself is not affected.
- When the face fills the picture, there is little room for graphics, so the price and offer below the chin are small. Hold the phone further away.
- Hindi with English is proven on the second clip. Hindi mixed into Odia has **not been proven yet**.
- The first clip has almost no free room at the start, so the hook touches the beard there.
- The program only warns when the product in the video differs from the photo.
- The AI plan varies between runs. For the second clip, the product scene was shortened and the place card added by hand in `edit.json`.
- Google's Gemini was overloaded on 2026-12-22. The main model (3.8 Flash) refused every time. The backup (3.6 Flash) gave all real answers, but refused once too. Late in the evening both refused the video question three times within 10 minutes (nothing billed). After 10 minutes of rest one press on Retry was enough: the backup answered in 33 seconds. When both refuse, wait a few minutes and run the same command again, or press Retry in the web app; answers that were already paid for are used again. This is a lack of room at Google that hits all customers, not a limit of our account. Two ideas, to be decided by the owner: (1) when both refuse three times, make the reel without Gemini's look at the video, and say so on the page; (2) Google's "priority" lane: such requests are not turned away when it is busy. It works with both of our models and is one extra word in the request (`service_tier`), but Gemini then costs 75 to 100% more, about Rs 3 to 4 per reel (Google's page "Priority inference", in preview, read on 2026-12-23).
- The answer in pieces is proven with the backup model only, because the main model refused. Both use the same connection.
- Noise reduction can differ very slightly between two runs of the same clip (seen once in 5 runs, about 44 dB below the voice, so it should not be audible). It was already so before. A re-render always uses the saved sound.
- "Exact" word times inside a phrase come from Sarvam and cannot be measured separately.
- Each reel now needs more disk space: about 167 MB instead of 65 MB for a 33 s clip (cut video 58 MB, colour-corrected video 68 MB, finished reel 41 MB). `graded-<code>.mp4` can be deleted at any time.
- With real AI answers the template has only been tested with one photo at a time, one logo and upright videos. Two photos were tried with sample answers.
- If the speaker says another price than `brand.json`, the program only warns. The owner must decide.
- Only two real clips have been tested. Both are quiet, SDR, 478x850 and recorded indoors. HDR, landscape, rotated and noisy cases and HEIC photos were tested with generated or altered files, not with real ones from an iPhone.
- In very loud noise (voice only about 4 dB above the room) a soft "hmm" can still be cut. Word times from Phase 2 can improve this.
- Noise reduction makes soft word endings a little softer. It lowers steady noise only, not voices, horns or music.
- An upright 9:16 video has little spare picture, so a face near the edge moves towards the centre but does not reach it.
- Low-resolution video, such as clips sent through WhatsApp, looks soft at 1080x1920. Use the original file.
- `npm run worker` cannot keep a MacBook awake with the lid closed. Keep it open and plugged in.
- Sharing a video file from the browser needs HTTPS, so Share can only be tested on the live site.

### Next steps

1. **Phase 5, the owner's part:** the steps in "Put the web app online" (section 8), a free test reel, then the phone test over mobile data. The worker stays on the Mac, because video work must never run on Vercel.
2. **Phase 6:** the templates "Offer" and "Shop intro", a lighter video for watching, speed, errors and empty screens, and a short checklist for showing it to a client.

### Phases

| Phase | Build | Done when |
| --- | --- | --- |
| 0 (built) | Plan and documents | Plan approved |
| 1 (built) | Command line: video in, pauses removed, 9:16 MP4 out | No chopped words on test clips |
| 2 (built) | Sarvam transcript and Remotion captions | Hindi, Hinglish and Odia captions are correct |
| 3 (built, owner to approve the reel) | Gemini, Claude plan, photos, logo, music, one template | The reel is postable |
| 4 (built) | Web app, Supabase, R2, job queue, all pages, corrections | A reel can be made from the browser |
| 5 (code ready, the owner puts it online) | Vercel and phone testing on mobile data | Works from the phone away from home |
| 6 | Other two templates, polish | Ready to show a client |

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
| 2026-12-23 | **Phase 4: the web app on this Mac.** Pages for login, reels, new reel, one reel, and businesses. Database with Row Level Security and a job queue. Private files in R2 with links that run out, uploads in parts. A worker that takes each job once, takes over stuck ones and deletes old files. iPhone HDR video and HEIC photos. Corrections draw only the changed seconds. Costs per reel, daily limit. New commands `dev`, `worker` and `check`, new settings `DAILY_REEL_LIMIT` and `APP_URL`. Errors in plain words in the whole pipeline. Tests also cover the database, uploads and stopping a job | Owner request, Phase 4 | `web/`, `supabase/`, `scripts/`, `shared/`, `worker/src/worker.ts`, `job.ts`, `pieces.ts`, `plain.ts`, `web-files.ts`, smaller changes in most files of `worker/`, `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `PROJECT.md` |
| 2026-12-23 | **Phase 5, code side: ready for Vercel.** Settings for Vercel in the repository (Next.js, only the packages of the web app, Dublin, Node 24). The build stops when one of the six values is missing or a key of the worker is there. `npm run worker` keeps the Mac awake and warns about a second worker. `npm run check` also tests the live site and prints the finished CORS text. One list of settings instead of four. Fixed: with `npm run worker`, Ctrl+C arrived twice and ended the worker too early, and closing the window did the same. The app then said "online" for up to 45 seconds, and a reel in progress could be given back only after 2 minutes. Steps for going online and the phone test written down | Owner request, Phase 5 | `web/vercel.json`, `web/package.json`, `web/next.config.ts`, `shared/settings.ts`, `shared/storage.ts`, `shared/test/`, `scripts/`, `worker/src/worker.ts`, `job.ts`, `reel.ts`, `package.json`, `package-lock.json`, `.env.example`, `PROJECT.md` |
