# Bluetooth (BLE) design, behaviour and testing

## What is implemented
| Part | Where | Notes |
|---|---|---|
| Identity token (HMAC) | `BleIdentity.kt`, `server/src/utils/bleToken.js` | Same algorithm and test vectors on both sides |
| Advertising (lost phone) | `BleAdvertiser.kt` | Non-connectable, manufacturer data, company id `0xFFFF`, rotates every 5 min |
| Scanning (finder phone) | `BleScanner.kt` | Hardware filter on company id + prefix; accepts only tokens valid for the chosen phone's key |
| RSSI smoothing + states | `ProximityEstimator.kt` (and `web/js/proximity.js`) | Outlier rejection, exponential smoothing, trend, 2-sample dwell |
| Feedback | `BeepPlayer.kt`, `ProximityView.kt`, `FindActivity.kt` | Beep cadence by state, vibration, mute, volume |
| Foreground service | `DeviceLinkService.kt` | Keeps advertising + server link alive while "findable" is on |

**Not implemented:** connecting to the phone over Bluetooth (GATT), ringing it over Bluetooth, direction finding, UWB. The app never claims otherwise. Ringing without internet therefore does **not** work in this version; Bluetooth gives you a proximity readout only.

## What works with NO internet, and what needs it
| Capability | Internet needed? | Detail |
|---|---|---|
| Lost phone advertising its Bluetooth identity | **No** | Runs in the foreground service as long as the app/service is alive and Bluetooth is on |
| Finder scanning, RSSI, proximity states, beeps, vibration | **No** | Needs the finder phone to have the keys saved |
| Saving the keys on the finder phone | **Yes, once** | Happens automatically when the app's Home screen opens while signed in (and on the Find screen); stored encrypted. Diagnostics shows "Offline Bluetooth finding: READY" |
| Registering the phone / creating the account | Yes | One time |
| Seeing the lost phone on the website, GPS, ring, Lost Mode | Yes | Uses the server |
| Ringing over Bluetooth | **Not implemented** | Would need an authenticated GATT connection |

## Showing Bluetooth on the website radar
A website cannot scan Bluetooth. If the **finder** phone (Android app) has internet while scanning, it relays what it measured (smoothed RSSI + approximate state, every ~3 s) to `/api/finder/:id/sightings`. The laptop's Radar then shows "Bluetooth: CLOSE (-58 dBm, 2 s ago)" and a halo around the target. It disappears 15 s after the last relay (server clock). Scanning and beeps on the finder phone keep working with no internet; only the relay needs it. The relay carries no distance and no direction.

## Identity: why an arbitrary BLE device is never "your phone"
When you register a phone the server creates a random 32-byte `bleKey` for it and returns it only to the signed-in owner. Both the lost phone and your finder phone (same account) hold it.
```
windowIndex = floor(unixSeconds / 300)
token       = first 8 bytes of HMAC-SHA256(bleKey, "MFP1" || uint64_be(windowIndex))
advertised  = manufacturer data (company 0xFFFF): 'M', 0x01, token[8]     (10 bytes)
```
The finder accepts a packet only if its token equals the HMAC for windows (now-1, now, now+1) with the chosen phone's key. Anything else is ignored. Clocks must agree within a few minutes (phones set time from the network).

**Limits (be honest):** the token *identifies*, it does not *authenticate a channel*. Someone near you could record a token and replay it for up to ~15 minutes to make a fake device appear. That is acceptable for "find my own phone" proximity but is **why no command is accepted over Bluetooth**. Real offline ring needs a GATT connection with pairing/challenge-response; see roadmap. Android also rotates the radio (MAC) address, which helps privacy.

## Offline behaviour
* Scanning needs **no server**. The finder phone caches the Bluetooth keys of your phones while signed in with internet (`Prefs.finderProfiles`, stored encrypted). If you have never opened the Find screen online, there is nothing cached.
* The lost phone must already be **findable** (service running, Bluetooth on) *before* it is lost. A phone whose app was killed, rebooted without unlocking, or whose Bluetooth is off will not be heard.

