# AI Reel Maker

**Status on 2026-12-23: all six phases are finished, and the app is online with three templates.** Reels are made from the phone on the live site, in the browser on this Mac, or from the command line. The videos are always made on this Mac. The captions are in English only. The owner checked Phase 5 and Phase 6 on 2026-12-23. Two real reels were made from the phone so far.

## Start here

**Make a reel with the phone (live site)**

1. First time only: the steps in section 8, "Put the web app online".
2. On the Mac, run `npm run worker`. This is the editor. The Mac stays awake until Ctrl+C. Leave the window and the lid open and the charger connected.
3. On the phone, open the live address, log in and press "New reel". Choose the video, photos and logo, type price and offer, choose a style, and press "Make my reel". A sheet shows once more what will be in the reel. Press "Yes, make my reel".
4. Watch the reel. Below it you can choose another style and correct words, price or offer. Press "Make the reel again". That is free.

**Make a reel with everything on this Mac**

1. First time only: do the four settings in section 8. `npm run check` says what is still missing. It is free and never shows a key.
2. Run `npm run dev`. It starts the web app and the editor together. Leave the window open.
3. Open http://localhost:3000 and go on as in steps 3 and 4 above. Ctrl+C in the window stops everything.

Use only one of the two commands at a time, because both take reels from the same queue.

A real reel costs about Rs 5 to 8. To try everything for free, write `MOCK_AI=true` in front: `MOCK_AI=true npm run worker`. The AI does not listen then, so the captions are only sample text ("Sample caption only"), never what was really said. The page of the reel says so.

**Make a reel from the command line**

1. Put the raw video in `/test-clips`. Use the original phone file, not one sent through WhatsApp.
2. Put the shop's files in `/test-assets` (see the table below).
3. Check that `.env.local` has the three AI keys and that `MOCK_AI` is not `true`.
4. Run:
   ```
   npm run reel -- "test-clips/my video.mp4" --name shop1 --photo my-photo
   ```
5. Watch `/out/shop1/reel.mp4`. Correct words in `/out/shop1/words.txt`, then run `npm run rerender -- shop1`. That is free. The same in another style: `npm run rerender -- shop1 --template offer`.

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

`brand.json` looks like this. An empty field is hidden. Text is shown as typed, only amounts of money get the Indian form (`3000` becomes ₹3,000), and nothing else is ever claimed:

```json
{ "businessName": "", "price": "₹3,000", "offer": "Buy 1 Get 1 Free", "phone": "", "address": "" }
```

The videos, `/test-assets`, `/worker/assets/music`, `/out` and `.env.local` exist only on this Mac. **GitHub is not a backup of them.**

## Client demo checklist

One page, for showing the app in a shop. Plan about 10 minutes for one reel: filming, typing and uploading, then 2 to 3 minutes of waiting.

**The day before**

- [ ] On the Mac: `npm run check`. Everything must be ok
- [ ] One reel from the phone over mobile data. Free with `MOCK_AI=true npm run worker`. Then stop it with Ctrl+C
- [ ] Credit left at Sarvam, Google and Claude. A reel costs about Rs 5 to 8. The limit is 10 new reels a day
- [ ] Save one good finished reel on the phone. It is the backup when there is no internet in the shop

**Before leaving home**

- [ ] Mac: charger in, lid open, internet on, `npm run worker` running (without `MOCK_AI`)
- [ ] Phone, with Wi-Fi off: open the live address. It must say "Editor online"
- [ ] Phone: battery, free space, clean camera lens. Filming in 1080p is enough, 4K takes much longer to send

**In the shop, before filming**

- [ ] Ask the client for permission. Say openly: the video goes to AI services (Sarvam, Google, Claude) that make the captions and the plan. The raw video is deleted after 7 days, the finished reel stays
- [ ] "Businesses", "Add": name, phone, address and logo, spelled exactly as they should be in the reel
- [ ] Write down price and offer. The app shows only what you type and never invents anything. An empty field is hidden
- [ ] Take 1 to 3 photos of the same product that will be in the video, on a plain background

**Filming, about 30 seconds**

- [ ] Phone upright and a little further away: head and shoulders in the picture, free space above the head
- [ ] Light from the front, a quiet place, one person speaking. Hindi, Odia or English. The captions are always English
- [ ] Say hello and the name of the shop, hold the product up, say the price with the word "rupees", say where the shop is
- [ ] Use the original file. A video sent through WhatsApp loses quality

**Making the reel**

- [ ] "New reel": video, photos, business, price, offer. Style: "Offer" when there is a price or an offer, "New arrival" for a new product, "Shop intro" to present the shop
- [ ] "Make my reel", then **read the sheet together with the client** before "Yes, make my reel"
- [ ] It is ready about 2 to 3 minutes after the upload. Meanwhile play Before and After of a reel whose owner has agreed to that
- [ ] Read the captions together. Tap a wrong word to correct it. Look at "Please check". "Make the reel again" is free and takes about 40 seconds
- [ ] Show the same reel in another style: choose it below the video, "Make the reel again". Free, about 1 minute
- [ ] "Share" to WhatsApp or Instagram. Put the music credit into the caption of the post

**When something goes wrong**

| You see | Do this |
| --- | --- |
| "Editor offline" | Nothing is lost, the reel waits. Someone starts `npm run worker` on the Mac |
| The upload stops | Stay on the page and press "Retry". It goes on where it stopped |
| Today's limit is reached | Corrections still work. For more: a higher `DAILY_REEL_LIMIT` in `.env.local`, then start the worker again |
| No internet | Show the reel saved on the phone, film anyway, and send it later |

Before the app is used for paying clients, Vercel Pro is needed, see section 8.

## 1. What it is and who it is for

A mobile-first web app. A shop owner (first target: cloth sellers in India) supplies a raw phone video of themselves talking, a few product photos, a logo and a business name. The app returns a finished 9:16 reel (1080x1920 MP4) with pauses removed, English captions, text graphics, photos, logo, music and an end card.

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
/worker/remotion        what is drawn: one file for each of the three templates, captions, fonts, colours, movements
/worker/remotion/parts  what all templates share: the speaker's window, product picture, logo, fitting text, icons
/worker/previews        draws the small pictures of the templates for the web app (npm run previews), with an invented shop owner
/web/public/templates   these clips and pictures
/worker/assets/models   two small local models: voice detector, face detector
/worker/assets/music    music for the web app with its licence notes (not in Git)
/shared                 used by both sides: edit plan form (plan.ts), API prices (prices.ts), caption lines (pages.ts),
                        what a reel is, all limits and expected times (reels.ts), prices in Indian form (money.ts), file store (storage.ts), which setting belongs where (settings.ts)
