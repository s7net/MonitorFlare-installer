# MonitorFlare installer

Installs [MonitorFlare](https://github.com/s7net/MonitorFlare) in your Cloudflare account, from the browser.

**[installer.monitorflare.ir](https://installer.monitorflare.ir)**

You give it a Cloudflare token. It creates the database, uploads the Worker, sets the cron and shows you the panel address and password. Save those, you can't see the password again.

## The token

Make a custom token for the account you install into, with:

- D1: Edit
- Workers Scripts: Edit
- Account Settings: Read

Cloudflare's API can't be called from a browser, so requests go through a small proxy (`proxy-worker.js`) that only talks to `api.cloudflare.com`. If you'd rather not use mine, run your own, see below.

The token also stays in your Worker as `CF_API_TOKEN` so the panel can update itself. Delete that secret if you don't want it, and update by hand.

## Running it locally

```bash
git clone https://github.com/s7net/MonitorFlare-installer.git
cd MonitorFlare-installer
npm install
npm run dev
```

For your own proxy, set `ALLOWED_ORIGIN` in `wrangler.toml` to the address of your installer and run `npx wrangler deploy`. Then put the proxy's address in `.env` and build again:

```bash
VITE_CORS_PROXY_URL=https://your-proxy.workers.dev
```

## Releases

`public/worker-bundle.js` is the build that everyone gets, both new installs and updates from the panel. Whatever lands on `main` goes out as an update, so test it first.
