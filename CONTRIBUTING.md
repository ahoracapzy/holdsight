# Contributing

Thank you for helping. Bug reports, ideas, translations and code are all welcome.

- **Bug or idea:** open an [issue](../../issues). Say what you did, what you expected and what happened. Screenshots help. Please never post a private key or seed phrase anywhere.
- **Security problem:** do not open a public issue. See [SECURITY.md](SECURITY.md).
- **Translation:** the languages live in `src/renderer/ui/locales/`. English is the source (`src/renderer/ui/i18n.ts`). A missing key falls back to English, so partial translations are fine.
- **Code:** run `npm install`, then `npm run check` before you open a pull request. It builds the app, runs every test and checks the release files. Keep the app read-only: it must never ask for, store or send a private key or seed phrase, and it must keep talking only to the servers in `electron/security.cjs`.

Style: small, readable functions; no new runtime dependencies without a very good reason (the shipped app has none).
