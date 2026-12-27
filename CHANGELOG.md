# Changelog

## 5.24.1
- Fixed: saving anything on the setup page (like the morning wake-up or the radio) showed "Open the family server directly to use setup or pairing." since 5.24.0.
- The Samsung and LG TV apps can still find the server, but a web page with no real address (a sandboxed frame, a file) can no longer read the family's data.

## 5.24.0
Security update. Nothing changes in how families use it.
- Fixed: every known security hole in the server's add-ons (axios, cross-spawn, uuid, websocket-driver and others). The calendar reader was updated and no longer uses axios.
- Other websites can no longer read the family's dashboard or send changes to the server, even from a computer on the home Wi-Fi. The server's own pages, the phone apps, the Roku and the Samsung and LG TV apps work as before.
- The setup and pairing pages refuse to open inside other sites, refuse requests sent from other sites, and aren't saved by the browser.
- A pairing code works once, even if two phones try it at the same moment. Staying signed in on the phone is limited to 10 tries every 10 minutes and needs a device the family paired.
- If the server is reached through a tunnel or proxy on the same computer, those visitors no longer count as being at home.
- Standard browser security headers on every page. The TV page still opens inside the Samsung and LG apps, and nothing forces HTTPS (the server lives on the home network at a local address).
- AI requests stop after 60 seconds, and the text sent to the AI is capped in length.
- Colors typed for people are checked before they're shown on the web page and /tv.
- The build and release steps on GitHub only get permission to publish where they need it, and use exact, checked versions of GitHub's actions.

## 5.23.0
- New: internet radio on the TVs (setup page, Music > Radio), KEXP to start with. The server plays the station by itself, so no phone is needed; song titles show in the Now Playing card. It stops when no TV has listened for 10 minutes, or after 3 hours, and a phone playing over AirPlay takes over while it plays. Any station's MP3 stream address works.
- New: the morning wake-up can play the radio on the TVs it turns on, and set each TV's volume (0 to 100) so it starts at a comfortable level, even if someone left it loud or muted. Volume works on Roku TVs.

## 5.22.0
- New: turn the Rokus on automatically (setup page, Screens > TVs > Turn TVs on automatically). **Every morning** at a set time on the days you pick, the chosen Rokus turn on and open Family Dashboard. **At time to leave**, the chosen Rokus turn on and show the "Time to leave" alert. Each has its own on/off switch, its own list of TVs and a "Try it now" button. Roku TVs turn on by themselves; a Roku stick or box wakes its TV over HDMI-CEC where the TV allows it.
- The LG TV app (in `lg-tv/`) joins the Samsung one; both use the same screens.

## 5.21.0
- New: Windows. Family Dashboard Server comes as a Microsoft Store package: it starts with Windows, opens the setup page from the Start menu, lets phones and TVs through the firewall, and the Store keeps it updated.
- New: Linux, including Raspberry Pi. One command installs it, starts it with the computer, and it updates from the setup page like the Mac version.
- New: the Samsung TV app (in `samsung-tv/`). It finds the server on the Wi-Fi by itself and shows the TV page; with no server it offers a demo. Back on the TV page's home screen now lets the app ask whether to leave.
- The TV page and its demo now run on older smart TV browsers (2018 TVs and newer), and the demo shows the moon.

## 5.20.0
- New: the moon on the Weather page (web page and /tv). It shows tonight's phase, how much is lit, and the dates of the next full and new moon. The Roku app shows it from version 4.6.4.
- Fixed: on /tv, Right from Menu now goes to the person picker (Everyone) and then the music card, instead of jumping down to the screens.
- Fixed: on /tv, pressing OK after the music had stopped could show an error.

## 5.19.6
- Fixed: the phone app (versions before 2.12) crashed at launch when two events on the same day had the same start time and title, such as two kids' "Brush teeth" at 7:00 AM (since 5.18.3). The schedule the server shares with the app now adds whose it is ("Brush teeth · Maya") when two would match.

