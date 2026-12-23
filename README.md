# MonitorFlare installer

Installs [MonitorFlare](https://github.com/s7net/MonitorFlare), a status page and uptime monitor, into your own Cloudflare account from the browser. The interface is in Persian and English.

This repository also holds the released build, `public/worker-bundle.js`. New installations use it, and existing ones download it when they update.

## What it does

1. Creates a D1 database and its tables.
2. Saves the admin account, the panel path and your brand name. It can generate the username, password and path for you.
3. Adds a Telegram bot for alerts, if you enter one.
4. Uploads the Worker, turns on its `workers.dev` address and schedules it to run every minute.

At the end it shows the addresses and sign-in details. Save them, because the password cannot be read back later.

## Cloudflare token

Create a custom API token with these permissions, limited to the account you install into:

| Scope | Permission | Access |
|---|---|---|
| Account | D1 | Edit |
| Account | Workers Scripts | Edit |
| Account | Account Settings | Read |

- Cloudflare's API does not accept calls from a browser, so the token **passes through a proxy** (`proxy-worker.js`). The proxy forwards only to `api.cloudflare.com`. To avoid the shared one, deploy your own as described below.
- The token is then saved in your Worker as the secret `CF_API_TOKEN`, so MonitorFlare can update itself. If you do not want that, delete the secret in Cloudflare after installing and update by hand.

## Run it yourself

```bash
git clone https://github.com/s7net/MonitorFlare-installer.git
cd MonitorFlare-installer
npm install
npm run dev
```

Open `http://localhost:5173`. `npm run build` writes the static site to `dist/`.

To use your own proxy, set `ALLOWED_ORIGIN` in `wrangler.toml` to the installer's address and deploy it:

```bash
npx wrangler deploy
```

Then put its address in `.env` and rebuild:

```bash
VITE_CORS_PROXY_URL=https://your-proxy.workers.dev
```

## Publish a release

Build and test MonitorFlare as its README describes, then copy the result to `public/worker-bundle.js` and push to `main`. Every installation sees it as an update, so push only a build that passed the release test.
