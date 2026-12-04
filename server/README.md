# Your own update server

Holdsight can get its updates from **your own web server** (a VPS, any hosting), not only from GitHub. The server is just a folder of files. No program has to run on it, nothing can be hacked through it: the app checks every update's signature with the public key built into it, so a server can only ever hand out what you signed.

You need: a web address that works over **https** (for example `https://example.com/holdsight/`) and a way to copy files to the server (SSH).

## Layout on the server

```
/var/www/holdsight-updates/
  update.json              signed description of the newest version
  update.json.sig          its signature
  v1.2.0/Holdsight-Setup-1.2.0-x64.exe
  v1.3.0/Holdsight-Setup-1.3.0-x64.exe
```

## One-time setup on the server

1. Make the folder:

   ```bash
   sudo mkdir -p /var/www/holdsight-updates
   ```

2. Serve it. Pick the one that matches your web server (not sure? `ls /etc/nginx /etc/caddy`).

   **nginx**: inside your existing `server { ... }` block for the domain:

   ```nginx
   location /holdsight/ {
       alias /var/www/holdsight-updates/;
       autoindex off;
       add_header Cache-Control "no-cache, must-revalidate" always;
       add_header X-Content-Type-Options "nosniff" always;
   }
   ```

   then `sudo nginx -t && sudo systemctl reload nginx`.

   **Caddy**: inside your site block in `/etc/caddy/Caddyfile`:

   ```
   handle_path /holdsight/* {
       root * /var/www/holdsight-updates
       file_server
       header Cache-Control "no-cache, must-revalidate"
   }
   ```

   then `sudo systemctl reload caddy`.

3. Test it from any computer:

   ```bash
   curl -I https://example.com/holdsight/update.json
   ```

   (It says 404 until the first release is sent. A 404 is fine. A certificate error is not: fix https first.)

## Tell the app about the server (once, before building a release)

```bash
npm run update:server -- https://example.com/holdsight/
```

This writes the address into `electron/update-sources.json`, which is built into the app. The app asks your server first and GitHub last.

You can also add or change servers **later, without a new installer**: sign a release with `--server https://new-address/` and the apps learn the new address from the signed manifest.

## Sending a release

```bash
npm run dist:win                                                  # build the installer into release/
npm run update:sign -- --version 1.3.0 --notes "What is new"      # sign it
npm run update:publish -- --target root@YOUR_SERVER:/var/www/holdsight-updates --version 1.3.0
npm run update:check -- https://example.com/holdsight/            # confirm it works as the app sees it
```

**Light mode (slow home internet).** Let GitHub build the release, download its `Holdsight-*` files into `release/`, sign them, then add `--from-github` to the publish command. Your server downloads the installers from GitHub itself and checks their SHA-256 before using them; from home only the two small files are sent.

```bash
npm run update:publish -- --target root@YOUR_SERVER:/var/www/holdsight-updates --version 1.3.0 --from-github
```

`update:publish` copies the installer first and swaps the two small files in last, each with one rename, so nobody ever sees half an update. It uses `ssh` and `scp` (included in Windows 10/11 and Git Bash). If your server is only reachable through a VPN, switch the VPN on first.

Upload the same `update.json` and `update.json.sig` to the GitHub release as well. Then GitHub works as a backup source.

## Safety notes

- The private signing key stays on your computer. Never copy it to the server.
- The server holds only public files. Do not put anything else in this folder.
- If the server is ever hacked, it still cannot push a bad update (no key), the worst it can do is stop serving updates. The app then falls back to GitHub.