/supabase/migrations    the database, each file run once in the SQL Editor of Supabase, in the order of the numbers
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
| `/` | All reels with picture, status and AI cost, "New reel", editor online/offline, how many reels were made today, AI cost of this month. Without any reel: three steps that explain how it works |
| `/new` | Video (MP4 or MOV, up to 3 minutes and 500 MB), business, up to 6 product photos (also HEIC), price, offer, address, style (template) with a small picture of each, music. Shows the upload of each file with the time that is left. "Make my reel" can be pressed before the uploads are finished. **Then a sheet shows shop name, price, offer, phone, address and style exactly as they will be in the reel**, and says when the editor is offline, today's limit is reached, or the chosen style has nothing to show ("Offer" without price and offer). Whoever changes something after that sees the sheet again |
| `/reels/[id]` | Live progress: every step with its usual time, and how long it still takes. Then Before/After player, Share, Download, notes, music credit, "Change your reel" and the AI cost. When it stopped: the reason in plain words, and Retry |
| `/businesses` | Name, logo, phone and address, saved once and used in every reel |

Designed for a phone first and checked from 320 to 1280 px wide. Light theme, one accent colour, Poppins for headings.

**Change your reel**, below the finished video: choose another style, correct words, price or offer, and press "Make the reel again". It is free, because the plan of the AI is the same for all templates and nothing is asked again.

**Corrections** of the captions: tap a word to change it, empty it to hide it. The captions are in English. Doubtful places are marked with the reason and with what was heard. The play button next to a line plays only that line. Price, offer, business name, phone and address can be changed too. What you type is used as it is, only amounts in the fields Price and Offer get the Indian form. A word can have up to 60 letters.

**Errors** are one plain sentence. Where trying again can help there is a "Retry": it goes on where an upload stopped, sends the reel again, or makes it again.

## 5. Database

Two files in `supabase/migrations`, each run once by hand: `0001_reels.sql`, and `0002_templates.sql` (address, the three templates, changing the template of a finished reel). The second one deletes nothing, and an older version of the app goes on working with it. Five tables, all with Row Level Security: a user sees only their own lines, and nobody sees anything without a login.

| Table | Holds |
| --- | --- |
| `businesses` | Name, phone, address, logo |
| `reels` | Details as typed, template, names of the files in R2, place in the queue, result, words and plan for corrections |
| `cost_logs` | One line for each paid AI answer. Stays when a reel is deleted |
| `worker_status` | When the worker was last heard from. "Editor online" = in the last 45 seconds |
| `settings` | The daily limit |

A user can only open an empty reel. Everything after that goes through three functions that check first: `submit_reel` (files, business, daily limit), `fix_reel` (corrections and another template) and `retry_reel`.

Statuses: `uploading`, `queued`, `working`, `done`, `failed`.

Both `businesses` and `reels` have a column `language` from before the captions were in English only. Nobody reads it any more.

**The queue**

- `claim_reel` gives the oldest waiting reel to one worker (`FOR UPDATE SKIP LOCKED`), so no reel is made twice at the same time. One worker makes one reel after the other.
- The worker reports every 2 seconds while it works. When it is silent for 2 minutes, the reel is given out again. At most 3 tries.
- Each claim has a new secret number. A worker that has lost its claim stops and cannot change the reel any more.
- A busy Google or Claude never stops a reel, see "When an AI service is busy". Only Sarvam does, because without it there are no words: then the reel is tried again after 1 minute. After a crash it is tried again after 20 seconds. It is never tried again by itself when a useless answer was already paid for. Everything else stops at once and says why.
- A reel that takes more than 30 minutes is stopped. Ctrl+C, or closing the window, gives the reel back to the queue, which does not count as a try.

**Daily limit:** `DAILY_REEL_LIMIT` new reels for each user, 10 when empty, counted from midnight in India. Corrections and Retry do not count. The worker copies the number into the database when it starts. The page says when the limit is reached and switches the button off. The database checks it too, so a page that was opened earlier cannot get around it (both tested on 2026-12-23).

## 6. Pipeline

This is what `npm run reel` and the web app do, in order. "Paid" steps use an outside service; all others run free on the Mac.

| Step | What happens | Who does it |
| --- | --- | --- |
| 1. Prepare | Turn upright, 30 fps, normal colours, take out the sound | FFmpeg |
| 2. Find speech | Voice detector and measured room noise | Silero (local) |
| 3. Words | Every spoken word with its time, in any language, from the original sound. At the same time a second hearing, which Sarvam translates into English by itself | **Sarvam** (paid) |
| 4. English captions | Writes the English for each phrase from these two. Marks doubtful places `CHECK` | **Claude** (paid) |
| 5. Watch, at the same time as step 4 | Weak takes, times when the product is visible, whether each product photo fits the video, warnings | **Gemini** (paid). When it is busy, **Claude** looks at still pictures instead |
| 6. Plan | Which graphics on which words. Checked by code, which also mends small slips | **Claude** (paid) |
| 7. Cut | Pauses, "hmm", weak takes and remarks after the end go, in one pass. Noise reduction, volume, 9:16 | FFmpeg |
| 8. Faces and colour | Where the face is; light colour correction from the skin | YuNet (local), FFmpeg |
| 9. Draw | 1080x1920, 30 fps, with captions and graphics | Remotion |
| 10. Sound | Voice, quiet music, sound effects | FFmpeg and own code |

Paid answers are remembered in `/out/cache`. Running the same video again with the same settings pays nothing. Deleting that folder means paying again. Steps 4 to 6 have a backup, so a busy service does not stop the reel, see "When an AI service is busy". A wrong key or an empty account stops it and says so.

### Reels from the web app (Phase 4)

The worker uses the same steps. Files in `/worker/src`:

| File | Job |
| --- | --- |
| `worker.ts` | Takes reels from the queue, gets and stores the files, saves result and costs, cleans up once an hour |
| `job.ts` | Makes one reel in its own process, so it can be stopped completely together with its FFmpeg and Chrome |
| `web-files.ts` | Makes phone photos ready (HEIC, turned, wide colours), makes the small "before" video, the light version of the finished reel (720 x 1280) and the thumbnail |
| `pieces.ts` | Keeps the drawn video in pieces of 2 seconds. After a correction only the pieces that changed are drawn again. Also used by `npm run rerender` |
| `plain.ts` | Errors in plain words, whether trying again makes sense, and the time of each step |

Each finished file is sent to R2 at once, while the next one is still being made. The page plays the light version (about 9 MB for 33 seconds). **Share and Download always give the full reel** (about 40 to 60 MB). Reels from before this have no light version, there the full one is played.

The cut video goes to R2 too, so that a reel can still be corrected when its folder on the Mac is gone. It is the largest file (60 to 100 MB for 33 seconds), so nobody waits for it: it travels in the background and lets a reel that needs the connection go first. When the worker is stopped in the middle, it is sent after the next start.

