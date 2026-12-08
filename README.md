<div align="center">

<img src="src/renderer/static/assets/logo.svg" width="96" alt="Holdsight logo: an eye with a coin as the pupil" />

# Holdsight

**Free, open-source crypto portfolio tracker for Windows, macOS and Linux. Private, read-only, no account, no tracking.**

See all your wallets, exchange coins, staking, profit and loss and price alerts in one fast desktop app. Your keys stay in your wallet, your data stays on your computer.

![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-5b6cff?style=flat-square)
![Mode](https://img.shields.io/badge/mode-read--only%20%7C%20watch--only-2bd4a0?style=flat-square)
![No account](https://img.shields.io/badge/account-not%20needed-2bd4a0?style=flat-square)
![Telemetry](https://img.shields.io/badge/telemetry-none-2bd4a0?style=flat-square)
![Languages](https://img.shields.io/badge/languages-19-5b6cff?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square)

[**Download**](../../releases/latest) · [Features](#features) · [Is it safe?](#is-it-safe) · [Updates](#automatic-updates) · [FAQ](#faq) · [Build from source](#build-from-source)

**Read this in:** [中文](docs/readme/README.zh-CN.md) · [हिन्दी](docs/readme/README.hi.md) · [Español](docs/readme/README.es.md) · [Português (Brasil)](docs/readme/README.pt-BR.md) · [Русский](docs/readme/README.ru.md) · [Türkçe](docs/readme/README.tr.md) · [Tiếng Việt](docs/readme/README.vi.md) · [Bahasa Indonesia](docs/readme/README.id.md) · [Deutsch](docs/readme/README.de.md) · [Français](docs/readme/README.fr.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [العربية](docs/readme/README.ar.md) · [Українська](docs/readme/README.uk.md) · [فارسی](docs/readme/README.fa.md)

<br />

<img src="docs/img/portfolio.png" alt="Holdsight crypto portfolio dashboard: total balance, 24 hour change, value history and top assets (sample data)" width="900" />

</div>

## What is Holdsight?

Holdsight is a **watch-only crypto portfolio tracker** for the desktop. Paste a **public wallet address** or an **ENS name** (the address you give to people who want to send you coins) and the app reads the public blockchain and shows your balances, staked assets, profit and loss, price history and recent activity in one place, in the currency you choose.

It never asks for a private key or seed phrase and it **cannot move your funds**. There is no account, no sign-up, no cloud and no analytics. Everything is saved on your computer, encrypted with your operating system's keychain.

## Features

| | |
| --- | --- |
| **Every wallet in one view** | Ethereum and 12 more EVM networks (BNB Chain, Base, Arbitrum, Optimism, Polygon, Avalanche, Gnosis, Linea, Scroll, zkSync Era, Mantle, Blast), plus **Bitcoin**, **Litecoin**, **Dogecoin**, **XRP**, **Solana** and **TRON**. 19 networks in total. |
| **Exchange and manual holdings** | Coins on Binance, Coinbase, a hardware wallet you do not track, or anywhere else: type the amount and Holdsight adds the live price. 77 popular coins. |
| **Profit and loss** | Enter your average buy price once per coin and see profit or loss in dollars or in the currency you paid in (for example Turkish lira) and in percent, per asset and for the whole portfolio. Saved only on your computer. |
| **Staking** | stETH, wstETH, rETH, cbETH, weETH, JitoSOL, mSOL, sAVAX, native Solana stake accounts and frozen TRX are found and counted. |
| **Price alerts and wallet notifications** | Native desktop notifications when a coin crosses your price, or when money arrives or leaves a wallet. Runs quietly in the tray. |
| **Risk page** | How what you hold today behaved over 30 or 90 days next to Bitcoin and Ethereum: change, yearly volatility, biggest drop, best and worst day, an "if Bitcoin falls" estimate and a concentration check. Deposits do not distort it. |
| **Trust cards** | A **privacy report** (every server the app can contact and what it can see) and **data health** (what loaded, what failed, which assets have no price). Click an asset to see where its balance and price come from. |
| **Goals, groups, weekly summary** | "Reach $100,000" or "hold 1 BTC" with a notification, wallet groups (Savings, Trading) in the top bar, a weekly summary and an alert when the whole portfolio drops. |
| **Value history** | Your portfolio value over 7 days, 30 days, 90 days or everything, saved on your computer. |
| **Good to know** | Short facts about your portfolio: concentration in one coin, assets without a price (so a total is never silently too low), the biggest 24 hour move. |
| **Privacy by design** | One-click "hide balances", optional PIN lock with auto-lock, dark and light themes. |
| **Spam and scam protection** | Airdrop spam and fake tokens are hidden by default, with a counter so you can always look. Zero-value "address poisoning" transfers are hidden too. |
| **Encrypted backup** | Save wallets, manual holdings and buy prices to a file protected by your password (AES-256, PBKDF2 with 600,000 rounds). |
| **Export** | Assets (with profit and loss) and activity as CSV for your spreadsheet or tax tool. |
| **Check token approvals** | One click opens revoke.cash for any EVM wallet, to see which contracts can spend your tokens. |
| **12 currencies, 19 languages** | USD, EUR, GBP, JPY, CNY, KRW, INR, TRY, BRL, CAD, AUD, CHF. Arabic and Persian mirror the whole layout. |
| **Updates that cannot be faked** | Windows installs updates by itself, only after checking the author's signature. See [Automatic updates](#automatic-updates). |

## A tour of every screen

All screenshots use sample data. Click the sidebar on the left to move between pages.

### 1. Welcome: start in 10 seconds

<img src="docs/img/welcome.png" alt="Holdsight welcome screen with Add wallet, Add coins by hand and Explore with demo data buttons" width="900" />

The first screen offers three ways to begin:

- **Add wallet:** paste a public address or an ENS name such as `vitalik.eth`.
- **Add coins by hand:** type what you hold on an exchange or anywhere else, no wallet needed.
- **Explore with demo data:** try everything with made-up wallets. Nothing is sent over the internet in demo mode.

### 2. Add a wallet

<img src="docs/img/add-wallet.png" alt="Add wallet dialog: paste a public address or ENS name" width="900" />

Paste a **public address** (never a seed phrase or private key) or an **ENS name**. Holdsight recognises the type by itself: one Ethereum-style address is checked on all enabled EVM networks at once, Bitcoin, Litecoin, Dogecoin, XRP, Solana and TRON addresses are recognised by their format. Give the wallet a name if you like ("Cold storage", "Trading"). The app says it clearly in the dialog: it reads public data only and will never ask for a private key.

### 3. Portfolio: everything at a glance

<img src="docs/img/portfolio.png" alt="Portfolio dashboard with total balance, 24 hour change, trend, network split and top assets" width="900" />

- **Total balance** in your currency, the **24 hour change**, and (once you set buy prices) a **Profit / loss** pill.
- **30-day trend** of what you hold today, and **By network**, **Top assets**, and **Staked / Stablecoins / Wallets / Active networks**.
- **Good to know:** short facts such as "BTC makes up 82% of your portfolio", "3 assets have no price and are not counted in the total" and the biggest move in 24 hours.
- The selector at the top right shows **all wallets** or just one. Next to it: refresh, **hide balances**, and check for updates.

### 4. Value history: 7 days, 30 days, 90 days or all

<img src="docs/img/history.png" alt="Value history chart with 7D, 30D, 90D and All range buttons" width="900" />

Holdsight saves your portfolio value on your computer every time it refreshes (never on a server). Switch the range with the buttons and the change in percent is shown under the chart. The history starts the day you install, so a new install needs a few days before the longer ranges fill in.

### 5. Hide balances: one click for privacy

<img src="docs/img/hidden-balances.png" alt="Portfolio with balances hidden behind dots" width="900" />

The **eye** icon replaces every amount and chart with dots, handy on a shared screen, on a stream or in a café. Click again to show them. Combine it with the PIN lock (see Settings) for a private portfolio.

### 6. Assets: sort, search, profit and loss

<img src="docs/img/assets-profit-loss.png" alt="Assets table with sorting and a profit and loss column" width="900" />

- **Search** by name or symbol, filter by **network**, and switch between **All / Tokens / Native / Staked**.
- Click any column header to **sort** (click again to reverse). Rows without a value always stay at the bottom.
- **Hide balances under $1** and **Hide tokens without a price** keep the list clean. Airdrop spam and fake tokens are already hidden by default.
- The **Profit / loss** column shows dollars and percent per asset once you have set a buy price. **Export CSV** saves the table, including buy price and profit or loss, for a spreadsheet or tax tool.

### 7. Set a buy price for profit and loss

<img src="docs/img/buy-price.png" alt="Dialog to set the average buy price of a coin" width="900" />

Click **Set buy price** on any row (or **Edit buy price** if one exists). Enter what you paid per coin **on average, in US dollars**. It is saved only on this computer, shared between networks (your ETH on Ethereum and on Arbitrum use one price) and used for the profit and loss in the table, on the Portfolio page and in the CSV. This is a simple comparison with your average price, not tax advice.

### 8. Staking

<img src="docs/img/staking.png" alt="Staking page listing staked positions" width="900" />

Liquid staking tokens (stETH, wstETH, rETH, cbETH, weETH, JitoSOL, mSOL, sAVAX and others), native Solana stake accounts and frozen TRX are found automatically and counted in your total. Each position shows its amount, price and value.

### 9. Activity: what happened in your wallets

<img src="docs/img/activity.png" alt="Activity page with received and sent transfers" width="900" />

Recent incoming and outgoing transfers with the date, amount, direction and a link to the block explorer. **Hide spam and unknown tokens** is on by default and shows how many were hidden, so you can always look. Zero-value "address poisoning" transfers are treated as spam in both directions. Export the list as CSV. Networks whose public servers do not offer history show a short notice with an explorer button instead of an error.

### 10. Wallets and manual holdings

<img src="docs/img/wallets.png" alt="Wallets page" width="900" />

The list of your wallets. For each one: **copy** the address, **open it in the explorer**, **check token approvals** (EVM wallets, opens revoke.cash), **rename** or **remove**. Below the list you can add **custom tokens** by contract address when a token is missing.

<img src="docs/img/manual-holdings.png" alt="Exchange and manual holdings card" width="900" />

**Exchange and manual holdings** are for coins that are not on a public address: on Binance, Coinbase, a hardware wallet you do not track, or anywhere else. They are included in totals, charts, the CSV and profit and loss, and they never trigger "money moved" alerts because nothing on a blockchain changed.

<img src="docs/img/add-manual.png" alt="Add holding dialog" width="900" />

Choose the coin (77 popular coins), type the amount (a dot or a comma both work, and so do Persian and Arabic digits), optionally where it is kept and your average buy price. The live price is added automatically. There are no exchange API keys, on purpose.

### 11. Market: watchlist and network fees

<img src="docs/img/market.png" alt="Market page with a watchlist and network fees" width="900" />

A **watchlist** of coins with price and 24 hour change (add and remove as you like), and the current **network fees** (gas) so you can pick a quiet moment to send. Prices come from DefiLlama.

### 12. Alerts and notifications

<img src="docs/img/alerts.png" alt="Alerts page with price alerts and wallet notifications" width="900" />

- **Price alerts:** "tell me when BTC is above or below a price". When one triggers you get a desktop notification and the alert switches off until you turn it on again.
- **Wallet notifications:** a notification when money arrives in or leaves a wallet (switch in Settings). Manual holdings never raise these.
- **Goals:** "reach $100,000" or "hold 1 BTC", with a progress bar and one notification when you get there.
- **Whole-portfolio alert and weekly summary** (Settings): a notification when the portfolio is down 5 to 30 percent in 24 hours, and a weekly summary with percentages only.
- **Send test notification** checks that your system allows notifications. With **Keep running in the tray** on, closing the window keeps Holdsight working quietly next to the clock.

### 13. Settings

<img src="docs/img/settings.png" alt="Settings page" width="900" />

Language (19), appearance (match system, dark, light), currency (12), refresh interval, which **networks** to check (turn off what you do not use to make refreshing faster), notifications, tray and start with the computer, **PIN lock**, your data, demo mode, connection test and About.

### 14. Back up your data (encrypted)

<img src="docs/img/backup.png" alt="Dialog that protects a backup with a password" width="900" />

**Save backup** creates one file with your wallets, manual holdings and buy prices, encrypted with your password (AES-256, with a key derived by PBKDF2 with 600,000 rounds). Importing recognises it and asks for the password. The password cannot be recovered. A plain **Export wallets** (JSON) and **Import wallets** also exist.

### 15. PIN lock

<img src="docs/img/lock.png" alt="Lock screen asking for a PIN" width="900" />

An optional PIN protects the window. It can also lock itself after 5, 15 or 30 minutes without use (Settings → Lock automatically).

### 16. 19 languages, right-to-left included

<img src="docs/img/arabic-rtl.png" alt="Holdsight in Arabic with the whole layout mirrored" width="900" />

English (default), Español, Français, Deutsch, Português, Italiano, Nederlands, Polski, Русский, Українська, Türkçe, 简体中文, 日本語, 한국어, Tiếng Việt, Bahasa Indonesia, हिन्दी, العربية and فارسی. Arabic and Persian mirror the whole layout. Pick the language in **Settings**.

### 17. Light and dark

<img src="docs/img/light-theme.png" alt="Holdsight light theme" width="900" />

Dark, light, or follow your system. The switch is instant.

### 18. Updates you can trust

<img src="docs/img/update.png" alt="Update available dialog" width="900" />

When a new version is ready you see what changed. **Update now** downloads it, checks the author's signature and the file's checksum, installs it and restarts Holdsight by itself. **Remind me tomorrow** postpones it.

<img src="docs/img/update-installing.png" alt="Installing the update" width="900" />

Every update carries a grace period. Only after it has passed does this "Update required" screen appear, so an important fix cannot be ignored forever:

<img src="docs/img/update-required.png" alt="Update required screen" width="900" />

<sub>The version numbers in the update screenshots are examples. More about how updates are verified: [Automatic updates](#automatic-updates).</sub>

## Download and install

1. Open the [latest release](../../releases/latest).
2. Download the file for your system:

| System | File |
| --- | --- |
| Windows 10 / 11 | `Holdsight-Setup-<version>-x64.exe` (installer, updates itself) or `Holdsight-Portable-<version>-x64.exe` (no install). ARM: `…-arm64.exe` |
| macOS | `Holdsight-<version>-mac-arm64.dmg` (Apple Silicon) or `…-mac-x64.dmg` (Intel) |
| Linux | `.AppImage` (runs anywhere) or `.deb` (Debian / Ubuntu) |

3. Start it, press **Add wallet**, paste a public address. Done. Or press **Add coins by hand** to start with exchange holdings.

**The first start shows a warning.** The installers are not code-signed, because a signing certificate costs money and this is a free project. Windows: *More info → Run anyway*. macOS: right-click → *Open*. Every release lists SHA-256 checksums so you can check your download is genuine.

## Is it safe?

Holdsight is built so that even a bug cannot cost you money:

- **Watch-only.** It only uses public addresses. It cannot sign or send anything and never handles a private key or seed phrase.
- **Local only.** No account, no server of ours, no analytics. Data is encrypted with the operating system's keychain when one is available.
- **Locked-down window.** The interface runs sandboxed without Node.js, cannot open windows or leave its own page, and has every web permission denied. A strict content policy blocks inline and remote scripts.
- **One narrow door to the internet.** All requests go through a single bridge that allows only `https` to a fixed list of public data servers and never to local or private addresses.
- **No dependencies at runtime.** The shipped app contains no third-party packages, only the Electron shell and our own code.
- **Hardened package.** Electron's risky switches (run as Node, Node inspector, extra file privileges, loading code outside the app archive) are turned off in the shipped build.
- **Tested.** 240+ automated tests, including the security rules and the update flow.

Read the details in [SECURITY.md](SECURITY.md). Found a problem? Please report it privately.

## Automatic updates

On Windows the installer version updates itself, and **an update is installed only if it is signed by the author**.

- Every release comes with a small manifest signed with an Ed25519 key that never leaves the author's computer. The matching public key is built into the app.
- The app refuses any manifest whose signature does not verify, any installer whose SHA-256 or size differs from the signed manifest, and any address that is not on the allowed list. Replaying an old manifest does nothing.
- Updates can come from **several places at once**: the author's own update server first, GitHub releases as a fallback. Every place serves the same signed files, so losing one never stops updates, and a hacked server cannot push anything without the key.
- The signed manifest can announce new update servers later ("mirrors"), so the project can move without everyone reinstalling.
- macOS and Linux show a notice and open the release page.

Running your own update server (a plain web folder, no software to install) is described in [server/README.md](server/README.md).

## FAQ

**What is a watch-only crypto wallet tracker?**
An app that shows what a wallet holds using only its public address. Nobody can spend from a public address, so it is safe to share with a tracker like this.

**Do I need to connect my wallet, sign in or give an API key?**
No. You paste an address or type the amount of exchange coins by hand. There are no logins and no API keys.

**Which blockchains does Holdsight support?**
Bitcoin, Litecoin, Dogecoin, XRP, Ethereum, Solana, TRON and 12 more EVM networks: BNB Chain, Base, Arbitrum, Optimism, Polygon, Avalanche, Gnosis, Linea, Scroll, zkSync Era, Mantle and Blast.

**How is it different from an online portfolio tracker?**
Online trackers need an account and keep your wallet list on their servers. Holdsight is a desktop app: your list of wallets, buy prices and history never leave your computer.

**Can I track exchange accounts like Binance or Coinbase?**
Yes, by typing the amounts (Manual holdings). Holdsight does not ask for exchange API keys, on purpose.

**Does it calculate taxes?**
No. It exports your assets and activity as CSV for a spreadsheet or tax tool. Profit and loss in the app is a simple comparison with your average buy price, in US dollars, and is not tax advice.

**Where do the prices come from?**
DefiLlama for coin prices and Frankfurter (European Central Bank rates) for currency conversion. Prices can be missing or delayed; the app tells you when a total may be incomplete.

**Is Holdsight free?**
Yes. MIT license, no ads, no paid tier.

## Build from source

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm start          # build and open the app
npm test           # 240+ automated tests
npm run dist:win   # make the Windows installer (also dist:mac, dist:linux)
```

Useful scripts:

| Command | What it does |
| --- | --- |
| `npm run check` | Build, run every test and a pre-flight check of the release files. Run this before pushing. |
| `npm run e2e` | Opens the real interface in a browser and checks every page. Needs Playwright. |
| `npm run update:keys` | Creates the update signing key (once). |
| `npm run update:server -- https://…` | Sets the update server built into the app. |
| `npm run update:sign -- --version X.Y.Z` | Signs a release. |
| `npm run update:publish -- --target …` | Sends a signed release to your own server over SSH. |
| `npm run update:check -- https://…` | Checks that your update server works. |

```
electron/    desktop shell: window, safe bridge, updater
src/renderer/core/   data logic with no screen code (balances, prices, profit and loss, backup)
src/renderer/ui/     the interface and the 18 translations (19 languages with English)
server/      how to host updates on your own server
test/        automated tests
scripts/     build, signing and release tools
```

## Contributing and license

Bug reports and ideas are welcome in [Issues](../../issues). Translations are in `src/renderer/ui/locales/`; see [CONTRIBUTING.md](CONTRIBUTING.md). MIT license, see [LICENSE](LICENSE).

Holdsight shows information from public sources and is not financial, tax or legal advice. Always confirm important numbers on a block explorer.

<sub>Keywords: crypto portfolio tracker, watch-only wallet tracker, read-only crypto tracker, desktop portfolio tracker, track Bitcoin Ethereum Solana wallets, multi-chain wallet tracker, private crypto tracker without account, open source, profit and loss, price alerts, staking tracker, Windows macOS Linux.</sub>
