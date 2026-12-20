# Family Dashboard for LG TVs (webOS)

The LG TV app is the Samsung TV app's screens (`samsung-tv/index.html`, `app.js`, `app.css`,
which work on both) packaged for webOS: it finds the family's server on the Wi-Fi, shows its
TV page (`/tv`) full screen, and offers the demo when there's no server. LG's Back button on
the dashboard's home screen asks whether to leave.

| File | What it is |
|---|---|
| `appinfo.json` | The app's settings: ID `io.loux.familydashboard` (never change it once it's in LG's store), version, title |
| `icon.png`, `largeIcon.png` | The icons on the TV (80 x 80 and 130 x 130) |
| `prepare.sh` | Puts the app together in `build/` |
| `package.sh` | Builds `dist/io.loux.familydashboard_<version>_all.ipk` for LG Seller Lounge |

LG signs the package when it's accepted, so there's no certificate to make. Raise `version`
in `appinfo.json` for every new upload.

In LG Seller Lounge: App ID `io.loux.familydashboard`, platform **webOS**, title
**Family Dashboard for TV** (it must match `appinfo.json`).
