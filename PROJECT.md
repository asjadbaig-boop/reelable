# AI Reel Maker

**Status (2026-12-22): Phase 3 built, waiting for the owner to watch the reel.** One command turns the test clip into a finished "New arrival" reel. The web app, Supabase, R2 and Vercel are still a plan.

## 1. What it is and who it is for

A mobile-first web app. A shop owner (first target: cloth sellers in India) supplies a raw phone video of themselves talking, a few product photos, a logo and a business name. The app returns a finished 9:16 reel (1080x1920 MP4) with pauses removed, captions, text graphics, photos, logo, music and an end card.

For the MVP the app's owner is the only user. They visit clients, upload from their phone and show the result.

## 2. Architecture and data flow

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
/web                   Next.js app (Phase 4)
/worker/src            video pipeline (Phase 1: the cutter)
/worker/remotion      the New arrival template; reusable parts are in /worker/remotion/parts
/worker/test           automatic tests
/worker/assets/models  two small local models: voice detector, face detector
/worker/assets/music   licensed music tracks (not in Git, from Phase 4)
/test-clips            sample videos (not in Git)
/test-assets           logo, products, music, brand.json (not in Git)
/out                   finished videos and their JSON files (not in Git)
/shared                types, edit plan schema, prices
/supabase/migrations   SQL migrations (Phase 4)
PROJECT.md  CLAUDE.md  .env.example  .gitignore
```

One repository using npm workspaces. One `.env.local` in the root serves both the web app and the worker.

## 4. Pages

| Page | What it does |
| --- | --- |
| `/login` | Email and password. No sign-up. Every other page needs login |
| `/` | Editor online/offline, "Make new reel", recent reels, Retry for failed ones |
| `/new` | Business, video (MP4/MOV, max 3 min and 500 MB), 0-6 photos, price, offer, language, captions, style, music |
| `/reels/[id]` | Progress, then player, before/after, share, download, fix and re-render, closed "Details" with time and cost |
| `/businesses` | Name, logo, brand colour, phone/WhatsApp, address, default language |

Designed for a 390 px wide phone first. Large buttons, simple words, light theme, one accent colour.

## 5. Database

Row level security on every table.

- `businesses`: id, owner_id, name, logo_key, brand_color, phone, address, default_language, created_at
- `reels`: id, owner_id, business_id, status, progress, raw_video_key, photo_keys, price, offer, language, caption_script, style, music_on, transcript, analysis, edit_plan, output_key, thumbnail_key, error_message, attempts, created_at, updated_at
  - extra columns: `cut_video_key` (re-render needs it after raw footage is deleted), `cut_list` (which parts were kept), `music_track`, `claimed_at` (to detect stuck jobs), `job_type` (`full` or `rerender`)
- `cost_logs`: id, reel_id, service, units, estimated_cost_inr, created_at
- `worker_status`: id, last_seen_at

Statuses: `uploading, queued, preparing, transcribing, analysing, planning, rendering, done, failed`.

The worker claims jobs with a SQL function (`FOR UPDATE SKIP LOCKED`), sends a heartbeat every 15 seconds, runs one job at a time and resets stuck jobs. Maximum 3 attempts.

## 6. Pipeline

Built so far: steps 1 to 7, on the command line. Sarvam hears the original sound before cutting, so its words can protect speech. The full pipeline will save each step's result, so a retry continues from the failed step and does not pay twice.

1. **Prepare**: fix rotation, convert HEVC/HDR to H.264 SDR 30 fps, normalise audio, extract 16 kHz mono WAV.
2. **Find pauses**: local voice detector plus measured background noise (see "The cutter"). Default: longer than 0.5 s, keep 0.12 s padding.
3. **Transcribe**: chunks under 30 s, Sarvam REST, `timestamp_granularity=word`. `translit` for English letters, `codemix` for native script, `verbatim` for native script word for word. Words that come back without a time are estimated from their neighbours.
4. **Analyse**: low-resolution copy to Gemini. Returns weak or repeated takes, product moments, photo descriptions.
5. **Cut**: remove pauses, clear repeats and safe filler words in one pass, never inside a word. Recalculate word times. Save the cut video.
6. **Plan**: Claude returns JSON matching the edit plan schema. Zod checks it. One retry, then a clear failure.
7. **Render**: Remotion, 1080x1920, 30 fps.
8. **Finish**: thumbnail, upload, mark done, delete temp files.

Vertical video is scaled and centred on the face. Landscape video sits over a blurred background. Face position comes from a free local face detector, not Gemini.

Re-render uses only the saved cut video, transcript and edit plan.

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

`npm run captions -- "test-clips/<file>"`. It cuts, transcribes, moves the word times to the cut video and draws the captions.

| File | Job |
| --- | --- |
| `sarvam.ts` | Sends speech in parts under 28 s, tries again when Sarvam is busy, sample words for `MOCK_AI=true` |
| `listen.ts` | Remembers each transcript in `/out/cache`, so the same clip is never paid for twice |
| `transcript.ts` | Missing word times, protecting words, removing fillers, moving times |
| `pages.ts` | Groups words into short lines: up to 4 words or 20 letters, new line at sentence ends and at pauses, also pauses that were cut out |
| `captions.ts` and `/worker/remotion` | Draws the video; the sound is copied unchanged |
| `sarvam-test.ts` | `npm run sarvam-test`: compares 3 language settings in both scripts on one clip |

Letters are chosen with `--script`: `english` (default), `native` (own script, but English words stay in English letters and numbers become digits such as ₹50), or `exact` (own script, word for word, numbers as spoken). For the first clip, which mixes Odia and Hindi, use `--language odia --script exact`. The Hindi setting rewrote Odia speech as Hindi, so do not use it for Odia speakers.

Each caption is one line, 400 px from the bottom, with smaller letters when the line is long. Instagram publishes no exact margins for normal Reels, so check on a phone. When the speaker holds the phone very close, the line can still touch the chin or beard.

Fillers ("hmm", "umm") never appear in captions, and are cut from the video only when there is space on both sides. Files made with sample words have `MOCK` in their name.

### Caption language rule (standing rule)

**Each word appears in the language it was spoken in: Odia in Odia script, Hindi in Devanagari, English in English letters. Never translate or swap scripts, even within one sentence.**

No single Sarvam setting does this, so three answers are combined (`language.ts`):

1. Sarvam `verbatim` with the Odia setting gives the words and their times.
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
- `--keep-all`: cut nothing that was said


| File | What it is |
| --- | --- |
| `reel.mp4` | The finished reel |
| `words.txt` | Every word with its language. Correct the text, then re-render |
| `edit.json` | The plan, colour, music. Can be changed by hand |
| `before-after.jpg` | Colour: top row before, bottom row after |
| `cost.json` | What each service cost for this reel, and the seconds of the last run |
| `analysis.json`, `state.json`, `cut.mp4`, `cut.json` | Needed for a re-render, do not change |

`npm run rerender -- <name>` draws it again from these files, `brand.json` and the photos. It removes the keys from memory first, so it cannot call a paid service. A full run keeps old `words.txt` and `edit.json` as `...-before-<date>`. All AI answers are remembered in `/out/cache`.

| Code | Job |
| --- | --- |
| `reel.ts` | Runs the steps in order |
| `gemini.ts`, `analyse.ts` | Gemini connection (nothing stored, backup model when busy) and the video question. Small copies are sent |
| `planner.ts`, `/shared/plan.ts` | Claude's rules, one retry with the reasons, Zod forms |
| `timeline.ts` | Word numbers to times; refuses plans that break the rules |
| `layout.ts` | Places on the screen, safe area, keeping the face free |
| `cutout.ts` | Takes a plain background off the product photo and logo, on this computer. Not clean: the photo is shown on a card |
| `sfx.ts` | Sound effects calculated by our own code (no recordings, no licence), timed to the graphics |
| `grade.ts`, `music.ts`, `assets.ts`, `render-reel.ts` | Colour, sound, logo and files, stills, final video |
| `mock.ts` | Sample answers for `MOCK_AI=true` |

**The AI plans, our code draws.** Claude gives word numbers, never times, prices or claims. The hook can only be the owner's offer, the owner's price, or the speaker's own words. The call to action comes from a fixed list. A sound or remark after the last word of the message is cut and printed. A weak take is cut only when Gemini is at least 80% sure and Claude agrees; `--keep-all` brings it back for free.

**Face and product stay free.** In the product scene the speaker moves into their own window. Product scenes and offer strips are refused at moments when the product is visible in the video. Hook, strip and large words go to the free room above the head or below the chin, worked out from the face in every moment. The logo takes the top corner that is freer. When the face comes close to the camera, the picture moves up so the captions stay below the beard; the strip left at the bottom is filled with a soft stretch of the picture, behind Instagram's own text. Hair may be cropped or touched, the face may not. When there is no free room, the program prints "Look at ..." with the times.

**`brand.json`**: `businessName`, `price`, `offer`, `phone`. An empty field is hidden. Text is shown exactly as typed.

**Colour** (`edit.json`, `grade`): `on`, `exposure` (1 = unchanged), `contrast`, `warmth` (0 = unchanged), `saturation`. Measured from the skin, with small limits. Product photos are never changed.

**Sound effects** (`edit.json`, `effects`): `on`, `volume` (1 = normal, 0 to 3).

**Music** (`edit.json`, `music`): `on`, `file`, `startSeconds`, `underSpeech`, `endCard` (loudness; the voice is -16). A track is used only when a `.txt` licence note with the same name is next to it. Current track: "Verano Sensual", Kevin MacLeod, incompetech.com, CC BY 4.0. **The credit in the note must go in the Instagram caption.**

### Edit plan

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

`new_arrival` (**built**, see the parts above), `offer` (bold price badge, strong colour, quick zooms), `shop_intro` (calm, logo and address). All share word-by-word captions, corner logo, photos, end card, Instagram safe area, and one font: Poppins for English and Hindi, Noto Sans Oriya for Odia. Music is lowered under speech; an empty music folder means no music.

## 7. Outside services

Checked on 2026-12-22. Prices change, so check again before relying on them.

| Service | Use | Why | Price seen |
| --- | --- | --- | --- |
| Sarvam `saaras:v4` | Speech to text | Hindi, Odia and mixed speech, word times, Latin or native script | Rs 0.49/min + GST |
| Gemini `gemini-3.8-flash` | Video understanding | Accepts video directly | Per 1M tokens: $0.75 in / $3.75 out until 2026-12-31, then $1.50 / $7.50 |
| Gemini `gemini-3.6-flash` | Backup when 3.8 is overloaded | Same questions, same price | Same as 3.8 |
| Claude `claude-sonnet-5-6` | Edit plan | Follows a strict JSON format | Per 1M tokens: $2 in / $10 out |
| Claude `claude-haiku-5-5` | Cheaper option | Same API | Per 1M tokens: $0.10 in / $0.50 out |
| Remotion | Render | Video made with React, runs locally | Free for individuals and companies up to 3 employees |
| Supabase | Login, database | Free plan is enough | Free; pauses after 1 week of inactivity |
| Cloudflare R2 | Files | No download charges, no 50 MB limit | 10 GB free |
| Vercel | Hosts `/web` | Simple Next.js hosting | Hobby is non-commercial only; Pro is $20/month |

Odia's Sarvam language code is `od-IN`. Automatic detection is `unknown`.

Package versions seen: Next.js 16.5.3, React 19.3.1, Remotion 4.0.551, Tailwind 4.3.5, Zod 4.6.7.

## 8. Setup and environment variables

Names (see `.env.example`): `MOCK_AI`, `FFMPEG_PATH`, `FFPROBE_PATH`, `SILENCE_MIN_SECONDS`, `SILENCE_PADDING_SECONDS`, `SILENCE_NOISE_DB`, `RAW_RETENTION_DAYS`, `CUT_RETENTION_DAYS`, `SARVAM_API_KEY`, `SARVAM_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

