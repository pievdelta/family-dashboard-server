# Privacy Policy

*Effective December 6, 2026*

This policy covers the **Family Dashboard** app for Roku, the **Family Dashboard Server**,
and the **Family Dashboard** apps for Android, Android TV, Fire TV, iPhone and iPad (where available), together with the server’s browser dashboard (together, "Family Dashboard"). The developer is Clear Sight Soultions LLC (referred to as "we" or "us").

## The short version

Family Dashboard is built so that **we never receive your family's information.** There are
no accounts with us, no ads, no analytics and no tracking. Your calendar, chores and settings
stay on a computer in your home and in a Firebase project that **you** create and own.

## What each part stores, and where

**Roku app.** Remembers its settings on the Roku device: your home server's address, whether
demo data is on, and your sound and screen preferences. It talks only to the Family Dashboard
Server on your home network and loads the map and weather images that server provides. It
does not send anything to us or to anyone else.

**Family Dashboard Server.** Runs on a computer you own. It keeps your settings (family
members' names and colors, places, calendar links and keys you enter) in files on that
computer, along with the TVs that have opened the dashboard (a random ID, model name, the
name you give each TV, and when it was last on). To build the dashboard, it contacts these services directly from your home:

| Service | Why | What it receives |
|---|---|---|
| Your calendar provider (for example Google Calendar or Outlook) | Read the calendar links you add | The private link you provided |
| Open-Meteo, OpenWeather (if you add a key), Iowa Environmental Mesonet | Weather and radar | The locations you set up |
| OpenStreetMap (map tiles and Nominatim), CARTO, OSRM | Maps, finding addresses, drive times | Map areas, event addresses, start and end points |
| AlphaPortal (only if you turn on bus tracking) | Your school bus location | Your AlphaPortal sign-in token |
| Firebase, run by Google (only if you connect it) | Chores, to-dos and settings for the phone app | Your family's chore data, in your own project |
| Your Home Assistant (only if you connect it) | Show the devices you pick and alert you about them | Your Home Assistant token; it stays on your home network |
| GitHub | Check once a day for new versions | Your network address and the server's version number |
| The AI company you choose: Google (Gemini), Anthropic (Claude) or OpenAI (only if you add your own key) | Meal ideas and sorting a brain dump, only when you ask | What you type, family first names, the foods and interests you entered for your kids, food allergies you entered for anyone in the family, the grocery list, pantry staples and planned meals |

Each service handles that information under its own privacy policy. We do not operate any of
them and do not receive what they receive.

**Phone and tablet apps.** Stores chores, rewards, to-dos, the grocery list, pantry staples, the meal plan, family member names and any food allergies you enter in the
Firebase project you connected to your server. Private to-dos stay with the parent who wrote
them. The app pairs with your server once on your home network and then talks directly to
your Firebase project. Paired devices use anonymous Firebase authentication within your own project; this does not create an account with us. The apps have no developer-operated analytics or crash reporting. The local network permission is used to discover and connect to your home server. It also keeps the names and layouts you give your TVs there.

The camera is used only to scan the pairing QR code on your server's setup page; no picture
is saved or sent anywhere. The app works without the camera if you type the code instead.

Another app on the same phone (for example AllergyCompass) can ask for your family's food
allergies. Nothing is shared unless a parent approves that request on the phone, and then only
the names and allergies the parent picks go to that app, on the device, never to us.

On an Android TV or Fire TV, the app doesn't pair or sign in: like the Roku app, it finds the
server on your home network and shows its dashboard. It gives the server a random ID for the
TV and the TV's model name, so a parent can name the TV and choose what it shows.

## App stores

Roku, Google Play, the Apple App Store and Amazon Appstore may process information independently when you browse, download or update apps, under their own terms and privacy policies.

## AI features

AI features are off unless you add your own key from Google, Anthropic or OpenAI on the
server's setup page. When you tap **Meal ideas** or **Sort it out**, your server sends the
details listed above directly to the company you chose, using your key, and shows you the
answer. Nothing it suggests is saved until you confirm it. That company handles the request
under its own terms and privacy policy for your account.

## Children

Family Dashboard is meant to be set up and managed by parents. Children's names, chores and
rewards are stored only on your home computer and in your own Firebase project. We do not
collect, see or share any information about children, and Family Dashboard contains no ads. If a parent turns on AI features and
asks for meal ideas, kids' first names and the foods, interests and allergies the parent entered go to
the AI company the parent chose, as described above.

## Your control

Everything is yours to change or delete: edit or remove settings from the server's setup page
or the phone app, delete your Firebase project in the Firebase console, and uninstall the
apps and server at any time. Because we never receive your data, there is nothing for us to
delete.

## Flights (optional)

If a family turns on flights, the server looks for flight numbers in the family's calendar and
asks FlightAware about those flights, under the family's own FlightAware key: only the airline
and flight number are sent, never names, notes or other events. With an OpenSky account, the
server also asks OpenSky where planes are, which sends nothing about the family. What comes
back stays on the family's own computer and TVs. Client names in calendar events show on the
family's TVs like any other event.

## Music (optional)

If a family turns on music, the server runs go-librespot (Spotify) or shairport-sync (AirPlay),
programs the family installs itself. Phones on the home Wi-Fi play to them, and the server sends
the sound and the song's name, artist and cover to the family's own TVs. Nothing about what you
play goes to the developer. Spotify and Apple handle your listening under your own account and
their own privacy policies.

## Delete your data

This is how to delete what **Family Dashboard** (the phone, tablet and TV apps and the Family Dashboard Server) keeps. The developer holds none of your data, so there is no
request to send to us. You manage deletion yourself; deletion and retention by third-party services are subject to their own policies.

1. **One person or item:** in the phone or tablet app, open parent mode and delete the person, chore,
   to-do, grocery, meal or allergy. It's removed from your Firebase project and the TV.
2. **One phone or TV:** in the app's TV tab, remove the device from Paired devices or Your TVs,
   then uninstall the app from it. Uninstalling also removes everything the app kept on that device.
3. **Everything:** delete your Firebase project in the Firebase console
   (console.firebase.google.com > Project settings > Delete project). That removes all chores,
   rewards, to-dos, lists, meal plans, names, allergies and paired devices. Then uninstall the
   server and delete its folder, which holds your settings, calendar links and keys.

Nothing is kept afterward by us. Google deletes a Firebase project 30 days after you delete
it, under Google's own policy. AI companies you used keep requests under the terms of your own
account with them.

## Changes

If this policy changes, the new version will be posted here with a new effective date.

## Contact

Questions about privacy: open an issue at
https://github.com/pievdelta/family-dashboard-server/issues

GitHub issues are public. Do not include personal information, children's details, private calendar links, tokens or credentials in an issue.

### Optional Well Every Day integration (experimental)
If the household administrator authorizes a Well Every Day device, selected members'
names, stable IDs and completed meditation/workout records and scheduled classes can be stored in that
household's existing Firebase project. The records are accessible to devices explicitly
authorized for those members. An unlocked shared treadmill is not an individual privacy
boundary. Remove its pairing to revoke future cloud access; already downloaded local
data may remain. Wellness records are not used by Family Dashboard's AI context.
The integration is optional and is not a developer-operated database.

A scheduled class appears on the household calendar only when the user chooses to share its name and time.
