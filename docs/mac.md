# Raid OS on the Mac

Two things run on the owner's Mac from this branch (`claude/admin-apps`). Neither goes into `release/production`:
the release gate refuses `admin-app/`, `ios-admin/` and `scripts/mac/`.

## «Админ панель» for macOS

The iPhone admin app (`src/admin/main.tsx`, built by `npm run build:admin` into `dist-admin`) in an Electron window
(`admin-app/mac/main.cjs`). All of it: statistics, reports, chats, users, payments, profiles. Chats update live
(`src/admin/AdminMobilePage.tsx`: the server's report events refresh the open chat at once; a 30 s check stays as a
fallback, and the app refreshes when it comes back to the front).

The page is served as `https://localhost/` (`admin-app/mac/serve.cjs`); the server already lets that origin in, so
nothing changes on the server. Sign in with the owner's account, like on the iPhone.

```bash
git fetch && git checkout claude/admin-apps
npm run mac:admin
```

`scripts/mac/install-admin.sh` installs dependencies if needed, builds, signs ad hoc (no Apple account), quits the old
copy, installs `/Applications/Админ панель.app`, puts it in the Dock once and opens it. Run it again to update.

## The players' iPhone app in the Simulator

```bash
npm run mac:ios                 # the newest iPhone simulator
npm run mac:ios -- "iPhone 17"  # a simulator by name
```

`scripts/mac/run-ios-client.sh` builds the current code as the release does (`build:renderer` + `cap sync ios`), builds
`ios/App` for the simulator without signing, installs and starts it. It talks to `https://raidos.app`.

## iPhone admin app

`.github/workflows/ios-admin-ipa.yml` builds an unsigned IPA from `ios-admin/` on every push to `claude/admin-apps`.

To install it, take the artifact of the run (`Admin-Panel-iOS-<version>-<sha>`, kept 14 days) and sideload the IPA with
Sideloadly and the owner's Apple ID, as before: the phone by cable, the IPA dropped in, Start. With a free Apple ID it
has to be installed again every 7 days. The same bundle id (`com.raidos.adminpanel`) replaces the old copy and keeps
its sign-in. Notifications come while the app is open (the server's long polling): a sideloaded app gets no pushes.