What is kept, and for how long:

| Files | Deleted after |
| --- | --- |
| Raw video in R2 and on the Mac | 7 days (`RAW_RETENTION_DAYS`) |
| Cut video, photos, logo copy and "before" video in R2 | 30 days (`CUT_RETENTION_DAYS`). No corrections after that |
| Finished reel, its light version and its thumbnail in R2 | Never |
| Uploads that were never sent | 1 day |
| Working files on the Mac, `/out/web/<reel>`, about 250 MB each | 3 days without use. A later correction gets the cut video from R2 again, which takes longer |

The clean-up runs while the worker is on. The details of an error are in `/out/web/<reel>/log.txt`. When a correction leaves no room for a graphic, the web app leaves it out and says so; the command line stops and explains instead.

### Layout

Upright video is scaled and centred on the face. Landscape video sits over a blurred background. This is the cut video; where it stands in the finished picture is decided by the template.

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

The cut starts as soon as the words are known, while Claude and Gemini are still working. Only when a weak take has to go as well is it made a second time.

Cuts are placed on whole video frames and rounded away from speech. One frame is exactly 1600 sound samples, so sound and picture cannot drift. Joins in the sound are blended over 20 ms. `planCuts` accepts `extraRemove` ranges for weak takes and filler words later (`--remove 3.2-4.5` uses it now).

Picture: upright video fills the frame with an 8% zoom, which gives room to move towards the face. Every second part is zoomed 6% more so a join looks intended (`--punch 1` turns this off). Video wider than 0.8 of its height is shown whole over a blurred copy.

Noise reduction: the filter (FFmpeg `afftdn`) learns the room noise from a quiet moment of the same clip and lowers it by about 9 dB (`--denoise 0-30`, 0 is off). Noisy clips get half strength, because strong filtering would eat into the voice. Every clip's noise is brought to one level first, because the filter barely works on loud noise. Pauses are found in the original sound, not the filtered one.

Volume: one steady change to -16 LUFS plus a peak limiter.

The JSON file holds times in seconds of the original video.

### English captions (standing rule)

**The captions are in English only. What was said in English appears word for word. Hindi, Odia or any other language appears as a faithful, plain English translation. There is no choice of language.**

The owner decided this on 2026-12-23 for version 1. Before, each word appeared in the language it was spoken in, which was cluttered and hard to check.

How it is done:

1. **Sarvam** listens twice and finds out the language by itself. The first hearing gives the words as they were spoken, with their times (`verbatim`, also every "hmm"). The second one is Sarvam's own English translation (`translate`), without times.
2. **Claude** gets the numbered words and that translation. It makes short phrases of at most 8 English words and writes the English for each. It may add nothing, leave nothing out and use no stronger word than the speaker. The translation of Sarvam only helps to notice a word that was heard wrong. It is not copied, because its wording is loose.
3. Our code checks the answer: every spoken word must belong to exactly one phrase. A small gap is closed and marked. When more than a tenth is missing, the answer is refused.
4. Our code gives each English word its time. Where English was spoken, each word has its own time. In a translation the words come in another order, so the time of the phrase is shared among them, and only its start and end are exact.
5. The video is cut by the spoken words, and the English is placed after that. So no caption can fall into a pause that is gone, and only whole phrases can be cut out as a weak take.

A phrase is marked `CHECK` when Claude is less than 85% sure. The mark says why, and what was heard, in English letters.

| File | Job |
| --- | --- |
| `sarvam.ts` | Both hearings. Sends speech in parts under 28 s, tries again when Sarvam is busy, sample words for `MOCK_AI=true` |
| `listen.ts` | Remembers each hearing in `/out/cache`, so the same clip is never paid for twice |
| `transcript.ts` | Missing word times, protecting words, removing fillers, moving times |
| `captions.ts` | The question for the English, checking the answer, the time of each English word, and `words.txt` |
| `/shared/pages.ts` | Groups words into short lines of up to 4 words or 20 letters, as even as possible, and does not end a line in a small word such as "and" or "the". What is said very fast gets one longer line instead of two that only flash up. A new line starts with each phrase, at sentence ends and at pauses, also pauses that were cut out |

Each caption is one line, 400 px from the bottom, with smaller letters when the line is long. Instagram publishes no exact margins for normal Reels, so check on a phone.

Fillers ("hmm", "umm") never appear in captions, and are cut from the video only when there is space on both sides. Files made with sample words on the command line have `MOCK` in their name.

### The reel (Phase 3)

`npm run reel -- "test-clips/<file>" [options]` makes a folder `/out/<name>`. Options:

- `--name x`, `--assets folder`
- `--photo <file name>`: use only this product photo (can be repeated)
- `--stills`: draw only pictures of the key moments, into `/out/<name>/stills`. Also works with `rerender`
- `--words-only`: stop after the words and show them with the cost
- `--template <name>`: `new_arrival` (usual), `offer` or `shop_intro`. Also works with `rerender`, and is remembered for the next one
- `--keep-all`: keep weak takes and remarks after the end (pauses and "hmm" are still cut)

| File | What it is |
| --- | --- |
| `reel.mp4` | The finished reel |
| `words.txt` | The English captions, word by word, with an empty line between two phrases. Correct the text, then re-render |
| `edit.json` | Template, plan, colour, music, sound effects. Can be changed by hand, then re-render |
| `stills/` | Pictures of the key moments, made with `--stills` |
| `before-after.jpg` | Colour: top row before, bottom row after |
| `cost.json` | What each service cost for this reel, and the seconds of the last run |
| `analysis.json`, `state.json`, `cut.mp4`, `cut.json` | Needed for a re-render, do not change |
| `graded-<code>.mp4` | The cut video with corrected colours, kept so that a re-render can skip that step. Made again by itself when the cut or the colours change, or when it is deleted |
| `pieces/`, `pieces-offer/`, `pieces-shop_intro/` | The drawn video in pieces of 2 seconds, so that a correction draws only what changed. Each template has its own, so going back to an earlier one is quick. Can be deleted at any time |

`npm run rerender -- <name>` draws it again from these files, `brand.json` and the photos. It removes the keys from memory first, so it cannot call a paid service. A full run keeps old `words.txt` and `edit.json` as `...-before-<date>`. All AI answers are remembered in `/out/cache`.

