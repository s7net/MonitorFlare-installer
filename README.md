# MonitorFlare installer

Installs [MonitorFlare](https://github.com/s7net/MonitorFlare) in your Cloudflare account from the browser.

**[Open the installer](https://monitorflare-installer.pages.dev)**

It creates the database, uploads the Worker and sets the cron. At the end you get the panel address and password. Save them, the password is only shown once.

## Token permissions

| Permission | Access |
|---|---|
| D1 | Edit |
| Workers Scripts | Edit |
| Account Settings | Read |

The token goes through a small proxy ([proxy-worker.js](proxy-worker.js)), because browsers can't call the Cloudflare API directly. The proxy only talks to `api.cloudflare.com`. You can also run your own.

The token is saved in your Worker as `CF_API_TOKEN`, for updates from the panel. If you don't want that, delete the secret after installing.

## Run locally

```bash
git clone https://github.com/s7net/MonitorFlare-installer.git
cd MonitorFlare-installer
npm install
npm run dev
```

### Your own proxy

1. Set `ALLOWED_ORIGIN` in `wrangler.toml` to your installer's address.
2. Run `npx wrangler deploy`.
3. Put the proxy address in `.env` and build again:

```bash
VITE_CORS_PROXY_URL=https://your-proxy.workers.dev
```

## Releases

`public/worker-bundle.js` is the MonitorFlare build. Panels update from it, so anything pushed to `main` reaches everyone. Test it first.
