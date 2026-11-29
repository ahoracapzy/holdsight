## Which file do I download?

| System | File |
| --- | --- |
| Windows 10 / 11 | `Holdsight-Setup-<version>-x64.exe` (installer, updates itself) or `Holdsight-Portable-<version>-x64.exe` (no install). Windows on ARM: `…-arm64.exe` |
| macOS | `Holdsight-<version>-mac-arm64.dmg` (Apple Silicon) or `…-mac-x64.dmg` (Intel) |
| Linux | `.AppImage` (runs anywhere) or `.deb` (Debian / Ubuntu) |

## First start

The installers are **not code-signed** (a certificate costs money), so your system shows a warning the first time. This is expected for a free project. Check the download against `SHA256SUMS.txt` to be sure it is genuine.

- **Windows:** More info → Run anyway.
- **macOS:** right-click the app → Open → Open. If it says the app is damaged: `xattr -cr "/Applications/Holdsight.app"`.
- **Linux AppImage:** `chmod +x Holdsight-*.AppImage`. If it will not start, try `--no-sandbox`.

## Good to know

- Holdsight is **read-only**. It only uses public addresses and never asks for a private key or seed phrase. Your data stays on your computer.
- **Updates:** the Windows installer version updates itself. Every update is signed with the author's key and checked before it is installed; the app refuses anything else. macOS and Linux show a notice and open this page.
- Verify a download: `sha256sum -c SHA256SUMS.txt` (Linux), `shasum -a 256 -c SHA256SUMS.txt` (macOS), `Get-FileHash <file>` (Windows PowerShell).
- Found a security problem? Please report it privately, see SECURITY.md.