| Code | Job |
| --- | --- |
| `reel.ts` | Runs the steps in order |
| `claude.ts` | Claude connection for the captions, the still pictures and the plan. Notices within 20 s when Claude is silent |
| `gemini.ts` | Gemini connection: nothing stored, waiting limit, backup model |
| `analyse.ts` | The question about the video, first for Gemini, then for Claude with still pictures. Small copies are sent |
| `planner.ts`, `/shared/plan.ts` | Claude's rules for the edit, the standard edit by our own rules, Zod forms |
| `timeline.ts` | Word numbers to times; finds plans that break the rules, and mends them |
| `views.ts` | The staging of the three templates: where the video stands at every moment, which graphics stand beside it, and how the end card is timed |
| `layout.ts` | Safe area, place of the captions, moving the video into a window around the face |
| `colors.ts`, `/worker/remotion/theme.ts` | All colours of a template from the one colour of the logo, always with enough contrast |
| `cutout.ts` | Takes a plain background off the product photo and logo, on this computer. Not clean: the photo is shown on a card |
| `sfx.ts` | Sound effects calculated by our own code (no recordings, no licence), timed to the graphics |
| `grade.ts`, `music.ts`, `assets.ts`, `render-reel.ts` | Colour, sound, logo and files, stills, final video |
| `mock.ts` | Sample answers for `MOCK_AI=true` |

**The AI plans, our code draws.** Claude gives word numbers, never times, prices or claims. The hook can only be the owner's offer, the owner's price, or the speaker's own words. The call to action comes from a fixed list. A sound or remark after the last word of the message is cut and printed. A weak take is cut only when Gemini is at least 80% sure and Claude agrees; `--keep-all` brings it back for free.

**Face and product stay free.** Graphics stand beside the video and never on it. When a title, a product or a price comes, the video first moves into a smaller window around the face, and only then the graphic comes in on the free place. So nothing can cover the face, however close the camera was. Only two things may lie on the video itself: the captions at the bottom, and in "New arrival" the small logo in a top corner. The logo is only there while it is clear of the face. When the face comes close to the camera, the picture moves up so that the captions stay below the beard. Product scenes and price strips are refused at moments when the product is held up in the video. At such a moment the video gets a large picture instead. A test checks all of this for every template with small, usual and very large faces. When something still comes too near, the program prints "may touch the face" with the times.

**When an AI service is busy.** A reel is always finished, as long as Sarvam has heard the words. Every question has a short waiting time and a way to go on:

| Step | First | When it is busy or silent | When that fails too |
| --- | --- | --- | --- |
| Words | Sarvam | Asked again a few times | The reel is tried again after 1 minute |
| English captions | Claude | One second try after 2 seconds | The words of Sarvam as they came: spoken English word for word, everything else in Sarvam's own translation. Every doubtful line is marked for the owner |
| Look at the video | Google's Gemini, main model and backup model | **After 25 seconds at most, Claude looks at still pictures** from the video, one per second | The reel is made without a look. The page says openly what may be wrong |
| Edit plan | Claude | One second try after 2 seconds | A standard edit by our own rules: title, product, price and offer at their usual places |

- **Google** gets 25 seconds to start its answer, both models together (`GEMINI_TIMEOUT_SECONDS`): 15 for the main one, the rest for the backup. When Google refuses at once (error 429 or 5xx), Claude is asked at once. A model that was busy is left alone for 15 minutes, also by the next reel (`/out/cache/google-busy.json`), so the next reel loses no time at all.
- **Claude's still pictures:** one per second, at most 60, 588 pixels high, each with its time, plus the product photos and the spoken words. Claude does not see movement, and a moment between two pictures can be missed. Times are therefore made half a second wider.
- **Claude** gets 20 seconds to start its answer. Then the work goes on without it.
- Answers arrive in pieces. The clock measures silence, not the whole answer, so a service that is working is left alone. A Gemini that goes silent for 15 seconds in the middle, or is not finished after 90 seconds, is stopped.
- Google and Claude do not bill a request that was refused, or stopped before its first piece. After that the part that was written may be billed.
- **A small slip in the plan is mended by our own code**, for example a scene that is too long or in a place that is not free. Before, Claude was asked a second time, which cost about Rs 2 and 10 seconds. A second question is only asked when the answer cannot be used at all.
- **Who did what:** the window of the worker, the page of the reel ("AI cost of this reel") and `cost.json` show for every question which AI was asked, how long it took and what it cost. A service that was busy is listed too, with Rs 0 and the reason.
- Settings: `GEMINI_MODEL`, `GEMINI_BACKUP_MODEL`, `GEMINI_TIMEOUT_SECONDS`, `CLAUDE_MODEL`. A model without a price in `/shared/prices.ts`, or a time limit that is not a number, is refused before anything is paid.

**Product photo that does not fit the video.** Gemini or Claude says for each photo whether it belongs to the video. When it clearly does not, the page shows "Please check" with the reason. The photo stays in the reel, because the owner decides.

**Prices** (`/shared/money.ts`). In the field Price a bare number is an amount: `3000`, `Rs 3000` and `3000/-` all become ₹3,000, and `125000` becomes ₹1,25,000. In the offer and in the captions only what is marked as money changes ("Rs 500 off", "3000 rupees"), so "Buy 1 Get 1 Free" stays. Only the writing changes, never the amount. The database and `brand.json` keep what was typed.

**Another price in the speech.** When an amount in rupees is said and none is the typed price, the page shows "Please check" with both. It compares again after every correction, so the remark goes when one of them is changed.

**`brand.json`**: `businessName`, `price`, `offer`, `phone`, `address`. An empty field is hidden. Text is shown as typed, amounts in Indian form.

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

| Plan field | What it becomes |
| --- | --- |
| `hook` | The title of the first 2.3 s: offer, price or a quote. Shop intro shows logo and name there instead. "Offer" always starts with the offer, or else with the price |
| `showcases` | The product scene: photo, price and offer, each on its word. Must end 2.5 s before the end card |
| `offerStrips` | Price and offer below the video |
| `heroWords` | 2 to 5 spoken words, large, instead of the caption |
| `zooms` | Quick or slow zoom, only in New arrival. The other two have their own movements |
| `highlightWords` | Words that stand out in the captions |
| `callToAction` | The button on the end card |

Plans with the older `productCards` still work. An address never goes to the AI.

### Templates

All three are drawn from the same words and the same plan. **Changing the template never asks an AI and costs nothing.**

| | New arrival | Offer | Shop intro |
| --- | --- | --- | --- |
| For | A new product | A price or an offer | Presenting the shop |
| Picture | The video fills the screen. For title, product and price a light room opens around it | The video on top, below it a dark slanted panel with a bright edge. Turning rays in the colour of the logo | Warm paper with a thin golden frame. The video hangs in an arch, and opens wide while a product is held up |
| Main thing | The product on a round disc, the speaker small beside it | A giant price and the offer on a coupon. At every cut the other one becomes the big one | Logo and name of the shop, there from the first picture on |
| Movement | Smooth glides, medium pace | Hard cuts every 1 to 3 seconds, always at a new line of captions | Slow glides, soft fades, long pictures |
| Captions | A pill in the colour of the logo slides from word to word (Poppins) | Heavy slanted letters, the spoken word is bright (Poppins Black Italic) | Quiet letters with serifs (Fraunces) |
| End card | White sheet: logo, product, price, offer, name, phone, address (4 s) | Rays: product, giant price, coupon, name, phone, address (3.8 s) | Logo, name, products in small arches, address, phone (5 s) |
| Sounds | Soft pops and a bell | Ticks and pops at the cuts | A soft breath, one bell |