## 5.19.5
- Fixed: the web page's radar showed the dot without the map, and full screen wouldn't open (since 5.19.3). The map is back, the dot is where the town is, and full-screen radar fills the window.
- Addresses: when OpenStreetMap's address search doesn't answer (it can be blocked on a home network), the server asks Photon and then the US Census address search. Photon prefers places near home, which helps names like "Jump Zone". An address that couldn't be looked up because no service answered is tried again in 10 minutes, not 6 hours.
- Setup page: Stops and leave-by times says which address services this computer can reach.

## 5.19.4
- Fixed: when the map couldn't find an event's address, the leave-by time was worked out for the drive to that person's work or school instead, so each person got a different, too-short time. Now the trip shows without a leave-by time until the address is found.
- Leave-by times start from the stop before when it ends within 2 hours (soccer, then a party), not always from home.
- An address with a place name in front ("Jump Zone, 20 Main St, Town") is found by its street when the whole thing isn't.
- Setup page: Stops and leave-by times now covers tomorrow too, with the place the map found for each address and each person's drive and leave-by time.

## 5.19.3
- Today's stops: a location like "Microsoft Teams Meeting; 123 Main St" counts as in person (the address part), and an address with a suite, room or floor number is found on the map without it.
- Setup page: a Today's stops section lists every event today with a location and says why any were left off the map (online meeting, nobody's event, an address the map couldn't find).
- Setup page: a Dashboard button in the top bar goes back to the web page.
- Chores and routines (setup page): keep routine steps off the calendar. Each kid's routine checklist still has them.
- Radar: the dot is where your town really is, not the middle of the map. Web page: click the radar for full screen.
- Web page: the big map switches between people (buttons along the bottom, or the left and right arrow keys), like the TV.

## 5.19.2
- Fixed: in-person meetings on a work calendar never showed in Today's stops. They do now (unless Flights is set to treat work events as client bookings).
- Web page: when the day's stops are all done, the Travel card says so ("1 stop today, done") instead of "Nothing away from home today".

## 5.19.1
- Fixed: when one meeting in a repeating series was changed (a new place, a new time, or canceled), the TV kept showing the series' original, like the old Zoom link. The changed meeting now shows instead, at its new time and place, and a canceled one disappears.
- Fixed: a change to an evening meeting could hide the same meeting the day before.

## 5.19.0
- Web page ("/"): a Lists tab with to-dos and the grocery list (click to check off) and this week's meal plan. Today shows to-dos, groceries and tonight's dinner, and a kid's routine when they're picked; each person sees their own cards, like on the TV.
- Web page: the Chores tab starts with each kid's morning and evening routine; click a step to check it off.
- Web page: a "Now playing" card when music is on, with Listen here; and + Add event on Today, which opens the event in the computer's calendar app.
- Setup page: a bar at the top to jump between groups (Start, Family, Screens, Extras, Server), a quick link to each section, and a search box to find a setting. A dot marks a group that needs you.
- Setup page: the web pages (/, /touch and /tv) are plain links you can click or copy, under Get the apps and in Web pages.

