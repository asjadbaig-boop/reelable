# Standing rules

- Read `PROJECT.md` before starting any task.
- Update `PROJECT.md`, including the changelog, after every change to code, logic, schema or settings. A task is not finished until this is done.
- Never commit secrets, `.env` files, videos, `/test-assets` or `/out`. Never ask for API keys in chat.
- Never invent prices, offers, contact details or product claims in videos. They come only from what the owner typed.
- **Captions are in English only** (the owner's decision for version 1, 2026-12-23). What was said in English appears word for word. Hindi, Odia or any other language appears as a faithful, plain English translation. Never add, soften or beautify anything, and offer no choice of language. Mark doubtful places for the owner instead of guessing silently.
- Work one phase at a time. Stop after each phase, explain how to test it, give a short Status report, and wait for "go ahead".
- Read the current official docs before writing code for an outside service.
- Explain things in plain, simple language. The owner runs commands but is not a senior developer.
- Video processing never runs in `/web` or in a Vercel function.
- Re-rendering must not call any paid AI service.
- No Mac-only paths in code. Use environment variables, so the worker can move to Linux.
