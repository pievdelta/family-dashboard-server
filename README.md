# Family Dashboard Server

The home server behind the **Family Dashboard** Roku app and the **Chore Bounty Board**
Android app. It gathers your family calendar, weather, travel times, the school bus and
chores, and hands them to the TV. Your data stays on your computer and in a Firebase
project that belongs to you.

## Get the apps

| Roku | iPhone and iPad | Android phones and tablets | Fire tablets and Fire TV |
|:---:|:---:|:---:|:---:|
| [![Roku](docs/apps/roku.png)](https://channelstore.roku.com/details/741101af637130824709cb67f360a103:5e0d4491925134d1f98af6c93758b80e/family-dashboard) | [![App Store](docs/apps/app-store.png)](https://apps.apple.com/app/id6841762737) | [![Google Play](docs/apps/google-play.png)](https://play.google.com/store/apps/details?id=io.loux.familydashboard) | [![Amazon Appstore](docs/apps/amazon.png)](https://www.amazon.com/dp/B0HS8H61TD) |
| [Roku Channel Store](https://channelstore.roku.com/details/741101af637130824709cb67f360a103:5e0d4491925134d1f98af6c93758b80e/family-dashboard) | [App Store](https://apps.apple.com/app/id6841762737) | [Google Play](https://play.google.com/store/apps/details?id=io.loux.familydashboard) | [Amazon Appstore](https://www.amazon.com/dp/B0HS8H61TD) |

Scan a code with a phone's camera, or click the link. Any other smart TV can show the
dashboard in its web browser (see [The TV page](#the-tv-page-any-smart-tv)). The server's
setup page shows the same codes.

## Install on a Mac (easiest)

1. Download **Family-Dashboard-Server-x.y.z.pkg** from the
   [latest release](../../releases/latest) and open it.
   - From 5.13.1 the installer is signed and notarized by Apple, so it opens with a
     normal double-click. (Older installers weren't: macOS called them "can't be
     verified" and needed **Open Anyway** in **System Settings > Privacy & Security**.)
2. When it finishes, your browser opens the setup page
   (`http://localhost:3000/setup`). It walks you through connecting Firebase and
   pairing phones.
3. Open the Family Dashboard on your Roku. It finds the server by itself.

The installer brings its own copy of Node, runs the server in the background whenever
you're logged in, and restarts it if it ever stops. It needs macOS 13.5 or newer and
works on Intel and Apple silicon Macs.

| What | Where |
|---|---|
| Your settings, keys and log | `~/Library/Application Support/Family Dashboard/Settings` |
| The program | `~/Library/Application Support/Family Dashboard` |
| Remove it | Double-click **Uninstall Family Dashboard** in that folder |

For a Mac that lives by the TV, turn on automatic login so the server comes back
after a power cut.

## Install on Windows

Get **Family Dashboard Server** from the Microsoft Store, then open it from the Start
menu. Your browser opens the setup page, the same as on a Mac.

It runs in the background whenever you're signed in to Windows (you can turn that off in
**Settings > Apps > Startup**), and the Store keeps it up to date. Opening it from the
Start menu again just opens the setup page. Needs 64-bit Windows 10 (version 1809) or
Windows 11.

| What | Where |
|---|---|
| Your settings, keys and log | `%LOCALAPPDATA%\Packages\<Family Dashboard Server>\LocalState\Settings` (the setup page's **Open folder** button goes there) |
| Remove it | **Settings > Apps**, Family Dashboard Server, **Uninstall** (this removes the settings too) |

Set the PC never to sleep (**Settings > System > Power**), or the dashboard stops while
it sleeps. Music on the TVs isn't available on Windows yet.

## Install on Linux (and Raspberry Pi)

On Ubuntu, Debian, Raspberry Pi OS (64-bit) or another Linux with systemd, open a
terminal and run this as yourself (not with `sudo`; it asks for your password when it
needs it):

```
curl -fsSL https://github.com/pievdelta/family-dashboard-server/releases/latest/download/install-linux.sh | bash
```

It downloads Node and the newest server, checks both against their checksums, and sets
the server to start whenever the computer starts, even before anyone logs in. It prints
the setup page's address when it's done. Run the same command again to repair it.
Updates come from the setup page, as on a Mac.

A Raspberry Pi 4 or 5 makes a good always-on server. Use the 64-bit Raspberry Pi OS.

| What | Where |
|---|---|
| Your settings, keys and log | `~/.local/share/family-dashboard/Settings` |
| The program | `~/.local/share/family-dashboard` |
| Its status | `systemctl status family-dashboard` |
| Remove it | the same command, ending `\| bash -s -- --uninstall` (settings are kept; add `--delete-settings` to remove them too) |

Music on the TVs works on Linux too: `sudo apt install shairport-sync` for AirPlay (see
[Music on the TVs](#music-on-the-tvs-optional)).

## Web page

`http://<server address>:3000/` is the family dashboard for a computer or phone browser:
it fills the window, has a light and a dark theme (the menu button), and shows the
calendar, weather, travel, chores and routines, and a Lists tab with to-dos, groceries and
the meal plan (click to check things off). Pick a person to see their own view.

## Touch page for a tablet (like a Skylight)

Open `http://<server address>:3000/touch` on an old iPad or any tablet on your home Wi-Fi to
turn it into a wall or counter display (the setup page lists it under Get the apps, for
devices that can't install the app). It's the TV page made for fingers: tap a card to
open it, **Menu** for every screen and whose view to show, and **Menu > Add an event**
to add something to the family calendar (the tablet's own Calendar app saves it). Kids
check off routine steps and chores by tapping them.

- On an iPad: Safari, then Share > **Add to Home Screen**, and open it from there for full
  screen. iPadOS 16.4 and later keep the screen awake on their own; on older iPads set
  Settings > Display & Brightness > **Auto-Lock** to Never. Guided Access (Settings >
  Accessibility) keeps it from leaving the page.
- Works back to iPads on iOS 12 (2013 and later).
- The Family Dashboard app on Android and iPhone/iPad can do this too: **Use as wall display**
  (app 2.12) shows this page full screen and keeps the screen on.

## The TV page (any smart TV)

Open `http://<server address>:3000/tv` in a TV's web browser, or in a small TV app that
opens it, for a screen made for a remote: a Home screen of cards, and OK on a card opens
its section (calendar, weather, travel, chores, lists, Home Assistant). The arrows move,
Back goes back. It is drawn at 1920 x 1080 and scaled to fit, so nothing scrolls off the
screen, and it runs on LG webOS and Samsung Tizen TVs from about 2019 on, as well as
Android TV and Fire TV. Add `?demo=1` to see a made-up family.

**Each TV gets its own layout.** A TV that opens the page shows up on the setup page under
**TVs**. Name it ("Kitchen", "Bedroom") and pick a layout: **Whole house**, **Parents**
(to-dos, groceries, meals, no chores), **Kids** (chores, the bus, no to-dos) or your own,
with the cards and sections you choose. A layout can also show one parent's private to-dos,
for the TV in your bedroom. The Roku app uses the same layouts from version 4.5. The list
of TVs is kept in `tvs.json`.

## Flights (optional)

Any calendar event with a flight number ("DL 1234", "Delta 1234", or Google's own "Flight to
Orlando (DL 1234)") shows on the TVs: on time or delayed, terminals and gates, when it lands,
and where the plane is on the Travel map.

- **Family flights** get a time to leave for the airport (the drive plus a buffer, 2 hours unless
  you change it) and alerts for delays, gate changes, takeoff and landing.
- **Pickups** ("Pick up Grandma B6 815") get a time to leave so you're at the curb when they land.
- **Client flights** (on the work calendar, or with "client" in the event) show their status and
  landing, without a time to leave or a chime.

On the setup page, open **Flights**, add a [FlightAware AeroAPI](https://www.flightaware.com/aeroapi/portal)
key (the Personal tier's first $5 a month is free, about 30 flights) and, optionally, an
[OpenSky](https://opensky-network.org) API client for the plane's live position. The server checks
a flight every 30 minutes until 3 hours before departure, then every 8 minutes until it lands,
and stops at the monthly limit you set. FlightAware's Personal tier is for personal use, so each
family uses its own key.

## Music on the TVs (optional)

Play music from a phone to every TV showing Family Dashboard, while the dashboard stays on
screen. The server shows up as a speaker called **Family Dashboard** in the Spotify app and in
AirPlay, and each TV plays along (the TV page now; the Roku app from version 4.5).

1. Install the free programs for the services you want, on the server's computer. On a Mac with
   [Homebrew](https://brew.sh):
   - Spotify: `brew install go-librespot` ([go-librespot](https://github.com/devgianlu/go-librespot), needs Spotify Premium)
   - AirPlay: `brew install shairport-sync` ([shairport-sync](https://github.com/mikebrady/shairport-sync), iPhone, iPad and Mac)

   On Linux, use your package manager, or put either program in an `addons` folder next to `config.txt`.
2. On the setup page, open **Music**, pick the services and press **Turn music on**.
3. On a phone on the same Wi-Fi, pick **Family Dashboard** as the speaker and press play.

Each TV's layout (under **TVs**) decides whether it plays music, so the bedroom TV can stay
quiet. TVs run a couple of seconds behind the phone, and two TVs in the same room may echo a
little. Spotify's play, pause and skip work from a TV remote's media keys; AirPlay is
controlled from the phone.

go-librespot and shairport-sync are made by other people; Spotify and Apple don't make or
support them, and they aren't part of Family Dashboard. Use them with your own accounts and
under your music service's terms. Music needs a Mac or Linux computer for the server.

## AI features (optional)

Add your own key from Google AI Studio (Gemini, with a free tier), Anthropic (Claude) or
OpenAI on the setup page, under **AI**. The phone app then offers **Meal ideas** on the
grocery list and meal plan (using your pantry staples and what you just bought) and a
**Brain dump** on its Today screen. Requests go from your server straight to the company
you chose; nothing is saved until you confirm it.

## Home Assistant (optional)

If your home runs Home Assistant, open the setup page's **Home Assistant** section, paste its
address (like `http://homeassistant.local:8123`) and a long-lived access token (in Home
Assistant: your profile, **Security** tab, **Create token**). Then pick what the TV shows and
which devices alert the family: the doorbell, a garage left open, a leak. It only reads; it
never controls anything. The token stays in `config.txt`; your picks are in `home-assistant.json`.

## Android TV

The Family Dashboard Android app also runs on Android TV. On the TV it finds this server
on your Wi-Fi by itself, like the Roku app, and shows the web dashboard full screen.

## Updates

The server checks GitHub once a day. When a new version is out, the setup page shows
**Update to x.y.z** with what changed. One click downloads it, checks it against the
release's checksums, and restarts into it. Your settings, keys and paired devices
aren't touched. If the new version doesn't start, the server goes back to the version
you had and says so on the setup page.

## Run it yourself (any computer)

1. Install Node 22 or newer.
2. `git clone` this repository (or download the source zip), then `npm install`.
3. Copy `config.example.txt` to `config.txt`. You can leave the rest empty: the
   setup page and the app fill in most settings.
4. `npm start`, then open `http://<this computer>:3000/setup`.

A copy run this way tells you on the setup page when a new version is out; update it
with `git pull && npm install` and start it again.

### Moving from a hand-run copy to the installer

Stop the old copy (close its Terminal window), run the installer, then copy these
files from the old folder into the new **Settings** folder (the setup page has a
**Show settings folder** button) and restart the server from the setup page or by
logging out and back in:

`config.txt`, `household.json`, your `...firebase-adminsdk...json` key,
`firebase-app.json`, `.cloud-sync.json`, `calendar-filters.json`

## How events find their person

For each event the server checks, in this order:

1. A calendar feed that belongs to one person. Give that person `"sourceType": "work"`
   and every event from `WORK_ICAL_URL` is theirs.
2. A person's `locationRules` (words in the title and the place together).
3. `matchKeywords` for a parent.
4. `calendars.sharedEventKeywords` (for example "no school"): all the kids.
5. `matchKeywords` for one or more kids.
6. Anything else is a whole-family event.

Keywords match whole words, so "hold" hides "Hold for dentist" but not "Household budget".

## Chores app and Firebase

Chores, rewards, to-dos and the dashboard settings live in a free Firebase
project that belongs to you, so the Chore Bounty Board app works away from home.
The setup page walks through it:

1. Create a Firebase project, then a Firestore database, then choose
   **Authentication > Get started**.
2. Save the project's service-account key (Project settings > Service accounts >
   Generate new private key) next to `server.js`, and restart.
3. The setup page finds or registers the app's connection details, shows a
   pairing code and QR code, and publishes the security rules when you press
   the button (do that once your phones are on app 2.1).

Each phone or tablet pairs once on the home Wi-Fi, then works anywhere. Remove
a lost phone from the setup page or from the app.

What the app can change from anywhere: everything in `household.json`, and the
calendar links, weather key and bus token in `config.txt` (the app can replace
those but never read them back). Changes are applied by a quick restart.

Chores with a due date, chores that repeat at a set time ("Mon-Fri 7:15 AM"),
and parent to-dos with a due date appear on the TV's calendar. Private to-dos
never leave the phone of the parent who wrote them.

### Calendars for each person (5.17)

Besides the shared family calendar, each person can have their own calendar
link and, for grown-ups, a work calendar link. Paste them under **Calendars**
on the setup page or in the app. Everything on a person's own or work calendar
is theirs; on the family calendar, an event is theirs when their name (or a
keyword from household.json) is in the title. Kids can use either, or both.

### Routines and each person's view (5.16)

A kid's daily chores are their routine: steps set before noon make the Morning
routine, steps from 4 PM on the Evening one. Pick a kid on the Roku (4.6) and
Today shows the routine that's due as a checklist, with a streak for days in a
row; OK on the Chores screen checks a step off. Steps worth nothing don't wait
for a parent's OK. Add steps under **Chores and routines** on the setup page or
in the app; mark one optional when the routine counts as done without it.

Picking a person shows their view: kids see their routine and chores, grown-ups
see to-dos and groceries. Pick a different layout for anyone on the setup page.
A family without kids can turn chores off there too.

## On the TV (app 4.3)

- **Big map.** On Today, move to the travel tile and press OK (or press OK on
  the Travel screen). The map fills the screen with the bus, home and the next
  stop. UP / DOWN zoom, OK fits everyone again, LEFT / RIGHT switch person.
  It refreshes every 15 seconds while open.
- **Check off chores.** On the Chores screen press OK, pick the chore, press OK.
  If nobody is selected and the chore isn't assigned, the TV asks who did it.
  It works like the app: a parent approves it in the app, unless the household
  is set to skip approval. This only works from your home network.
- **Finding the server.** The server answers TVs looking for it on the home
  network (SSDP on UDP port 1900). If the log says discovery is off, the TV
  still works with a typed-in address.

## Alerts (sounds on the TV)

The `notifications` block in `household.json` decides what the TV chimes for:

```json
"notifications": {
  "eventLeadMinutes": 5,
  "leaveAlerts": true,
  "busNearFeet": 2000,
  "quietStart": "21:30",
  "quietEnd": "06:30"
}
```

- `eventLeadMinutes`: chime this many minutes before each timed event (0 turns it off).
- `leaveAlerts`: chime at the "leave by" time for events that have an address.
- `busNearFeet`: chime once per run when the bus gets this close to home (0 turns it off).
- Between `quietStart` and `quietEnd` the banner still shows but no sound plays.

Each TV can also turn sounds off under `*` > Alert sounds.

## Live school bus (AlphaPortal)

1. Sign in at your district's AlphaPortal site (for example https://yourdistrict.alphaportal.app).
2. Open the browser's developer console and run
   `JSON.parse(localStorage.user).User.RefreshToken`
3. Paste the result into `config.txt` as `ALPHAPORTAL_REFRESH_TOKEN=...` and restart.

The token lasts 8 days, and the tracker renews it on its own as long as the
server keeps running. If the server was off for more than 8 days, capture a new one.

The server finds your children's AlphaPortal ids itself. When it starts it prints
`[AlphaPortal] Tracking ...` or the reason it can't. For a live check, open
http://localhost:3000/api/bus/status on the server computer.

The bus shows whenever AlphaPortal reports a position, at any hour, for anyone
in `household.json` with `"hasBus": true` who is set to ride the bus that day.

## Keep private

`config.txt`, `household.json`, `firebase-app.json`, `home-assistant.json`, `tvs.json`, `music.json`, `flights.json` and the Firebase key file hold
your secrets and your address. They are listed in `.gitignore`. Leave them out of anything you share.

The server has no password. Run it only on your home network and do not
forward its port to the internet.

## Making a release (maintainers)

1. Update `version` in `package.json` and add a `## x.y.z` section to `CHANGELOG.md`.
2. Commit, then `git tag vx.y.z && git push --tags`.
3. The **Release** workflow tests the server, builds the update bundle, the Mac
   installer and the Windows package, test-installs the Windows and Linux versions,
   and publishes them with a `SHA256SUMS` file. Installed servers see it within a day.
4. Upload the release's `.msix` to the app's submission in Microsoft Partner Center.

To try the installers without releasing, run the **Release** workflow from the Actions
tab with **test only** ticked.

The Windows package's identity comes from three repository variables (Settings >
Secrets and variables > Actions > Variables), copied from the app's **Product identity**
page in Partner Center: `MSIX_IDENTITY_NAME` (Package/Identity/Name),
`MSIX_PUBLISHER` (Package/Identity/Publisher, `CN=...`) and `MSIX_PUBLISHER_NAME`
(Package/Properties/PublisherDisplayName). Without them the package only works for
testing.

To sign and notarize the installer later, add `PKG_SIGN_IDENTITY` and
`NOTARY_PROFILE` secrets to the repository and set up the signing certificate on the
build machine (see `installer/macos/build-pkg.sh`).

## Help and privacy

- [Getting help](SUPPORT.md)
- [Privacy Policy](PRIVACY.md)
- [Terms of Use](TERMS.md)

## License

Copyright (C) 2026 Kevin Loux

This program is free software: you can redistribute it and/or modify it under the
terms of the GNU Affero General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later version.
It comes with no warranty. See [LICENSE](LICENSE).

If you run a modified version for other people to use over a network, the AGPL
asks you to offer them its source code too.

Airport names and locations in `data/airports.json` come from
[OurAirports](https://ourairports.com/data/), which is in the public domain.

### Well Every Day (experimental companion)
The server can authorize the phone or treadmill edition against the same household
Firebase project. In Setup → Well Every Day, publish the reviewed updated security
rules, choose the app, select the family members allowed on that device, then generate
a one-time connection code. Enter it and the local server address in the companion.
No service account key is sent. The code is private; use the setup page directly on
a trusted home network (prefer the server computer). The device exchanges a proof
and encrypted pairing response, then uses Firebase Auth and Firestore over HTTPS.
Remove the device from Paired devices to revoke access. The device can see the
approved members' wellness history, not private dashboard documents. Individual
selection on a shared device is not individual authentication.

Existing Firebase sign-ins continue to refresh normally. If an older app loses its
refresh credentials, it must pair again: the device ID alone is no longer accepted
as sign-in proof. Do not deploy the rules without testing existing apps first.
The companion synchronizes completed sessions and bookings. Only classes explicitly marked for Family Dashboard display join the existing calendar; cancelled, completed, missed, and private classes do not appear.
