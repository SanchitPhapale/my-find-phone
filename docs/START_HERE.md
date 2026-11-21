# START HERE - from a blank Windows laptop to finding your phone

Follow the steps **in order**. Each ends with a **You should see** line so you know it worked.
What is verified and what is not: [FEATURE_STATUS.md](FEATURE_STATUS.md). More detail: [setup.md](setup.md), [deployment.md](deployment.md), [pwa.md](pwa.md), [ble.md](ble.md).

**Words:** *server* = the Node.js program that stores accounts and passes commands. *Atlas* = your free online MongoDB database. *Render* = free hosting for the server. *PWA* = the website installed like an app. *Android app* = the Kotlin app (the most reliable way to connect a phone). *Website phone* = a phone that is connected through the website/PWA only.

**Two ways to connect the phone you want to protect**
| | Android app (recommended) | Website / PWA on the phone |
|---|---|---|
| Shares GPS | Yes, also in the background | Only while the page is open and the phone is awake |
| Rings | Yes (alarm stream, vibration, flashlight) | Only with the page open and "Enable ringing" tapped |
| Bluetooth finding | Yes | **Not supported** |
The device you use to **find** the phone (laptop or any other phone) needs **nothing installed** - only the website.

---
## STEP 1 - Open and run the project in VS Code on Windows (about 30 min)
1. Install **Node.js LTS** (https://nodejs.org), **Git** (https://git-scm.com/download/win), **VS Code** (https://code.visualstudio.com). Defaults are fine.
2. Extract `my-find-phone.zip` to `C:\Dev\my-find-phone` (right-click -> Extract All).
3. VS Code -> *File -> Open Folder* -> `C:\Dev\my-find-phone`.
4. Open the terminal (**Ctrl + `**) and run: `node -v`, `npm -v`, `git --version`.
   **You should see** three version numbers (Node 20 or newer). *If PowerShell says "running scripts is disabled": use the terminal dropdown -> Command Prompt.*
5. Install the server's libraries:
   ```
   cd C:\Dev\my-find-phone\server
   npm install
   ```
   **You should see** "added ... packages" and a new `package-lock.json`.

## STEP 2 - MongoDB Atlas and environment variables (about 15 min)
1. https://www.mongodb.com/cloud/atlas -> create a **Free (M0)** cluster.
2. **Database Access -> Add New Database User**: name `myfindphone_app`, *Autogenerate Secure Password*, **save the password**, role *Read and write to any database*.
3. **Network Access -> Add IP Address -> Add Current IP Address**.
4. **Database -> Connect -> Drivers** -> copy the string. Replace `<password>`, and add `/myfindphone` before the `?`:
   `mongodb+srv://myfindphone_app:YOURPASSWORD@cluster0.xxxxx.mongodb.net/myfindphone?retryWrites=true&w=majority`
5. In `C:\Dev\my-find-phone\server`:
   * Copy the template - **PowerShell:** `Copy-Item .env.example .env`  **Command Prompt:** `copy .env.example .env`
   * Secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   * Notification keys: `npm run vapid` (prints 3 lines)
6. Open `server\.env` and fill in:  
   ```
   MONGODB_URI=<the string from step 4>
   JWT_SECRET=<the secret>
   VAPID_PUBLIC_KEY=<from npm run vapid>
   VAPID_PRIVATE_KEY=<from npm run vapid>
   VAPID_SUBJECT=mailto:your-real-email@example.com
   ```
   Save. `.env` is private and is never uploaded to GitHub.

## STEP 3 - Test the website and backend locally (about 10 min)
1. Checks that need no database: `npm test` and `npm run check` (in `server`). **You should see** all tests passing and "Wiring OK".
2. Start the server: `npm start`. **You should see** `mongodb.connected`, `push.enabled`, `server.listening {"port":4000...}`.
3. Browser: http://localhost:4000/health -> `"status":"ok"`, `"database":"connected"`.
4. Browser: http://localhost:4000 -> **Create an account**, sign in. **You should see** the Dashboard ("No phones registered yet" is correct).
5. **Real test of the live API** (new terminal, in `server`): `node scripts/live-check.js http://localhost:4000`
   **You should see** a list of PASS lines ending with `ALL SERVER-SIDE CHECKS PASSED`. It creates and deletes a throw-away account and a throw-away website phone. If any line says FAIL, send me that line.
6. Optional: the written integration tests - PowerShell `$env:TEST_MONGODB_URI="<your string>"; npm run test:integration`.

## STEP 4 - Upload to GitHub (about 10 min)
```
cd C:\Dev\my-find-phone
git init
git add .
git status
```
**Check `server/.env` is NOT in the list.** Then:
```
git commit -m "My Find Phone"
```
On https://github.com: **New repository** -> `my-find-phone` -> leave "Add a README" **unticked** -> Create. Then (replace YOUR-NAME):
```
git branch -M main
git remote add origin https://github.com/YOUR-NAME/my-find-phone.git
git push -u origin main
```
**You should see** your files on GitHub.

## STEP 5 - Connect GitHub to Render and deploy the backend (about 15 min)
1. https://render.com -> sign up with GitHub.
2. **New + -> Web Service** -> your `my-find-phone` repo:

   | Field | Value |
   |---|---|
   | Root Directory | `server` |
   | Build Command | `npm install` |
   | Start Command | `npm start` |
   | Instance type | Free |
   | Health Check Path | `/health` |

3. **Environment** tab: `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SERVE_WEB=true` (same values as your `.env`; do **not** add PORT).
4. **Atlas must accept Render:** *Network Access* -> add the Render outbound IPs from your service's **Connect -> Outbound** menu. (Temporary fallback `0.0.0.0/0` with a strong password: [deployment.md](deployment.md#mongodb-atlas-network-access).)
5. **Create Web Service**, wait for "Live", open `https://YOUR-SERVICE.onrender.com/health`.
   **You should see** `"status":"ok"` and `"database":"connected"`.
6. Check the real hosted API: `node scripts/live-check.js https://YOUR-SERVICE.onrender.com` (from `server`; the first request may take ~1 minute: the free server sleeps when idle).

## STEP 6 - Frontend and the production API URL
**Option A (default - nothing to do):** the same Render service also serves the website (`SERVE_WEB=true`). Open `https://YOUR-SERVICE.onrender.com`. The website uses the same address for the API (`web/config.js` has `API_BASE_URL: ""`).

**Option B (website on a separate static host):** Render -> **New + -> Static Site** -> same repo:
| Field | Value |
|---|---|
| Build Command | `cd web && node write-config.js` |
| Publish Directory | `web` |
| Environment variable | `API_BASE_URL` = `https://YOUR-SERVICE.onrender.com` |

Then on the **API** service set `SERVE_WEB=false` (optional) and `CLIENT_URLS=https://YOUR-STATIC-SITE.onrender.com`, redeploy. Changing the API address later = change the variable and redeploy; no code edit. Details and Netlify/Cloudflare: [deployment.md](deployment.md).
**Android app:** the sign-in screen has a *Server address* box, or set `API_BASE_URL` in `android\MyFindPhone\gradle.properties`. Release builds accept `https://` only.

## STEP 7 - Install the PWA on your Android phone and register it (about 10 min)
Use this when you want the phone to be connected **without** the Android app. (For the Android app path, see the end of this step.)
1. On the phone, open **Chrome** -> `https://YOUR-SERVICE.onrender.com` -> **Sign in** (or create an account).
2. Menu **⋮ -> Install app** (or the **Install app** button at the top). Open the installed app.
3. Menu **This phone** -> **Connect this phone** (give it a name).
   **You should see** "Connected as ...". The secret is saved only in this browser.
4. Press **Start sharing** and **Allow** location. Also tick **Keep the screen on**, press **Enable ringing** (needs a tap each time the page opens), and **Notifications for this phone** (Allow).
   **You should see** the events list say "Started sharing", and "Last position sent" gets a time and an accuracy.
5. **Keep this page open and the screen on** (ideally plugged in, battery saver off). A website cannot keep reporting when Chrome is paused in the background - see the limits below.
6. On your laptop (Step 8) the phone should show **Online** within a minute.

*Android app path:* Android Studio -> open `android\MyFindPhone` -> set `API_BASE_URL` (Step 6) -> connect the phone by USB (Developer options -> USB debugging) -> **Run**. In the app: sign in -> **Register this phone** -> grant permissions (Bluetooth Allow, Location **Precise**, Notifications) -> **Allow location all the time** -> Battery: **Unrestricted** -> **Make this phone findable** -> open **Diagnostics** (rows should be green). *The Kotlin code has not been compiled by me; expect to fix a few errors on the first build.*

## STEP 8 - Find the phone from your laptop or another phone (nothing to install)
1. Open `https://YOUR-SERVICE.onrender.com` and sign in with the same account.
2. **Dashboard** -> your phone: Online/Offline, battery (only if the phone reports it), last seen.
3. **Radar** -> choose the phone. The bright marker is its latest real report; green dots are its real past positions. Press **Track live (5 min)** for updates every ~10 s.
   * For **distance and direction**, press **Use my location on this device** and allow it. They appear only if both GPS errors are small compared with the distance. Otherwise the page tells you why (a laptop's location is often tens or hundreds of metres off, so it may say "closer than the GPS error").
4. **Location** -> map, accuracy circle, trail, history. Badge **LIVE** = a fresh report arrived; **LAST KNOWN** = it did not.
5. **Find -> RING MY PHONE** and watch the list: Accepted, Queued, Delivered, Acknowledged, **Executed**.
   * **Executed** = the phone itself confirmed the sound started. **Failed** = it tried and could not (the reason is shown, e.g. "sound is blocked"). **Queued / Expired** = it did **not** ring.
   * Press **STOP RINGING**.
6. **Lost Mode** -> message + number (shown on the phone when it next connects).

## STEP 9 - Test GPS, ringing and Bluetooth with two phones
Phone **A** = the one you "lose" (app or website phone). Phone **B** = a second **Android** phone with the app (needed for Bluetooth). Laptop = the finder screen.
**9a - GPS and live tracking.** A connected and sharing. Laptop -> Radar -> *Track live*. Walk outside with A. **Expect:** position updates about every 10 s, trail grows, badge LIVE. Then lock A's screen: the **Android app** should keep reporting; a **website phone will probably stop** (that is the documented limit). Write down what happened.
**9b - Remote ring.** Laptop -> Find -> Ring. **Expect:** A rings and the list reaches **Executed**. Test with A on silent (Android app plays on the alarm stream; a website phone plays at its media volume). Test with A's app/page closed: it must stay **Queued** then **Expired** (not supported).
**9c - Bluetooth (needs the Android app on both).** A: *Make this phone findable* (Diagnostics -> "Advertising now: YES"). B: sign in with internet once, open **Find a phone nearby** -> Start scanning. Walk toward A: RSSI rises, state goes FAR -> ... -> VERY CLOSE, beeps speed up. Turn off B's Wi-Fi/data: scanning still works. With B online, the laptop **Radar -> Bluetooth** panel shows B's detection ("relayed from your Android phone"). Full steps: [ble.md](ble.md#testing-with-two-physical-android-phones).
**Report back** each result as PASS / FAIL / not tried, with any message shown. That fills the "needs testing" rows in [FEATURE_STATUS.md](FEATURE_STATUS.md).

---
## Honest limits (read once)
* **Website phone (PWA):** shares location and rings **only while its page is open and the phone is awake**. Chrome pauses background pages, so reporting stops when the screen turns off or you switch apps. Sound plays at the phone's volume, cannot override silent / Do Not Disturb, and needs "Enable ringing" tapped after each page load. A push notification can nudge the person to open the page but cannot ring the phone. No Bluetooth. Battery only if Chrome provides it. iPhones: vibration is not available.
* **Android app:** a visible notification is required; makers such as Xiaomi/Oppo/Vivo/Samsung may still stop it - set battery to *Unrestricted*. Remote commands reach it only while its service is running with internet; **Firebase push is not implemented**, so a killed app cannot be rung. A phone that is off, or out of battery, cannot answer.
* **GPS** needs internet on the lost phone to reach you; indoors it may only have a rough Wi-Fi position.
* **Bluetooth** gives *approximate proximity*, never exact distance or direction; a website cannot scan Bluetooth.
* **Render free** sleeps when idle (first request ~1 minute).

## Troubleshooting
| Problem | What to do |
|---|---|
| `Could not connect to MongoDB` | Check `MONGODB_URI` (password, `/myfindphone`), Atlas **Network Access** (your IP / Render's IPs). |
| `live-check` FAIL on step 1 | Server not running or wrong address; open `/health`. |
| "Install app" does not appear | Use **HTTPS** (the Render address), Chrome, reload once. A plain `http://192.168...` address cannot install or use push. |
| This phone: "Location permission was denied" | Chrome -> lock icon -> Permissions -> Location **Allow**, also Android Settings -> Location **On**; press Start sharing again. |
| Website phone stops reporting | Screen turned off / page hidden. Keep it open and awake, tick "Keep the screen on", plug it in, or use the Android app. |
| Ring = **Failed: sound is blocked** | On the phone open **This phone** -> press **Enable ringing** (after every reload). |
| Ring stays **Queued** | The phone is offline, not sharing, or its page/app is closed. It expires in ~2 minutes; nothing happened. |
| Radar says "Closer than the GPS error" | Normal when you are near the phone: use Ring or Bluetooth instead. |
| Radar has no dots / "no position yet" | The phone never reported; press Start sharing / check Diagnostics. |
| Bluetooth panel: "no fresh detection" | Phone B must be scanning **with internet** for the relay; the lost phone must be findable with Bluetooth on. |
| Notifications "not configured" | Run `npm run vapid`, set the 3 VAPID variables (local and Render), restart/redeploy. |
| First request on Render is slow | Free instance waking up (~1 minute). |
| Android Studio shows red errors | Copy the first error message to me; first-build fixes are expected. |
