# Deployment

Two ways to host the website:

* **Option A - one service (simplest, recommended):** the Render Web Service runs the API **and** serves the website (`SERVE_WEB=true`). One URL for everything, no CORS needed.
* **Option B - separate static site:** website on a Render Static Site (or Netlify/Vercel/Cloudflare Pages), API on a Render Web Service. Requires `CLIENT_URLS`.

Your Windows PC is **not** needed once the API is on Render.

## Know the limits of free hosting (verify current terms on the providers' sites)
* **Render free web services sleep after a period of inactivity** and take up to roughly a minute to start on the next request. They are **not** guaranteed always-on, and free instance hours are limited per month. While a findable phone keeps polling, its requests count as traffic and may keep the server awake (which also uses up free instance hours); if the phone is offline and nobody visits, the server can sleep, and the first request afterwards is slow. Remote ring works only while the phone's app is running and online - there is no push notification yet.
* Render free web services have no persistent disk; this project stores everything in MongoDB Atlas, so nothing is lost.
* **MongoDB Atlas M0 (free):** 512 MB, shared; fine for learning.
* Paid plans remove sleeping. Nothing in this project requires a paid service.

## 1. Push to GitHub
See [setup.md step 12](setup.md#12-save-to-git-and-push-to-github).

## 2. Create the backend on Render
Render dashboard -> **New + -> Web Service** -> connect your GitHub repo `my-find-phone`.

| Setting | Value |
|---|---|
| Name | `my-find-phone-api` (becomes `https://my-find-phone-api.onrender.com`) |
| Region | nearest to you |
| Branch | `main` |
| **Root Directory** | `server` |
| Runtime | Node |
| **Build Command** | `npm install` |
| **Start Command** | `npm start` |
| Instance type | Free |
| Health Check Path | `/health` |

**Environment variables** (Render -> service -> *Environment*):

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | your Atlas connection string (with `/myfindphone`) |
| `JWT_SECRET` | 32+ random characters (generate with the command in setup.md step 6) |
| `SERVE_WEB` | `true` (Option A) or `false` (Option B) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional but needed for notifications: run `npm run vapid` on your laptop; subject like `mailto:you@example.com` |
| `CLIENT_URLS` | Option B only: your website origin, e.g. `https://my-find-phone-web.onrender.com` (no trailing slash; comma-separate several) |

Do **not** set `PORT` - Render provides it and the server reads `process.env.PORT`.
(Alternative: use **New + -> Blueprint** with the included `render.yaml`; it asks you for `MONGODB_URI`.)

Click **Create Web Service**. When the log says `server.listening`, open `https://<your-service>.onrender.com/health`. Expected: `{"status":"ok",...,"database":"connected"}`. If `degraded`, Atlas is not reachable - see below.

### MongoDB Atlas network access
Atlas only accepts connections from IP addresses you allow.
1. Render shows the **outbound IP ranges** for your region in its dashboard/docs (service -> *Connect* menu -> Outbound). Add **those** ranges in Atlas -> *Network Access* (preferred; a free service shares them with other Render users, so still use a strong unique DB password).
2. If you cannot, the fallback is `0.0.0.0/0` (anywhere). That exposes the database *port* to the internet and relies entirely on your password - use only temporarily, with a long random database password, a database user restricted to this one database, and remove it when you can. Not recommended as a default.
3. Remove your home IP entry if you no longer develop locally.

## 3. Option A - done
Open `https://<service>.onrender.com`, register, sign in. Website and API share one address.

## 4. Option B - separate static website
Render -> **New + -> Static Site** -> same repo.

| Setting | Value |
|---|---|
| Root Directory | *(leave empty)* |
| **Build Command** | `cd web && node write-config.js` |
| **Publish Directory** | `web` |
| Environment variable | `API_BASE_URL` = `https://my-find-phone-api.onrender.com` |

`write-config.js` writes `web/config.js` from that variable at build time, so changing the backend address never needs a code edit - change the variable and redeploy. Then set `CLIENT_URLS` on the API to this static site's URL and redeploy the API.
`web/_headers` (included) makes Netlify/Cloudflare Pages send `Cache-Control: no-cache` for `sw.js` and `config.js`; on a Render Static Site add the same two headers in *Static Site -> Headers*. Without them phones may keep an old service worker for a while.
Netlify/Vercel/Cloudflare Pages: same idea - build command `cd web && node write-config.js`, publish directory `web`, variable `API_BASE_URL`.
*Why not a normal environment variable in the browser?* Static hosts only inject variables at build time; the file is public, so it contains **only** the API address, never secrets.

## 5. Point the Android app at production
* Quick: in the app's sign-in screen set **Server address** to `https://<service>.onrender.com`.
* Build-time default: edit `API_BASE_URL` in `android/MyFindPhone/gradle.properties`, rebuild.
* Release builds refuse `http://` addresses.

## 6. Test the deployed system from a real phone
1. Open the HTTPS website on the phone, register, sign in.
2. In the Android app use the HTTPS address, register the phone, turn on *findable*.
3. From the website (on another device) press **Ring**. Remember the first request may take ~1 minute if the server was asleep.

## Release APK (not Play Store ready)
1. Android Studio -> *Build -> Generate Signed App Bundle / APK* -> APK -> create a new keystore (**keep it and its passwords safe and out of Git**).
2. Choose `release` -> Finish. Output in `app/release/`.
Publishing to Google Play additionally needs: a Play developer account, privacy policy, Data Safety form, permission justifications (Bluetooth, location, foreground service), target-API compliance, and extensive testing on many devices. **This project is not ready for that yet.**

## Changing secrets
`JWT_SECRET`: change it in Render -> Environment -> redeploy. All signed-in users must sign in again. See also [security.md](security.md#if-a-secret-is-exposed).
