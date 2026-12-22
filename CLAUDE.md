# Standing rules

- Read `PROJECT.md` before starting any task.
- Update `PROJECT.md`, including the changelog, after every change to code, logic, schema or settings. A task is not finished until this is done.
- Never commit secrets, `.env` files, videos, `/test-assets` or `/out`. Never ask for API keys in chat.
- Never invent prices, offers, contact details or product claims in videos. They come only from what the owner typed.
- **Captions: each word appears in the language it was spoken in.** Odia in Odia script, Hindi in Devanagari, English in English letters. Never translate or swap scripts, even within one sentence. Mark doubtful words for the owner instead of guessing silently.
- Work one phase at a time. Stop after each phase, explain how to test it, give a short Status report, and wait for "go ahead".
- Read the current official docs before writing code for an outside service.
- Explain things in plain, simple language. The owner runs commands but is not a senior developer.
- Video processing never runs in `/web` or in a Vercel function.
- Re-rendering must not call any paid AI service.
- No Mac-only paths in code. Use environment variables, so the worker can move to Linux.
