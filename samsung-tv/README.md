# Family Dashboard for Samsung TVs

The Samsung TV app (Tizen, 2018 TVs and newer). It's small on purpose:

1. It finds the family's **Family Dashboard Server** on the home network, the same way
   the phone apps do: the server it used last, or by asking every address on the TV's
   network for `/api/hello`. If that doesn't work, you type the address with the remote.
2. It shows the server's TV page (`/tv`) full screen. That page does everything else, so
   the Samsung app gets every new feature with each server update. The app itself
   rarely needs a new version.
3. With no server, it offers **See a demo**: its own copy of the TV page with a made-up
   family (Maya, Leo, Dana and Sam). This is what Samsung's reviewers will use.

| File | What it is |
|---|---|
| `config.xml` | The app's settings: name, version, package id, permissions |
| `index.html`, `app.js`, `app.css` | The finding, typing and demo screens around the dashboard |
| `icon.png` | The icon on the TV (512 x 423) |
| `prepare.sh` | Puts the app together in `build/`, with a copy of `web/tv.*` for the demo |
| `package.sh` | Runs `prepare.sh`, then signs and packages it as a `.wgt` with Tizen Studio |

**Never change** the package id `FamDashTV1` in `config.xml` once the app is in
Samsung's store. Raise `version="1.0.0"` for every new upload.

## One-time setup on your Mac

### 1. Install Tizen Studio
1. Go to **developer.tizen.org**, then **Tizen Studio** and download it for macOS. Install it
   into your home folder (the default, `~/tizen-studio`).
2. When it opens the **Package Manager** (or open it later from Tizen Studio's **Tools**
   menu), click the **Extension SDK** tab and install:
   - **TV Extensions** (the newest one)
   - **Samsung Certificate Extension**
3. Close the Package Manager when it's done.

### 2. Make your Samsung certificate
Samsung only accepts apps signed with a certificate made from your Samsung account.
It's made on your Mac and stays there. Don't send it or its password to anyone.

1. In Tizen Studio, click **Tools → Certificate Manager**, then the **+** button.
2. Choose **Samsung**, then **TV**, then **Next**.
3. Name the profile `Family Dashboard` and click **Next**. (Tizen saves it as `Family_Dashboard`, with an underscore: that is the name the build uses.)
4. **Create a new author certificate**. Type a name (Clear Sight) and a password, and
   write the password down somewhere safe. Click **Next**.
5. Sign in with your Samsung account when asked.
6. For the distributor certificate, keep **Public** and click **Next**, then **Finish**.

Back up the folder `~/SamsungCertificate`. Every future update has to be signed with the
same certificate.

## Build the package

Open **Terminal** and paste these, one at a time:

```
git clone https://github.com/pievdelta/family-dashboard-server.git ~/family-dashboard-server
cd ~/family-dashboard-server
bash samsung-tv/package.sh Family_Dashboard
```

(Next time, skip the first line, and run `git pull` instead to get the newest version.)

It ends with `Done: .../samsung-tv/dist/FamilyDashboard-SamsungTV-1.0.0.wgt`. That's the
file for Samsung's TV Seller Office.

## Test it without a Samsung TV

- **TV emulator** (Tizen Studio, **Tools → Emulator Manager**, create a **TV** device). It runs
  on your computer, so it can reach your server. Apple-silicon Macs may not be able to
  run it. Then the server computer or a Windows or Linux PC can.
- **Samsung Remote Test Lab** (developer.samsung.com/remote-test-lab): real Samsung TVs over
  the web. They're at Samsung, not on your Wi-Fi, so test **See a demo** there.
- Your browser, for a quick look: run `bash samsung-tv/prepare.sh`, then open
  `samsung-tv/build/index.html` in Chrome.

## Submit it to Samsung

1. Go to **seller.samsungapps.com/tv** and sign up (as Clear Sight).
2. **Applications → Create Application**: name *Family Dashboard for TV* (it must match the name in `config.xml`), type *Tizen Web*, language
   *English*.
3. Upload the `.wgt` under **App Package**. Fill in the description, the icon and screenshots
   (1920 x 1080), age rating (all ages), and the privacy policy:
   `https://dashboard.loux.io/privacy.html`.
4. In the notes for the testers, paste:

   > Family Dashboard shows a family's calendar, chores and weather from Family Dashboard
   > Server, free software the family runs on a computer at home (dashboard.loux.io). Your
   > test TV won't have one, so on the first screen choose **See a demo**: it shows the app
   > with a made-up family. Arrows move, OK opens, and Return goes back. Return on the home
   > screen asks whether to leave.

5. Submit for review.
