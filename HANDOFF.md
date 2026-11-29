# Handoff (for whoever works on this next, human or AI)

Holdsight 1.2.0 (formerly "Zimo Folio"). Electron desktop app, TypeScript renderer, no runtime dependencies.

## Rules that must not break
- Read-only: never ask for, store or send a private key or seed phrase.
- The network bridge only talks to `ALLOWED_HOSTS` in `electron/security.cjs` (a test keeps it in sync with the data layer).
- Updates are trusted only through the Ed25519 signature (`electron/update-public-key.pem`). Never relax `electron/updater.cjs`.
- The update private key lives outside the project (`~/holdsight-update-private.pem`, or the older `~/zimo-folio-update-private.pem`, same key). Never commit it. `.gitignore` and `npm run check` guard this.

## Everyday commands
```
npm run check        build + every test + release pre-flight (run before every push)
npm start            open the app
npm run e2e          real interface in a browser (needs Playwright)
npm run dist:win     build the Windows installer into release/
```

## Where things are
- `src/renderer/core/`: logic without screens. New in 1.2: `manual.ts`, `pnl.ts`, `insights.ts`, `backup.ts`, `cache.ts`.
- `src/renderer/ui/`: screens (`views/`), state (`store.ts`), texts (`i18n.ts` English, `locales/` the rest).
- `electron/`: `main.cjs` (window, IPC), `updater.cjs` (signed multi-server updates), `update-sources.json` (own update servers), `security.cjs`.
- `scripts/`: build, signing (`sign-release.mjs`), `publish-vps.mjs`, `check-server.mjs`, `check-release.mjs`, e2e.
- `server/README.md`: how to host updates on your own server.

## Updates, in one picture
The app asks, in parallel: servers from `electron/update-sources.json`, servers announced by an earlier signed manifest (`userData/update-mirrors.json`), then GitHub. All serve the same `update.json` + `update.json.sig`. Highest signed version wins; installer addresses are tried in order until one gives bytes with the signed SHA-256.

## New texts
Strings added in 1.2.0 exist in English only; other languages fall back to English until translated (`test/locales.test.mjs` allows this via `FALLBACK_OK`; once a language translates a key it must be complete).

## Not testable without real hardware
Packaged Electron startup, the NSIS installer and the silent in-app update on a real Windows PC. The "Windows update smoke test" workflow does the last one; run it once per release line (it is manual). Electron fuses (`build.electronFuses`) are applied by electron-builder at packaging time.

## Ideas not done
Token approvals inside the app (needs log queries; for now a revoke.cash link), NFTs, DeFi positions beyond staking, tax-software export formats, portfolio-level alerts, wallet groups, code-signing certificate for installers.
