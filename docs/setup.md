# Setup guide for Windows (beginner friendly)

> The shortest path, in order, is **[START_HERE.md](START_HERE.md)**. This page is the detailed reference with troubleshooting.

Everything below assumes **Windows 10/11**. Commands are marked **PowerShell** or **Command Prompt (cmd)** when the syntax differs. In VS Code, open the terminal with `Ctrl + ` ` (backtick); its default is PowerShell. You can switch with the dropdown next to the **+** in the terminal panel.

> **Never** commit `.env` or paste secrets into website/JavaScript files. `.gitignore` already blocks `.env`.

## 0. What you need (all free)
| Software | Why | Download |
|---|---|---|
| Node.js **LTS** (20 or 22) | runs the API | https://nodejs.org |
| Git | version control | https://git-scm.com/download/win |
| VS Code | editor | https://code.visualstudio.com |
| Android Studio | builds the Android app (includes a JDK) | https://developer.android.com/studio |
| MongoDB Atlas account | cloud database | https://www.mongodb.com/cloud/atlas |
| GitHub account | hosts your code | https://github.com |
| Render account | hosts the API | https://render.com |
| An Android phone (two for Bluetooth tests) | real BLE testing | - |

## 1. Download and open the project
1. Download `my-find-phone.zip`.
2. Right-click it -> **Extract All...** -> choose `C:\Dev` -> Extract. You get `C:\Dev\my-find-phone`.
3. Start VS Code -> **File -> Open Folder...** -> `C:\Dev\my-find-phone`. Click "Yes, I trust the authors".

## 2. Install and verify Node.js
Install the **LTS** installer (keep default options). Close and reopen VS Code, then in its terminal (any folder):
```
node -v
npm -v
```
Expected: something like `v22.x.x` and `10.x.x` (Node must be 20 or newer).
*If PowerShell says "running scripts is disabled"* use Command Prompt in the terminal dropdown, or run once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

## 3. Install and configure Git
Install with default options. Then (any terminal):
```
git --version
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```
Expected: `git version 2.x`. (Use the same email as your GitHub account.)

## 4. Install Android Studio
1. Install with the **Standard** setup. It downloads the Android SDK.
2. Open **More Actions -> SDK Manager** (or *Tools -> SDK Manager*): under **SDK Platforms** tick **Android 14 (API 34)**; under **SDK Tools** make sure **Android SDK Build-Tools**, **Platform-Tools** and **Android Emulator** are ticked -> Apply.
3. **JDK:** nothing extra to install. Android Studio ships its own JDK (17+), which this project's Gradle setup uses.

## 5. MongoDB Atlas (database)
1. Sign in to Atlas -> **Create** a project -> **Build a Database** -> choose the **Free (M0)** tier -> pick the region nearest you -> Create.
2. **Database Access -> Add New Database User.** Authentication: *Password*. Username e.g. `myfindphone_app`, click *Autogenerate Secure Password* and **save it**. Privileges: *Read and write to any database* (or restrict to the `myfindphone` database). Add User.
3. **Network Access -> Add IP Address -> Add Current IP Address** (for local development). *Do not* choose "Allow access from anywhere" as your default - see [deployment.md](deployment.md#mongodb-atlas-network-access) for Render.
4. **Database -> Connect -> Drivers.** Copy the connection string. It looks like `mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`.
5. Replace `<password>` with your password (if it contains symbols like `@ : / ?` URL-encode them, or regenerate a letters-and-digits password) and add the database name before `?`: `.../myfindphone?retryWrites=true&w=majority`.

Free-tier limits (check Atlas for current numbers): 512 MB storage, shared resources. Plenty for this project.

## 6. Configure the server (`server/.env`)
In the VS Code terminal:
```
cd C:\Dev\my-find-phone\server
```
Copy the template (**PowerShell**): `Copy-Item .env.example .env`   |   (**cmd**): `copy .env.example .env`

Generate a secret:
```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
Open `server\.env` in VS Code and set:
```
MONGODB_URI=<your connection string from step 5>
JWT_SECRET=<the long random text just generated>
```
For notifications (PWA) also run `npm run vapid` and paste its three lines (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:your-email`). Leave the other values as they are. Save.

## 7. Install dependencies and start the server
In `C:\Dev\my-find-phone\server`:
```
npm install
npm start
```
Expected after `npm install`: "added NNN packages" and a new `package-lock.json` (commit it to Git later).
Expected after `npm start`:
```
... INFO  mongodb.connected {"db":"myfindphone"}
... INFO  server.listening {"port":4000,"env":"development","serveWeb":true}
```
If you see "Could not connect to MongoDB", jump to [Troubleshooting](#troubleshooting).

## 8. Check it works
* Browser: <http://localhost:4000/health> -> `{"status":"ok","service":"my-find-phone-api",...,"database":"connected",...}`
* PowerShell: `curl.exe http://localhost:4000/health` (use `curl.exe`; plain `curl` is a PowerShell alias).
* Website: <http://localhost:4000> -> landing page. Click **Create an account**, register, you land on the Dashboard ("No phones registered yet" is correct).

## 8b. Try the app features on the laptop
* The PWA features (install, offline, notifications) work on `http://localhost:4000` in Chrome. On your **phone** they need HTTPS, i.e. the deployed Render address (a LAN address like `http://192.168...` is not accepted by browsers for service workers or push).
* Live tracking and ringing need the Android app, which can talk to your laptop's server with `http://<laptop-LAN-IP>:4000` in debug builds.

## 9. Website with a different tool (optional)
The website also works from VS Code **Live Server** (port 5500): open `web/index.html` with Live Server. Because the page is on another port, it automatically talks to `http://localhost:4000`. You can set a different address in the **Server address** box on the sign-in page. Stop and restart the API if you change `.env`.

## 10. Run the Android app
1. Android Studio -> **Open** -> select `C:\Dev\my-find-phone\android\MyFindPhone`.
2. Wait for **Gradle sync** (first time downloads Gradle 8.7 and libraries - several minutes, needs internet). If it asks to trust the project, accept. *The Gradle wrapper JAR is not included in the ZIP; Android Studio handles this itself.*
3. **Emulator:** *Tools -> Device Manager -> Create Device* (Pixel, API 34) -> start it. The emulator reaches your PC at `http://10.0.2.2:4000` (the default). **The emulator cannot test Bluetooth.**
4. **Physical phone (recommended):** on the phone: *Settings -> About phone -> tap Build number 7 times*, then *Developer options -> USB debugging ON*. Connect by USB and accept the prompt. The phone appears in Android Studio's device list.
   * To reach the server on your PC the phone must be on the **same Wi-Fi**. Find your PC address: `ipconfig` -> "IPv4 Address" (e.g. `192.168.1.23`). In the app's sign-in screen set **Server address** to `http://192.168.1.23:4000` (http works in **debug builds only**).
   * Windows may ask to allow Node.js through the firewall -> allow **Private networks**.
5. Press the green **Run** button. The app opens.
6. In the app: **Create a new account** (or sign in) -> *Register this phone* -> grant permissions -> Home -> **Make this phone findable**. In the website Dashboard the phone appears with "Online" within a minute.

## 11. Test locally (quick tour)
1. Website -> Find -> **RING MY PHONE**. Watch the timeline: *Accepted -> Queued -> Delivered -> Acknowledged -> Executed*. The phone plays the alarm. Press **STOP RINGING**.
2. Website -> Location: shows the phone's location once it has reported one (needs location permission). Press **Track for 5 min**: the badge turns **LIVE** and the marker moves while the phone sends positions (walk around outside for a real test).
3. Android -> Diagnostics: every row should be green.
4. Two-phone Bluetooth test: [ble.md](ble.md).

Run the automatic checks:
```
cd C:\Dev\my-find-phone\server
npm test
npm run check
cd ..
node scripts\check-web.js
```

## 12. Save to Git and push to GitHub
```
cd C:\Dev\my-find-phone
git init
git add .
git status
```
Check that `server/.env` is **not** in the list (it must not be). Then:
```
git commit -m "Initial commit: My Find Phone"
```
On github.com: **New repository** -> name `my-find-phone` -> **leave "Add README/.gitignore" unticked** -> Create. Then (replace `YOUR-NAME`):
```
git branch -M main
git remote add origin https://github.com/YOUR-NAME/my-find-phone.git
git push -u origin main
```
GitHub asks you to sign in in the browser the first time.

## 13. Deploy
Follow [deployment.md](deployment.md) (Render backend, optional separate static website, Android pointing at the deployed HTTPS address).

## 14. Build a debug APK
Android Studio -> **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** -> click *locate* in the popup. File: `android\MyFindPhone\app\build\outputs\apk\debug\app-debug.apk`. Copy it to a phone (USB/cloud), open it, allow "install unknown apps" for that file manager when asked. A *release* APK needs a signing key and more steps; see deployment.md.

## Troubleshooting
| Problem | Fix |
|---|---|
| `MONGODB_URI is required` | `.env` is missing or in the wrong folder: it must be `server\.env`. |
| `Could not connect to MongoDB` / `ENOTFOUND` / `bad auth` | Wrong password or user; password has unencoded symbols; your IP changed (Atlas -> Network Access -> add current IP); no internet. |
| `EADDRINUSE 4000` | Another program uses port 4000. Set `PORT=4100` in `.env`, restart, and use that port everywhere. |
| `npm` not recognised | Reopen VS Code after installing Node. |
| PowerShell blocks scripts | Use Command Prompt or `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| Website: "Cannot reach the server" | API not running, or wrong address (sign-in page -> Server address). |
| Phone: "Cannot reach the server" | Same Wi-Fi? Using the PC's LAN IP (not `localhost`)? Firewall allowed Node.js? Debug build for `http://`? |
| Gradle sync fails | Needs internet; *File -> Invalidate Caches / Restart*; make sure SDK 34 is installed; Android Studio up to date. |
| Phone shows Offline on the website | Findable service stopped (battery optimisation), no internet, or app force-stopped. Check Diagnostics. |
| Ring stays "Queued" | The phone has not fetched it (offline). It expires after ~2 minutes. Nothing happened on the phone. |
| BLE finder finds nothing | See [ble.md](ble.md#troubleshooting). |
| Leaked a secret | See [security.md](security.md#if-a-secret-is-exposed). |
