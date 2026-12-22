# AI Reel Maker

**Status (2026-12-22): Phase 0, plan awaiting approval. No application code exists yet.** Everything below describes what will be built. Items marked **[proposed]** differ from, or add to, the original build prompt and need the owner's approval.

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
/worker                video pipeline and Remotion templates (from Phase 1)
/worker/assets/music   licensed music tracks (not in Git)
/worker/samples        test clips (not in Git)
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
  - **[proposed]** extra columns: `cut_video_key` (re-render needs it after raw footage is deleted), `cut_list` (which parts were kept), `music_track`, `claimed_at` (to detect stuck jobs), `job_type` (`full` or `rerender`)
- `cost_logs`: id, reel_id, service, units, estimated_cost_inr, created_at
- `worker_status`: id, last_seen_at

Statuses: `uploading, queued, preparing, transcribing, analysing, planning, rendering, done, failed`.

The worker claims jobs with a SQL function (`FOR UPDATE SKIP LOCKED`), sends a heartbeat every 15 seconds, runs one job at a time and resets stuck jobs. Maximum 3 attempts.

## 6. Pipeline

Each step saves its result, so a retry continues from the failed step and does not pay twice.

1. **Prepare**: fix rotation, convert HEVC/HDR to H.264 SDR 30 fps, normalise audio, extract 16 kHz mono WAV.
2. **Find pauses**: FFmpeg `silencedetect`. Default: longer than 0.5 s, keep 0.12 s padding.
3. **Transcribe**: chunks under 30 s, Sarvam REST, `timestamp_granularity=word`. `translit` for English letters, `codemix` for native script. Words that come back without a time are estimated from their neighbours.
4. **Analyse [proposed: moved before Cut]**: low-resolution copy to Gemini. Returns weak or repeated takes, product moments, photo descriptions.
5. **Cut**: remove pauses, clear repeats and safe filler words in one pass, never inside a word. Recalculate word times. Save the cut video.
6. **Plan**: Claude returns JSON matching the edit plan schema. Zod checks it. One retry, then a clear failure.
7. **Render**: Remotion, 1080x1920, 30 fps.
8. **Finish**: thumbnail, upload, mark done, delete temp files.

Vertical video is scaled and centred on the face. Landscape video sits over a blurred background. **[proposed]** Face position comes from a free local face detector, not Gemini.

Re-render uses only the saved cut video, transcript and edit plan.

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

Price, offer, phone and address come only from typed fields. Empty fields are left out. **[proposed]** Code inserts these values itself; Claude chooses only when they appear.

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

Names (see `.env.example`): `MOCK_AI`, `FFMPEG_PATH`, `FFPROBE_PATH`, `SILENCE_MIN_SECONDS`, `SILENCE_PADDING_SECONDS`, `SILENCE_THRESHOLD_DB`, `SARVAM_API_KEY`, `SARVAM_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

From zero on a Mac:

1. Install Node.js 24 and Homebrew.
2. `brew install ffmpeg-full` (the normal `ffmpeg` build lacks the `zscale` filter needed for HDR phone video).
3. `cp .env.example .env.local` and fill in the values.

Checklist by phase:

- [ ] Phase 1: 3-5 test clips in `worker/samples`; Git name and email set
- [ ] Phase 2: Sarvam key
- [ ] Phase 3: Gemini key with billing on; Claude API key with credit; licensed music; sample logo and photos
- [ ] Phase 4: Supabase project and one user, public sign-ups off; R2 subscription, private bucket, API token
- [ ] Phase 5: Vercel account, GitHub repository (private)

## 9. Run, test, deploy

Nothing to run yet. Planned: `npm run dev` starts web and worker; a second command starts only the worker under `caffeinate`. Only `/web` is deployed to Vercel.

## 10. Decisions and reasons

| Decision | Reason |
| --- | --- |
| Worker separate from web app | Video work is too long and heavy for Vercel functions |
| R2 instead of Supabase Storage | Supabase's free plan limits files to 50 MB |
| Paths to FFmpeg come from env | `ffmpeg-full` is not on the normal path, and Linux paths differ |
| New Supabase key types | Supabase is retiring the old `anon` and `service_role` keys in early 2027 |

Awaiting approval: see every **[proposed]** item above, plus:

- Caption script (English letters or native) is fixed per reel. Changing it needs another paid Sarvam call, which re-render must not make.
- Upload in parts, so a dropped mobile connection does not restart a 500 MB upload.
- TypeScript 6 rather than 7, because some tools do not yet support 7.

## 11. Known issues and next steps

- Git has no name/email set on this Mac, so commits will fail until it is set.
- `silencedetect` may miss pauses in a noisy shop. Tune on real clips in Phase 1, then use word times in Phase 2.
- `caffeinate` does not keep a MacBook awake with the lid closed. Keep it open and plugged in.
- Sharing a video file from the browser needs HTTPS, so Share can only be tested on a phone after Phase 5. Download works before that.
- Next: owner approves the plan, then Phase 1.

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