- Every colour comes from the logo. Without a logo it is a dark red.
- An empty field is hidden, and the others get its room. "Offer" without price and offer becomes a plain film with quick cuts; the app says so before the reel is made.
- All letters stay clear of Instagram's own buttons and text.
- Hindi and Odia letters work for what the owner types, such as an offer or a name.
- Music is lowered under speech; an empty music folder means no music.
- After changing the look of a template run `npm run previews`, so that the small pictures in the web app show the new look.

## 7. Outside services

Checked on 2026-12-22. Prices change, so check again before relying on them.

All are in use.

| Service | Use | Why | Price seen |
| --- | --- | --- | --- |
| Sarvam `saaras:v4` | Speech to text: the spoken words with their times, and a second hearing in English | Hindi, Odia, English and mixed speech, word times | Rs 0.49/min + GST for each hearing |
| Gemini `gemini-3.8-flash` | Watching the video | Accepts video directly | Per 1M tokens: $0.75 in / $3.75 out until 2026-12-31, then $1.50 / $7.50 |
| Gemini `gemini-3.6-flash` | Backup when 3.8 is busy or silent | Same question, same price | Same as 3.8 |
| Claude `claude-sonnet-5-6` | English captions and edit plan, and still pictures when Gemini is busy | Good English from Hindi and Odia, follows a strict JSON format, answered every time so far | Per 1M tokens: $2 in / $10 out |
| Claude `claude-haiku-5-5` | Cheaper option | Same API | Per 1M tokens: $0.10 in / $0.50 out |
| Remotion | Render | Video made with React, runs locally | Free for individuals and companies up to 3 employees |
| Supabase | Login, database | Free plan is enough | Free; pauses after 1 week of inactivity |
| Cloudflare R2 | Files | No download charges, no 50 MB limit | 10 GB free |
| Vercel | Hosts `/web` | Simple Next.js hosting | Hobby is free, but not for business; Pro is $20/month |

Sarvam's `translate` mode gives no times for the words (Sarvam's page "Word-level timestamps", read on 2026-12-23). So it cannot replace step 4 and is only the second hearing.

### What a reel costs

Real numbers from `cost.json`, at Rs 92.4 per dollar. Sarvam's numbers include 18% GST. For Gemini and Claude any tax comes on top.

| Reel | Raw clip | Sarvam | Gemini | Claude | Total |
| --- | --- | --- | --- | --- | --- |
| First clip (Odia) | about 25 s | Rs 0.43 | Rs 2.68 | Rs 2.50 | **Rs 5.61** |
| Second clip (Hindi) | 33 s | Rs 0.63 | Rs 3.92 | Rs 3.88 (two tries) | **Rs 8.42** |
| Second clip again, made in the web app | 33 s | Rs 0.63 | Rs 4.05 | Rs 4.03 (two tries) | **Rs 8.70** |
| First clip from the phone (English and Hindi), with English captions. Google was busy, so nobody watched the video | 22 s | Rs 0.39 | - | Rs 3.59 | **Rs 3.97** |
| First real reel through the live site (Hindi and English). Google was busy, so nobody watched the video | 33 s | Rs 0.64 | - | Rs 5.21 (captions 1.65, two tries for the plan) | **Rs 5.85** |
| The same clip on 2026-12-23, with Claude looking at 31 still pictures instead of Google | 33 s | Rs 0.64 | - | Rs 6.55 (captions 1.65, pictures 2.79, plan 2.12) | **Rs 7.19** |
| Second real reel through the live site, on the evening of 2026-12-23. Google was busy, Claude looked at 26 still pictures | 26 s | Rs 0.46, paid in an earlier test of this clip | - | Rs 7.13 (captions 1.65, pictures 2.71, plan 2.77) | **Rs 7.59** |

- The first three reels are from before the captions were in English only. Gemini had two questions then, now it has one (about Rs 1.40), and Claude writes the captions (about Rs 1.50 for 20 to 25 seconds).
- Expect about Rs 5 to 8 for a 30 second clip. A re-render costs nothing.
- A look by Google costs about Rs 1.40, a look by Claude at still pictures about Rs 2.80.
- An edit plan costs about Rs 2. A second try is rare since our own code mends small slips.
- A longer video costs more: about Rs 25 to 30 for 3 minutes of speech (estimated, not measured).
- Gemini's price doubles on 2027-01-01, which adds about Rs 1.50 per reel.

### How long it takes

**A 33 second clip is ready 2 minutes and 5 seconds after the upload** (125 s, measured in the browser on 2026-12-23, raw video 60 MB, Google busy). The goal was less than 5 minutes. The first real reel from the phone after these changes was ready **2 minutes and 21 seconds** after it was sent (26 s clip, Google busy). For the measurement of 125 s the real answers of the AI services were saved and given back after their real waiting times, so nothing was paid. Sarvam's words were already remembered, which hides about 5 s.

| Step | Seconds | What decides it |
| --- | --- | --- |
| Getting the files from R2 to the Mac | 15 (7 to 22) | Internet connection, 60 MB |
| Listening | 14 | Preparing the video on the Mac, then Sarvam |
| English captions | 8 | Claude |
| Watching the video | 3 | It runs at the same time as the captions. Up to 25 more when Google says nothing |
| Planning the edit | 9 | Claude |
| Cutting, faces, colours | 5 | It started during the captions |
| Drawing captions and graphics | 54 | The Mac, about 1000 pictures |
| Saving | 16 | Light version, then the rest of the upload to R2 |

**The internet connection of the Mac makes the largest difference**, because the finished reel has to go online. The same clip at other times of 2026-12-23:

| Upload speed of the Mac | Getting the files | Saving | Ready after |
| --- | --- | --- | --- |
| Good | 15 s | 16 s | **125 s** |
| Slow, about 1 MB a second | 21 s | 53 s | **160 s** |
| Very slow, about 0.3 MB a second | 20 s | 140 s | **247 s** |

The upload from the phone comes before that and depends on the phone's connection (60 MB took 60 to 107 s that evening).

**Making a reel again right after it is ready starts at once** (after 0.2 s). Before, it first waited for the upload of the cut video, 112 s on the slow connection.

What made it faster in Phase 6: the cut starts while the AI services are still working, and every finished file is sent at once (together about 20 s). The rest is mostly drawing, and that would only be faster on a faster computer. The page shows how long it still takes. The usual times are in `STEPS` in `/shared/reels.ts`.