## Permissions and Android versions
| Android | Needs |
|---|---|
| 8-11 (API 26-30) | `BLUETOOTH`, `BLUETOOTH_ADMIN`, **location** permission (and Location switched on) to scan |
| 12+ (API 31+) | runtime `BLUETOOTH_SCAN`, `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT` |
| 13+ | `POST_NOTIFICATIONS` for the service notification |
| 14+ | foreground service types `connectedDevice` (+ `location` when permitted) are declared |

`minSdk = 26`. Advertising needs hardware support for BLE peripheral mode (most phones from ~2016; Diagnostics shows "BLE advertising: SUPPORTED/NOT SUPPORTED").

## Background limits (what Android does)
* Scanning runs **only while the Find screen is open**. This is deliberate (battery, permissions).
* Advertising and the server link run in a foreground service with a permanent notification. Some manufacturers (Xiaomi, Oppo, Vivo, Samsung "sleeping apps", etc.) still kill apps; set battery to *Unrestricted* and lock the app in recents.
* After reboot the service restarts only if Android allows it from the boot receiver; open the app once after rebooting.
* Doze/App Standby can delay network use; the foreground service helps but cannot guarantee delivery.

## RSSI is approximate
Signal strength changes with walls, bodies, how the phone is held, case, radio hardware and interference. The app therefore shows *approximate proximity states* (VERY FAR ... FOUND), a trend, and smoothing - never metres and never a direction. Do not expect AirTag precision. The code is organised (`Proximity`, `ProximityEstimator`, `BleScanner` separated) so Bluetooth Direction Finding (AoA/AoD, needs special antenna hardware) or UWB can be added without rewriting the app.

## Testing with two physical Android phones
You need two phones (A = "lost", B = "finder"), both Android 8+, Bluetooth on, both signed in to the **same account**.

1. **Phone A:** run the app -> register the phone -> grant all permissions -> Battery: Unrestricted -> *Make this phone findable*. Open *Diagnostics*: Bluetooth AVAILABLE, BLE advertising SUPPORTED, Findable service RUNNING, **Advertising now: YES**. (If NO, the reason is shown, e.g. "Bluetooth is turned off".)
2. **Phone B:** run the app, sign in (internet needed once), open **Find a phone nearby**. The phone list should contain Phone A (this downloads the key). If empty: Phone A must have registered with BLE advertising supported.
3. Press **Start scanning**, grant permissions. Place the phones ~5 m apart: state should leave NO SIGNAL within seconds and show an RSSI (about -60 to -85 dBm).
4. Walk toward Phone A: RSSI rises, trend "getting stronger", state moves FAR -> SEARCHING -> GETTING CLOSER -> CLOSE -> VERY CLOSE -> FOUND (<= ~ -40 dBm, usually within centimetres to ~1 m), beeps speed up.
5. Walk away / put a wall between: signal weakens or disappears (NO SIGNAL after ~6 s).
6. Turn **Bluetooth off on A**: B returns to NO SIGNAL. Turn **Wi-Fi/data off on B**: scanning still works (offline).
7. Other tests: deny permissions (clear message), Bluetooth off on B (message), phone A killed from recents (not heard), three phones (only the chosen phone is detected), second account's phone (never detected - different key).

Record the results in `docs/testing.md` - these tests are **NOT RUN** in this delivery.

## Troubleshooting
* *Advertising now: NO (Too many Bluetooth advertisers)* - another app uses the advertiser; stop it or reboot.
* *Finder sees nothing* - check A: Findable ON, Diagnostics advertising YES, Bluetooth on, battery unrestricted; check B: permissions granted, Location switched **on** (Android 11 and older), you picked the right phone, clocks automatic.
* *Signal jumps around* - normal; the display is smoothed but BLE is noisy indoors.