## 5.18.3
- Fixed: two chores with the same name at the same time (two kids' "Brush teeth" at 7:00 AM) showed as one on the calendar. Chores and to-dos are never merged now.
- The app's Today list gets all of today's events, not only the 12 a TV has room for.

## 5.18.2
- The web page at "/" is back: the full-window layout for a computer or phone browser, with the light and dark themes. Small updates: with one person picked, the bus shows only when it's theirs (otherwise their next stop), and Travel lists today's stops.
- The touch page moved to /touch, and the setup page lists it under Get the apps for tablets that can't install the app. Add it to the Home Screen from there.
- App 2.12's "Use as wall display" opens /touch.

## 5.18.1
- Touch page: a Settings button again, next to Menu: alert sounds, back to Today after a few minutes, full screen, and the server setup page. Settings is in the Menu on the TV page too.
- The bus is live again on the touch page and the TV page: while it's on the road the page checks every 5 seconds and the maps move with it, without a reload.
- Touch page: the tap that starts the music on an iPad also does what you tapped.

## 5.18.0

- **Today's stops.** Pick a person on a TV and their Today shows every place they need to be today: a map with numbered stops (and H for home), the next stop's leave-by time in large type, and the drive to it. The Travel screen lists every stop with its leave-by time. Stops come from today's events that have a street address; online meetings and work-calendar events stay off. Each drive starts from home, or from the stop before when they go straight on. Needs Roku 4.6.2 or the TV page.
- **Only their own bus and flights.** With a person picked, the school bus shows only for kids who ride it, and a flight only for the people on it or meeting it. Everyone still sees everything.
- **The TV page caught up with the Roku.** Routines with streaks (check steps off on the Chores screen), each person's view (Menu or the person button; each TV keeps its own), the now-playing card where the weather is (OK mutes just that TV), Today's stops, and a Menu button.
- **The main web page is now a touch page** for an old iPad or a tablet on the wall: the same screens as the TV page, made for fingers. Tap a card to open it; Menu for every screen. **Menu > Add an event** hands the tablet's own Calendar app the event to save, with the person's name in the title. On iPadOS 16.4 and later it keeps the screen awake by itself. Works back to iPads on iOS 12. The old web dashboard is gone.
- Address lookups and drive times are saved and reused (OpenStreetMap's free services ask apps to go easy), and an address that can't be found isn't asked about again for six hours.

## 5.17.0

- **Everyone can be picked on a TV.** A parent whose own work calendar is set up (like Sam in the example) was left off the list of people, so they couldn't be picked on the TV at all. Now everyone in household.json can be.
- **Only kids get the kids' view.** Who's a kid comes from `"role": "kid"` in household.json only. Before, a kid's chores-app profile could be matched to a parent by a keyword, and that parent got the kids' view with chores.
- **Each person's own calendars.** Under **Calendars** on the setup page (and in app 2.11), each person can have their own calendar link and, for grown-ups, a work calendar link, next to the shared family calendar. Everything on a person's own or work calendar is theirs. A kid can use their own calendar, the family calendar (events with their name in the title), or both. Settings: `PERSON_ICAL_URL_<ID>` and `WORK_ICAL_URL_<ID>` in config.txt; an existing `WORK_ICAL_URL` keeps working.
- **No separate meals card.** Meals already show in the schedule, so the built-in layouts (Whole house, Parents, Kids) drop the meals card. It can still be added to a layout.
- **Grown-ups see their trip too.** The Parents layout now has the travel card and screen, so a picked grown-up's Today shows their map like a kid's (Roku 4.6.1).
- **Get the apps, one at a time.** The setup page shows a button per app; clicking one shows only that app's QR code (so it's hard to scan the wrong one), then **Next: pair this device** shows the pairing code in the same box.

## 5.16.0

- **Kids' routines.** A routine is just a kid's daily chores, grouped by time: before noon is Morning, 4 PM on is Evening. Picking a kid on a Roku (4.6) shows that part of the day as a checklist, with a streak for days in a row. Two new optional fields on a chore help: `optional` (nice to do, the routine counts as done without it) and `streak`. Steps can be added and removed under **Chores and routines** on the setup page, and in the app.
- **Steps worth nothing need no OK.** A chore worth 0 points or minutes is done as soon as it's checked off, from the TV or the app, and nothing goes in the rewards history. A kid can undo a mistaken tap on the TV the same day.
- **Chores can be turned off.** A family without kids switches chores off on the setup page (or in app 2.11); the TVs and the app hide them. Nothing is deleted.
- **Each person gets their own view.** Picking a person on a TV now shows their view: kids see their routine and chores, grown-ups see to-dos and groceries. A parent can pick a different layout for anyone under **Chores and routines > What each person sees**. Everyone stays the same. The Roku 4.6 keeps its choice per TV, so picking Maya in the kitchen doesn't change the living room.
- **The setup page is shorter.** Sections fold away and remember what you opened; pairing comes first, with the app store links and QR codes for Roku, iPhone and iPad, Android, and Fire tablets and Fire TV right below. The same links are in the README.
- **Smoother music.** A TV that starts listening gets a few seconds' head start (Roku 4.6 asks for 3), so its player starts with a cushion instead of stopping to buffer. AirPlay's song details now change all at once, and a short gap between songs no longer blanks what's playing on the TVs.
- TVs find their own family's server: the network answer carries a tag made from the family id (as `/api/hello` does) instead of the id itself.
- The dashboard sends `people`, `routines`, `choresEnabled` and `family`; `layout` says whose view it is.

## 5.15.0

- **iPhones and iPads can pair.** Firebase's iOS library only accepts an iOS app's id, and the server handed every device the Android app's, so the iOS app quit right after pairing. The server now registers an iOS app in your Firebase project (same id, `io.loux.familydashboard`) the same way it does the Android one, and gives iPhones and iPads its details. If it can't do that itself, the setup page asks for the iOS app's `GoogleService-Info.plist`.

## 5.14.3

- **Fixed: music stopping on every TV while the phone kept playing.** When AirPlay sent audio ahead in a burst, the server paused reading it until its buffer drained, then took the pause for the music having stopped, so it never drained and never resumed. Only restarting the speaker (Save in Music on the setup page) brought it back. A source waiting on a full buffer now still counts as playing.

## 5.14.2

- **Music reaches more TVs.** The music stream is now sent the way internet radio is (plain bytes, without HTTP "chunked" framing), which some TV players need, the Roku's among them.
- **See which TVs are listening.** The Music section of the setup page lists the TVs that connected lately (Roku, LG, Samsung, browser), their address and for how long, and the log notes each one.
- **Spotify that won't play.** When Spotify refuses the songs ("failed retrieving audio key"), the setup page says so plainly and suggests AirPlay from the Spotify app. That refusal is on Spotify's side for the account, not the setup.
- The TV page says "Press OK to hear it on this TV" when the TV's browser won't start the music by itself.

## 5.14.1

- **Fixed: Spotify with go-librespot 0.10.7 and newer.** It stopped at start with "invalid config override format: onfig_dir", because newer go-librespot reads `-config_dir` as `-c onfig_dir`. The server now passes `--config_dir`, which every version understands.

## 5.14.0

- **The apps follow the server when its address changes.** When the router gives this computer a new address (after a restart, say), the server tells the phone and tablet app right away through Firebase, and app 2.10 switches to it by itself, with no pairing again. If an app can't get through at all, it looks for the server on the Wi-Fi and asks `GET /api/hello`, which answers with a hash of the family id, so an app only ever takes its own family's server. The Roku and the Android TV app already searched again on their own.
- The setup page shows this computer's address and explains how to reserve it in the router (DHCP reservation), which keeps a TV page bookmarked in a TV's web browser working too.

## 5.13.1

- **The Mac installer is signed and notarized by Apple.** It opens with a normal double-click, without the "can't be verified" warning or a trip to Privacy & Security.

## 5.13.0

- **Flights (optional).** Calendar events with a flight number are tracked on the TVs with the family's own FlightAware AeroAPI key: status, delays, terminals, gates, landing time, and the plane on the Travel map (live with an OpenSky API client, otherwise placed along its route). Family flights get a time to leave for the airport (drive plus a buffer) and alerts for delays, gate changes, takeoff and landing; pickups get a time to leave so you're there when they land; client flights (the work calendar, or "client" in the event) show their status without a time to leave or a chime. Checks stay within a monthly budget you set. Set it up under **Flights** on the setup page. The dashboard has a new `flights` list, and `/api/map/full?who=flight:<id>` draws a flight's map with its route.
- **Check off to-dos and groceries from a TV.** On the TV page, OK checks an item off and OK again undoes it. `POST /api/lists/todos|groceries/<id>/done` (and `/undo`) is ready for the Roku app 4.5. Private to-dos can only be checked off on a TV whose layout shows them.
- **Today and Smart home.** The TV page's landing screen is "Today" (like the Roku app) and the Home Assistant section is now "Smart home".
- The TV page's tabs fit six sections next to the clock.
- Airport locations come from OurAirports (public domain).

## 5.12.0

- **Music on the TVs (optional add-on).** The server can show up as a speaker in the Spotify app (with go-librespot, Spotify Premium) and in AirPlay (with shairport-sync), and every TV showing Family Dashboard plays along while the dashboard stays on screen. Turn it on under **Music** on the setup page. Each TV's layout has a new **Plays music** setting, so a bedroom TV can stay quiet. The song and artist show at the bottom of the TV, and a remote's play, pause and skip keys control Spotify. TVs get one MP3 stream at `/api/music/stream.mp3`; what's playing is at `/api/music/now`.
- **The TV page now looks like the Roku app**: the same header with the clock and weather, the Home tiles in the Roku's places (Next up and Today on the left), section tabs with option chips underneath, the remote's keys along the bottom and a white focus ring that stays hidden until the remote is used. Extra cards (to-dos, groceries, meals, Home) fit in beside them. It still runs on older LG and Samsung TVs.
- The dashboard's `layout` now says whether a TV plays music, and the dashboard has a `music` block, for the Roku app 4.5.

## 5.11.0

- **The TV page** at `/tv`: Family Dashboard for a remote, on LG webOS, Samsung Tizen, Android TV, Fire TV or any TV browser. A Home screen of cards; OK opens Calendar (agenda, week, month), Weather (with full-screen radar), Travel (with a full-screen map), Chores (mark one done, and pick who did a bounty), Lists and Home. Back goes back, and after three minutes without the remote it returns to Home. It's drawn at 1920 x 1080 and scaled to fit, so it never scrolls or stretches.
- **Each TV gets its own layout**: TVs show up on the setup page under **TVs**. Name each one and pick Whole house, Parents, Kids or your own layout (which cards are on Home, which sections open). A layout can show one parent's private to-dos, for a bedroom TV. Layouts are shared with the app through Firebase, ready for app 2.9 and Roku 4.5.
- **To-dos, groceries and the meal plan for TVs**: the dashboard now includes the adults' to-dos (today's and anytime), the grocery list, and the week's meals. Private to-dos only reach a TV whose layout allows them.
- Maps no longer stretch on screens that aren't 16:9: full-screen maps are built for the screen's real size.

