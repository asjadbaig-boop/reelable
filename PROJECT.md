# AI Reel Maker

**Status (2026-12-22): Phase 1 approved. Phase 2 built, but NOT finished: Sarvam has not been tried yet because there is no key.** Captions have only been seen with sample words. The AI edit plan, web app, Supabase, R2 and Vercel are still a plan.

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
/worker/remotion       captions, drawn with Remotion
/worker/test           automatic tests
/worker/assets/models  two small local models: voice detector, face detector
/worker/assets/music   licensed music tracks (not in Git)
/test-clips            sample videos (not in Git)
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

Built so far: steps 1, 2, 3 and 5, and the captions part of step 7. Sarvam hears the original sound before cutting, so its words can protect speech. The full pipeline will save each step's result, so a retry continues from the failed step and does not pay twice.

1. **Prepare**: fix rotation, convert HEVC/HDR to H.264 SDR 30 fps, normalise audio, extract 16 kHz mono WAV.
2. **Find pauses**: local voice detector plus measured background noise (see "The cutter"). Default: longer than 0.5 s, keep 0.12 s padding.
3. **Transcribe**: chunks under 30 s, Sarvam REST, `timestamp_granularity=word`. `translit` for English letters, `codemix` for native script. Words that come back without a time are estimated from their neighbours.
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
| `pages.ts` | Groups words into short lines: up to 4 words or 20 letters, new line at pauses and sentence ends |
| `captions.ts` and `/worker/remotion` | Draws the video; the sound is copied unchanged |
| `sarvam-test.ts` | `npm run sarvam-test`: compares 3 language settings in both scripts on one clip |

Fillers ("hmm", "umm") never appear in captions, and are cut from the video only when there is space on both sides. Files made with sample words have `MOCK` in their name.

### Edit plan schema

```json
{
  "style": "new_arrival",
  "hook": "New silk sarees",
  "overlays": [
    {"type": "headline", "text": "New silk sarees", "start": 0.0, "end": 2.5},
    {"type": "photo", "photoIndex": 0, "start": 6.0, "end": 9.0},
    {"type": "price", "text": "Rs 1,299", "start": 9.5, "end": 12.0}
  ],
  "zooms": [{"start": 3.0, "end": 5.0, "scale": 1.12}],
  "highlightWords": ["silk", "offer"],
  "endCard": {"cta": "DM to order"}
}
```

Price, offer, phone and address come only from typed fields. Empty fields are left out. Code inserts these values itself; Claude chooses only when they appear.

### Templates

`new_arrival` (bright headline, photo cards, elegant), `offer` (bold price badge, strong colour, quick zooms), `shop_intro` (calm, logo and address). All share word-by-word captions, corner logo, photos, end card, Instagram safe area, and Noto Sans / Devanagari / Oriya fonts. Music is lowered under speech; an empty music folder means no music.

## 7. Outside services

Checked on 2026-12-22. Prices change, so check again before relying on them.

| Service | Use | Why | Price seen |
| --- | --- | --- | --- |
| Sarvam `saaras:v4` | Speech to text | Hindi, Odia and mixed speech, word times, Latin or native script | Rs 0.49/min + GST |
| Gemini `gemini-3.8-flash` | Video understanding | Accepts video directly | Per 1M tokens: $0.75 in / $3.75 out until 2026-12-31, then $1.50 / $7.50 |
| Claude `claude-sonnet-5-6` | Edit plan | Follows a strict JSON format | Per 1M tokens: $2 in / $10 out |
| Claude `claude-haiku-5-5` | Cheaper option | Same API | Per 1M tokens: $0.10 in / $0.50 out |
| Remotion | Render | Video made with React, runs locally | Free for individuals and companies up to 3 employees |
| Supabase | Login, database | Free plan is enough | Free; pauses after 1 week of inactivity |
| Cloudflare R2 | Files | No download charges, no 50 MB limit | 10 GB free |
| Vercel | Hosts `/web` | Simple Next.js hosting | Hobby is non-commercial only; Pro is $20/month |

Odia's Sarvam language code is `od-IN`. Automatic detection is `unknown`.

Package versions seen: Next.js 16.5.3, React 19.3.1, Remotion 4.0.551, Tailwind 4.3.5, Zod 4.6.7.

## 8. Setup and environment variables

Names (see `.env.example`): `MOCK_AI`, `FFMPEG_PATH`, `FFPROBE_PATH`, `SILENCE_MIN_SECONDS`, `SILENCE_PADDING_SECONDS`, `SILENCE_NOISE_DB`, `RAW_RETENTION_DAYS`, `CUT_RETENTION_DAYS`, `SARVAM_API_KEY`, `SARVAM_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

From zero on a Mac:

1. Install Node.js 24 and Homebrew.
2. `brew install ffmpeg-full` (the normal `ffmpeg` build lacks the `zscale` filter needed for HDR phone video).
3. `cp .env.example .env.local` and fill in the values. Phase 1 needs no keys. The file is only needed for HDR video, because it points to `ffmpeg-full`.
4. `npm install`

Checklist by phase:

- [ ] Phase 1: test clips in `test-clips` (one so far; an iPhone HDR clip and a real shop clip are still wanted); Git name and email set
- [ ] Phase 2: Sarvam key in `.env.local`, and `MOCK_AI=false`
- [ ] Phase 3: Gemini key with billing on; Claude API key with credit; licensed music; sample logo and photos
- [ ] Phase 4: Supabase project and one user, public sign-ups off; R2 subscription, private bucket, API token
- [ ] Phase 5: Vercel account, GitHub repository (private)

## 9. Run, test, deploy

```
npm run cut -- "test-clips/my video.mp4"                   # normal
npm run cut -- "test-clips/my video.mp4" --preset gentle   # or tight
npm run cut -- --help                                      # all options
npm run sarvam-test -- "test-clips/my video.mp4"           # compare Sarvam settings (about Rs 1.50)
npm run captions -- "test-clips/my video.mp4"              # cut and add captions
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
- **The speech is mixed Odia and Hindi, often in one sentence.** **Not tested with Sarvam yet.** Run `npm run sarvam-test` as soon as the key is there, choose the language setting, then check real captions. One known risk: with one language set, Hindi words may be written in Odia letters, or the other way round.
- Only one real clip has been tested. It is quiet, SDR, 478x850 and recorded indoors. HDR, landscape, rotated and noisy cases were tested with generated or altered videos, not real ones.
- In very loud noise (voice only about 4 dB above the room) a soft "hmm" can still be cut. Word times from Phase 2 can improve this.
- Noise reduction makes soft word endings a little softer. It lowers steady noise only, not voices, horns or music.
- An upright 9:16 video has little spare picture, so a face near the edge moves towards the centre but does not reach it.
- Low-resolution video, such as clips sent through WhatsApp, looks soft at 1080x1920. Use the original file.
- `caffeinate` does not keep a MacBook awake with the lid closed. Keep it open and plugged in.
- Sharing a video file from the browser needs HTTPS, so Share can only be tested on a phone after Phase 5. Download works before that.
- Next: add the Sarvam key, run the comparison, choose the settings, check real captions, then Phase 3.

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