**Another style for a finished reel** takes about 50 to 70 seconds for a 30 second clip and costs Rs 0. On the two slow connections above it took 99 s and 112 s, because the new reel has to go online too. Drawing the whole video took 42 to 49 s in New arrival, 38 to 47 s in Offer and 35 to 52 s in Shop intro (2026-12-23), so none of them is slower than the old template (54 s).

Older measurements on this Mac, from 2026-12-22 with the same clip, old and new program in turns:

| What | Before | Now |
| --- | --- | --- |
| Re-render after correcting words | 47 s | **35 s** |
| Re-render after changing colours, or the first one of an older reel | 47 s | 44 s |
| New reel, without waiting for Sarvam, Gemini and Claude | 70 s | **63 s** |
| Pictures of the key moments (`--stills`) | 19 s | 10 s |

- The English captions take Claude about 8 s, the edit plan about 10 s per try. Sarvam's two hearings run at the same time and take about 5 s.
- Gemini's look at the video takes about 20 to 35 s when it answers. Claude's look at 31 still pictures took 7 s. When Google is silent, 25 s are lost before that; when it refuses, less than a second.
- Measured on 2026-12-23 with the 33 s clip, real Claude, and a Google that stayed silent (the slowest case): **132 s** for the whole reel, with the words and captions already remembered, which saves about 15 s.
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
| `SILENCE_MIN_SECONDS`, `SILENCE_PADDING_SECONDS`, `SILENCE_NOISE_DB` | Only `npm run cut` |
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
4. **Supabase**, SQL Editor, "New query": paste everything from `supabase/migrations/0001_reels.sql` and press Run. Then the same with `supabase/migrations/0002_templates.sql`. Each file only once, in this order. Each is all or nothing: after an error nothing has changed. For the second file Supabase says "Potential issue detected", because it replaces two functions with newer ones. Press "Run query". "Success. No rows returned" is the right answer.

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

**Passed on 2026-12-23** (told by the owner). The list stays here for later versions.

With Wi-Fi off, so it runs over mobile data. The first round is free with `MOCK_AI=true npm run worker`; its captions are only sample text. A finished reel is about 40 MB, and Before and After are loaded only when they are played.

- [x] The live address opens the login page. A wrong password gives a plain message. The right one shows the reels
- [x] "Editor online" at the top. After Ctrl+C on the Mac it says "Editor offline"
- [x] New reel with a video from the camera and a photo. The upload shows its progress, and goes on after looking at another page of the app
- [x] Switch to another app for a moment during the upload and come back: it goes on or can be tried again
- [x] "Make my reel", close the page, open it again: the progress is still there
- [x] Before and After play with sound
- [x] Share sends the video to WhatsApp or Instagram. Download saves it
- [x] Correct a word and the price: ready in about 35 seconds, and the AI cost stays the same
- [x] One real reel with `npm run worker`: English captions that say what was said, right price and offer
- [x] Log out, then open the address of the reel: the login page comes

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
- [x] Phase 5: the steps in "Put the web app online" (done on 2026-12-23, `npm run check` all ok)
- [x] Phase 5: the phone test, with one real reel (passed on 2026-12-23)

## 9. Run, test, deploy

```
npm run dev                                                # web app and worker together, real AI (about Rs 5-8 per reel)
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
npm run reel -- "test-clips/my video.mp4" --name shop1     # finished reel (about Rs 5-8 for a 30 s clip)
npm run rerender -- shop1                                  # again after corrections, free
npm run rerender -- shop1 --template offer                 # the same reel in another style, free. Also: new_arrival, shop_intro
npm run rerender -- shop1 --stills                         # only pictures of the key moments, about 10 s
npm run previews                                           # draw the small pictures of the templates for the web app again, free
npm run reel -- "test-clips/my video.mp4" --words-only     # only the words, before paying for the rest
MOCK_AI=true npm run reel -- "test-clips/my video.mp4"     # try with sample answers, free
npm test                                                   # automatic tests
npm run typecheck
```

Results go to `/out`. The two HDR tests are skipped unless `FFMPEG_PATH` points to `ffmpeg-full`. FFmpeg 7 or newer is needed. The database tests run the real SQL files in a small Postgres inside the test (PGlite), without any connection to Supabase.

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
| Poppins font, and Fraunces for Shop intro | Open licences (SIL OFL). Poppins looks modern and also has Hindi letters. Fraunces looks warm and hand-made, so the three templates differ in their letters too |
| Graphics stand beside the video, never on it | The owner's wish: the face must stay free also when it fills the picture. Looking for free room on the picture failed exactly then |
| One plan for all templates | Changing the template needs no AI, and the AI cannot make a template look wrong |
| The small previews are drawn by the real templates from an invented shop owner | No real person in a public repository, and the previews always show what the reel will look like |
| Stills before the full render | Layout faults are found in 10 to 20 s instead of a minute |
| Fast encoder setting (`veryfast`) with a higher quality level: cut video crf 14, finished video crf 16 | Less time, same picture. All 988 pictures were compared with an almost uncompressed version: VMAF 98.8 before and now, worst picture 92.8 before and 93.4 now. Before: `medium` with crf 19 and 18 |
| Colour-corrected video is kept | Word corrections do not change it, so making it again wasted about 8 s per re-render |
| Waiting limit for the first sign of an answer, not for the whole answer | Even after its first piece an answer takes about 20 s to arrive. Stopping it would pay for nothing, while stopping before the first piece is free |
| Local face detection (YuNet) | Free, private, several looks per second |
| Local voice detector (Silero) instead of `silencedetect` | Volume alone cannot tell a thump from a word. On the first real clip a fixed -30 dB level would have removed quiet speech |
| Code inserts price and contact details | The AI can never change a number |
| Captions in English only | The owner's decision for version 1 (2026-12-23): less clutter, and easier to check than Odia or Hindi letters |
| Claude writes the English from Sarvam's words and Sarvam's own translation | Google's Gemini could listen by itself, and was planned for this. But it was overloaded on 2026-12-22 and three times on 2026-12-23, and the captions are too important to wait for it. The second hearing shows where a word may be wrong |
| Claude looks at still pictures when Google cannot watch the video, after 25 seconds at most | The owner's wish (2026-12-23). Google was busy in every test that day, and waiting 3 minutes for it was too long. Claude sees the product and the photos well, but no movement and no sound |
| A busy service never stops a reel. Each step has a simple way to go on, with a clear note | A finished reel with marked places is better than no reel |
| Our code mends a plan that breaks a small rule | A second question to Claude cost about Rs 2 and 10 seconds, and often broke another rule |
| A photo that does not fit gives a warning and stays in the reel | The owner's wish. The AI can be wrong, and the owner decides |
| The cut follows the spoken words, the English is placed afterwards | A word in a translation has no exact time of its own, so it must never decide where the video is cut |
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
| The cut starts before the plan is there | It is nearly always right, because weak takes are rare. When not, it is thrown away and made again, which costs 4 seconds |
| A light version for watching, the full one for Share and Download | 9 MB instead of 60 MB on mobile data, and what is posted has full quality |
| A sheet before each reel | The owner's wish. A wrong price is the most expensive mistake, and it is seen best just before sending |
| Amounts are written the Indian way by our own code, not by the AI | An AI could change a number, code cannot |
| The expected time comes from fixed usual times for each step | Simple, and good enough. The page says "about", because nobody can promise more |
| Own small code for R2 on top of `aws4fetch` | Only a few questions are needed; the official AWS package is many times larger |