## 5.10.0

- **Food allergies** (app 2.7): enter them for anyone, kids and adults. Meal ideas treat them as strict: the AI is told never to use them, and the server double-checks every idea and flags any that look like they contain one ("May contain peanuts (Leo). Check before you cook."), listing safe ideas first. The check is a second look, not a guarantee.
- Web dashboard on a TV: when the Android TV app adds its own remote navigation, the arrow keys are left to it.

## 5.9.0

- **Home Assistant** (optional, read-only): connect it on the setup page with its address and a long-lived token, then pick up to 12 things for a new **Home** card on the dashboard (locks, the garage, doors, the thermostat, leak sensors and so on).
- **Alerts from the house** on the TV: when the doorbell rings, a door opens, a lock is left unlocked, or a leak or smoke sensor goes off. Choose right away or "if it stays that way" for 10, 30 or 60 minutes. Smoke, gas, carbon monoxide and water alerts chime even in quiet hours. They work on the Roku app and the web dashboard as they are today.
- Family Dashboard never turns anything on or off in Home Assistant.
- Web dashboard on a TV keeps its two columns on Today instead of stacking like a phone.

## 5.8.1

- Web dashboard demo: open the dashboard with `?demo=1` (for example http://192.168.1.20:3000/?demo=1) to see a made-up family. The Android TV and Fire TV app uses the same demo when it can't find a server.

## 5.8.0

- Meal ideas follow the app's choices (app 2.6.1): how long you have to cook, and how adventurous to be. "Adventurous" suggests new dishes and offers each kid's foods as a side instead of a limit. Your own note is never cut short by them.
- Tidier Firebase: planned meals are cleared 3 days after their day, and checked-off grocery items 3 days after they were checked off.

## 5.7.0

- **Meal plan** (app 2.6): plan breakfast, lunch or dinner for a day and it shows on the TV and web calendar, like "Dinner: Tacos".
- **Pantry staples** (app 2.6): the things you always have. Meal ideas now count on your staples and what you just bought, and skip dinners already on the plan.
- Web dashboard: on a TV (the Android TV app), the remote's left and right move between screens and up and down scroll.

## 5.6.0

- AI with your own key (optional): Gemini, Claude or OpenAI. Add it on the setup page or in the app's TV settings. An existing `GEMINI_API_KEY` line in config.txt is used automatically.
- **Meal ideas** (app 2.4): four dinner ideas from what your kids will eat and what's on the grocery list, with the missing ingredients one tap from the list.
- **Brain dump** (app 2.4): type everything on your mind; it comes back sorted into to-dos, groceries and events for you to check before anything is saved.
- Requests go through your family's Firebase, so they work from anywhere. At most 30 an hour, and old ones are cleaned up after a day.
- The setup page can test the key, and the app's server status shows whether AI is working.

## 5.5.0

- The family schedule for the next 7 days is shared with the app (Family Dashboard 2.3), so parents see today and tomorrow on their phone anywhere, not just at home. Updated only when something changes.
- Web dashboard: chores and bounties are shown separately. Bounties are open to any kid, first one done earns it; chores belong to one kid.

## 5.4.0

- New web dashboard: open the server's address (for example http://192.168.1.20:3000) in any browser on your home network. Today, calendar (agenda, week, month), weather with radar, travel with the full-screen bus map, and chores you can check off by tapping.
- Works on wall tablets, laptops and phones, in dark or light, and can be added to a tablet's home screen to open full screen.
- Browsing a person or a city on the web doesn't change what the TV shows.
- Optional alert chimes and a return to Today after a few quiet minutes, for a screen on the wall.

## 5.3.0

- Works with the renamed Android app, Family Dashboard 2.2 (app id `io.loux.familydashboard`). Phones on the old Chore Bounty Board app keep working.
- One color per person: a chore profile linked to a person on the TV uses that person's color everywhere, and the app can make the link explicitly.
- The app shows how the server is doing: running, calendar loaded, bus tracker connected, update available. The server reports every 5 minutes.

## 5.2.1

- The Mac installer now lets phones and the TV through the macOS firewall. Before, a background server never got the "allow incoming connections?" question, so pairing couldn't reach it.
- The setup page warns when the firewall is blocking the server and shows how to fix it.
- The setup page says plainly that the server is running in the background, with nothing to keep open.
- Moving from a copy you ran with npm start: choose its config.txt, household.json and other settings files on the setup page and the server brings them in.

## 5.2.0

- New Mac installer: brings its own Node, runs in the background at login, and opens the setup page when it's done.
- One-click updates from the setup page. Downloads are checked against the release's checksums, and a version that won't start is rolled back automatically.
- Connect Firebase by choosing the key file on the setup page. No need to find the server's folder.
- The setup page can show the server log, open the settings folder, and restart the server.
- A clear message when port 3000 is already taken by another copy of the server.

## 5.1.0

- Full-screen map for the TV (bus, home and the next stop), for Roku app 4.3.
- Check off chores from the TV.
- TVs find the server on the home network by themselves.
- Quieter calendar log.

## 5.0.0

- Your own Firebase: pairing phones with a code or QR, app settings synced both ways, keys sent from the app.
- Chores with due dates and routines on the TV calendar; private parent to-dos.