From zero on a Mac:

1. Install Node.js 24 and Homebrew.
2. `brew install ffmpeg-full` (the normal `ffmpeg` build lacks the `zscale` filter needed for HDR phone video).
3. `cp .env.example .env.local` and fill in the values. Phase 1 needs no keys. The file is only needed for HDR video, because it points to `ffmpeg-full`.
4. `npm install`

Checklist by phase:

- [ ] Phase 1: test clips in `test-clips` (one so far; an iPhone HDR clip and a real shop clip are still wanted); Git name and email set
- [x] Phase 2: Sarvam key in `.env.local`, and `MOCK_AI=false`
- [x] Phase 3: Gemini key with billing on; Claude API key with credit; licensed music; sample logo and photos
- [ ] Phase 4: Supabase project and one user, public sign-ups off; R2 subscription, private bucket, API token
- [ ] Phase 5: Vercel account, GitHub repository (private)

## 9. Run, test, deploy

```
npm run cut -- "test-clips/my video.mp4"                   # normal
npm run cut -- "test-clips/my video.mp4" --preset gentle   # or tight
npm run cut -- --help                                      # all options
npm run sarvam-test -- "test-clips/my video.mp4"           # compare Sarvam settings (about Rs 1.50)
npm run captions -- "test-clips/my video.mp4"              # cut and add captions
npm run reel -- "test-clips/my video.mp4" --name shop1     # finished reel (about Rs 6-9 for a 30 s clip)
npm run rerender -- shop1                                  # again after corrections, free
npm run rerender -- shop1 --stills                         # only pictures of the key moments, about 15 s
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
| Stills before the full render | Layout faults are found in 15 s instead of a minute |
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

- Git has no name/email set on this Mac, so commits will fail until it is set.
- Hindi with English is proven on the second clip. Hindi mixed into Odia has **not been proven yet**.
- The first clip has almost no free room at the start, so the hook touches the beard there.
- Word times and cues were measured, but how the sound effects feel has to be judged by ear.
- The second clip shows one blue cloth, the photo a stack of 12 handkerchiefs. The program only warns about such differences.
- The AI plan varies between runs. For the second clip, the product scene was shortened and the place card added by hand in `edit.json`.
- Gemini 3.8 Flash was overloaded on 2026-12-22, so 3.6 Flash gave the real answers.
- "Exact" word times inside a phrase come from Sarvam and cannot be measured separately.
- The template has only been tested with one photo at a time, one logo and upright videos.
- If the speaker says another price than `brand.json`, the program only warns. The owner must decide.
- Only two real clips have been tested. Both are quiet, SDR, 478x850 and recorded indoors. HDR, landscape, rotated and noisy cases were tested with generated or altered videos, not real ones.
- In very loud noise (voice only about 4 dB above the room) a soft "hmm" can still be cut. Word times from Phase 2 can improve this.
- Noise reduction makes soft word endings a little softer. It lowers steady noise only, not voices, horns or music.
- An upright 9:16 video has little spare picture, so a face near the edge moves towards the centre but does not reach it.
- Low-resolution video, such as clips sent through WhatsApp, looks soft at 1080x1920. Use the original file.
- `caffeinate` does not keep a MacBook awake with the lid closed. Keep it open and plugged in.
- Sharing a video file from the browser needs HTTPS, so Share can only be tested on a phone after Phase 5. Download works before that.
- Next: the owner watches the reel, corrects words, then Phase 4.

### Phases

| Phase | Build | Done when |
| --- | --- | --- |
| 0 | Plan and documents | Plan approved |
| 1 | Command line: video in, pauses removed, 9:16 MP4 out | No chopped words on test clips |
| 2 | Sarvam transcript and Remotion captions | Hindi, Hinglish and Odia captions are correct |
| 3 | Gemini, Claude plan, photos, logo, music, one template | The reel is postable |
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