## 11. Known issues and next steps

**To decide or check by the owner**

- **Vercel Pro** before the app is used for clients, see section 8.
- The Supabase project is in Ireland. From India, a page therefore opens a little slower than with a project in Mumbai (about 0.2 seconds, estimated). A project cannot move, so changing this means a new project in Mumbai and `bom1` in `web/vercel.json`. If wanted, best before real client data is in it.
- Watch `/out/phase4-test/reel.mp4`, the first reel made in the browser with the real AI services. The word "Lane" is marked as doubtful there.
- Second reel: the video shows one blue cloth, the photo a stack of 12 handkerchiefs. Do Rs 3,000 and Buy 1 Get 1 Free fit that stack?
- Second reel: the speaker says the details are below, but name and phone are empty. Put them in the Instagram caption.
- Doubtful words are marked `CHECK` in `/out/final-test/words.txt`. Also check the spelling of the place name there.
- The credit for the music must go in the Instagram caption.
- Are the sound effects quiet enough? This can only be judged by ear.

- **The GitHub repository is public** (seen 2026-12-22): anyone can read the code and this document. To change it: GitHub, Settings, General, Danger Zone, Change visibility. Until then, write no client details here.

**Known problems**

- The live site, the real Supabase project and the queue are proven by three reels from the owner's phone on 2026-12-23: a free test reel, ready after 98 seconds; the first one with the real AI services, ready after 6.3 minutes, 3 of them waiting for Google; and one after the speed-up, ready after 2 minutes and 21 seconds. Google was busy again, and Claude took over after 25 seconds.
- **English captions:** when a phrase is translated, only its start and end are exact. The word that is lit up inside it follows the speech only roughly.
- **Claude does not hear the sound.** When Sarvam hears a wrong word both times, the caption is wrong too, and it may not be marked. Names are the most likely case (in the first real test the app's own name was heard wrong, and it was marked). Always read the captions once before posting.
- The English captions were checked with real speech in English, Hindi and Odia, with one short clip each (2026-12-23).
- If the repository is made private while the Vercel plan is Hobby, Vercel refuses new versions until the commits carry an email address that belongs to the owner's GitHub account. Now they carry an automatic one from this Mac.
- For Supabase, all logins of the live site come from the same few addresses. It allows 30 at once and 150 in 5 minutes, which is plenty for one user.
- A finished reel has about 40 to 60 MB for 35 seconds. Watching uses the light version, but Share and Download need the full one, also on mobile data.
- Which music is used cannot be chosen in the web app, only on or off.
- Old browsers may show no preview for a HEIC photo or an HEVC video. The reel itself is not affected.
- When the face fills the picture, the window shows little besides the face. Hold the phone further away: head and shoulders look best.
- "Shop intro" and "Offer" have been drawn with three real clips and with sample data, always from saved AI answers. A new reel that starts in one of them on the live site is still to be made.
- Reels made before the three templates look different when they are made again, because "New arrival" was improved. Words and details stay.
- The AI plan varies between runs. For the second clip, the product scene was shortened and the place card added by hand in `edit.json`.
- Google's Gemini is often overloaded: on the evening of 2026-12-22, and in all tests on 2026-12-23. Both models refused or stayed silent, nothing was billed. This is a lack of room at Google that hits all customers, not a limit of our account. It costs at most 25 seconds now, see "When an AI service is busy". Google's paid "priority" lane (`service_tier`, 75 to 100% more) is not used, by the owner's decision.
- Claude looks at still pictures only. It cannot see that something is shaky, and a sentence that was said twice is judged from the words alone.
- The answer in pieces is proven with Gemini's backup model only, because the main model refused. Both use the same connection. The new question with the check of the photos has not been answered by Google yet, only by Claude.
- Noise reduction can differ very slightly between two runs of the same clip (seen once in 5 runs, about 44 dB below the voice, so it should not be audible). It was already so before. A re-render always uses the saved sound.
- "Exact" word times inside a phrase come from Sarvam and cannot be measured separately.
- Each reel now needs more disk space: about 167 MB instead of 65 MB for a 33 s clip (cut video 58 MB, colour-corrected video 68 MB, finished reel 41 MB). `graded-<code>.mp4` can be deleted at any time.
- With real AI answers the templates have only been tested with one photo at a time, one logo and upright videos. Two photos were tried with sample answers.
- If the speaker says another price than the one that was typed, the program only warns. The owner must decide. A price that is said without "rupees" is not noticed.
- Only two real clips have been tested. Both are quiet, SDR, 478x850 and recorded indoors. HDR, landscape, rotated and noisy cases and HEIC photos were tested with generated or altered files, not with real ones from an iPhone.
- In very loud noise (voice only about 4 dB above the room) a soft "hmm" can still be cut. Word times from Phase 2 can improve this.
- Noise reduction makes soft word endings a little softer. It lowers steady noise only, not voices, horns or music.
- An upright 9:16 video has little spare picture, so a face near the edge moves towards the centre but does not reach it.
- Low-resolution video, such as clips sent through WhatsApp, looks soft at 1080x1920. Use the original file.
- `npm run worker` cannot keep a MacBook awake with the lid closed. Keep it open and plugged in.
- Sharing a video file from the browser needs HTTPS, so Share can only be tested on the live site.

### Next steps

All planned phases are finished. Before the app is used for clients: Vercel Pro, and the decision whether the repository on GitHub becomes private (both above).

### Phases

| Phase | Build | Done when |
| --- | --- | --- |
| 0 (built) | Plan and documents | Plan approved |
| 1 (built) | Command line: video in, pauses removed, 9:16 MP4 out | No chopped words on test clips |
| 2 (built) | Sarvam transcript and Remotion captions | Captions are correct. English only since 2026-12-23 |
| 3 (built, owner to approve the reel) | Gemini, Claude plan, photos, logo, music, one template | The reel is postable |
| 4 (built) | Web app, Supabase, R2, job queue, all pages, corrections | A reel can be made from the browser |
| 5 (finished) | Vercel and phone testing on mobile data | Works from the phone away from home. Passed on 2026-12-23 |
| 6 (finished) | Other two templates, polish | Ready to show a client. Checked by the owner on 2026-12-23 |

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
| 2026-12-23 | **Captions in English only.** Sarvam gives the spoken words of any language with their times and a second hearing in English, Claude writes the English phrase by phrase, and our code puts it on the right times. Gone: the choice of a language (web app, businesses, command line), Gemini's question about the language of each word, and the commands `captions` and `sarvam-test`. Doubts are shown once for each phrase, with what was heard. Caption lines are more even, never run from one phrase into the next, do not end in a small word, and do not flash up when someone speaks fast. Only whole phrases can be cut out as a weak take. **When Google's Gemini stays busy, the web app finishes the reel without its look at the video** and says so in a note. Sample captions now say that they are samples, and so does the page of a test reel. The database is unchanged. Also written down: the steps for going online are done, and the first free test reel went through the live site | The owner's decision for version 1. In the first phone test the captions were in Odia and Hindi and did not match the speech (they were the sample words of the free test), and mixed letters are cluttered and hard to check. Gemini was first planned for the English, but refused three times in one afternoon | `worker/src/captions.ts` (new content), `claude.ts` (new), `sarvam.ts`, `listen.ts`, `gemini.ts`, `analyse.ts`, `planner.ts`, `mock.ts`, `reel.ts`, `job.ts`, `worker.ts`, `cli.ts`, `language.ts` and `sarvam-test.ts` (deleted), `worker/remotion/index.tsx`, `worker/test/`, `shared/pages.ts`, `shared/reels.ts`, `web/app/`, `web/lib/`, `package.json`, `.env.example`, `CLAUDE.md`, `PROJECT.md` |
| 2026-12-23 | **Phase 5 finished.** The owner's phone test passed, with one real reel over mobile data. No program code changed | The owner confirmed it | `PROJECT.md` |
| 2026-12-23 | **Phase 6, part 1: a busy AI no longer holds up a reel.** When Google's Gemini does not start to answer within 25 seconds, Claude looks at still pictures from the video. Without Claude's captions the words of Sarvam are used and marked, without a plan a standard edit. No more waiting for 3 minutes. The look runs at the same time as the captions. Our code mends small slips in a plan instead of asking Claude again. New: a warning when a product photo does not fit the video; the photo stays in the reel. The page of the reel and the window of the worker show for every question which AI was asked, its time and its cost, also when it was busy. Warnings that need the owner are shown openly above the video | Owner request. Google was busy in every test on this day, and the first real reel took 6.3 minutes, half of it waiting | `worker/src/analyse.ts`, `claude.ts`, `gemini.ts`, `captions.ts`, `sarvam.ts`, `planner.ts`, `timeline.ts`, `plain.ts`, `reel.ts`, `job.ts`, `worker.ts`, `cut.ts`, `cache.ts`, `mock.ts`, `worker/test/`, `shared/plan.ts`, `shared/reels.ts`, `web/lib/view.ts`, `web/app/(app)/reels/`, `.env.example`, `PROJECT.md` |
| 2026-12-23 | **Phase 6, part 2: faster, and the app polished.** The cut starts while the AI services are still working, and each finished file is sent at once: a 33 second clip is ready 125 s after the upload. The page plays a light version, Share and Download give the full reel. Prices in Indian form (₹3,000) in the video, the app and the AI captions. A sheet shows shop name, price, offer, phone and template before a reel is made, and says when the editor is offline. A warning when another price is said than was typed. The logo never lies on the face any more. Time left for uploads and for every step. AI cost on each reel and for the month. Plain errors with Retry, a helpful first screen. The daily limit was tested in the page and in the database | Owner request, Phase 6 | `shared/money.ts` (new), `shared/reels.ts`, `shared/test/`, `worker/src/cut.ts`, `reel.ts`, `job.ts`, `worker.ts`, `web-files.ts`, `layout.ts`, `render-reel.ts`, `ffmpeg.ts`, `render.ts`, `face.ts`, `grade.ts`, `plain.ts`, `worker/remotion/new-arrival.tsx`, `worker/test/`, `web/app/(app)/`, `web/components/`, `web/lib/`, `PROJECT.md` |
| 2026-12-23 | One-page client demo checklist: what to do the day before, before leaving, in the shop, while filming and while the reel is made, and what helps when something goes wrong. No program code changed | Owner request, Phase 6 | `PROJECT.md` |
| 2026-12-23 | **A correction right after a new reel starts at once.** Before, the worker first stored the cut video online (98 MB for the 33 second clip, 112 s on a slow connection) and only then took the next job. Now that happens in the background, one part at a time, and gives way whenever a reel needs the connection. When the worker is stopped in the middle, it is sent after the next start, and Ctrl+C no longer waits for it. The folder of a reel on the Mac is never deleted before its cut video is online. When the owner deletes a reel meanwhile, its cut video goes too | Found while measuring the speed for Phase 6 | `worker/src/worker.ts`, `shared/storage.ts`, `shared/test/shared.test.ts`, `PROJECT.md` |
| 2026-12-23 | **Phase 6, part 3: three templates.** "New arrival" improved, "Offer" and "Shop intro" new, clearly different in layout, movement, pace, letters and end card. Graphics stand beside the video and never on the face. In the app: a style is chosen from small pictures, and can be changed on a finished reel for free. An address for each business and reel, shown on the end card. Two more texts on the sheet before a reel (address, style) and a hint when "Offer" has nothing to show. What stands there at the last word stays until the end card covers it. `--template` for the command line, `npm run previews`. The owner saw pictures and draft videos of all three first, and then said to put them online. New database file `0002_templates.sql`, which runs before this version goes online. The old animated parts (hook title, price tag, offer badge, end card) are gone | Owner request, Phase 6 | `worker/src/views.ts`, `colors.ts` (new), `layout.ts`, `render-reel.ts`, `assets.ts`, `timeline.ts`, `planner.ts`, `sfx.ts`, `reel.ts`, `job.ts`, `worker.ts`, `worker/remotion/`, `worker/previews/` (new), `worker/test/`, `shared/plan.ts`, `shared/reels.ts`, `shared/test/`, `supabase/migrations/0002_templates.sql` (new), `supabase/test/`, `web/components/templates.tsx` (new), `web/public/templates/` (new), `web/app/(app)/`, `web/app/api/`, `web/lib/`, `scripts/check.ts`, `package.json`, `package-lock.json`, `PROJECT.md` |
| 2026-12-23 | **Phase 6 finished.** The owner checked the new version. A finished reel was changed to "Offer" on the live site: ready after 39 s of work, no new AI question, Rs 0. No program code changed | The owner confirmed it | `PROJECT.md` |
