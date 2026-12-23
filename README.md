# NessaHub mobile app

The NessaHub phone app for patients, therapy clients (individual, couple, teen), doctors,
therapists, home-care nurses, pharmacies, labs and scan centres. It uses the same API as the
website (`Telehealth-backend`). Firebase is no longer used for accounts or data.

- Expo SDK 54, React Native 0.81, React Navigation
- Two native modules of our own: `modules/nessa-wake` ("Hi Nessa" on Android) and `modules/voice-io` (iOS audio)

## Run it

Use **yarn** (EAS uses `yarn.lock`; do not add a `package-lock.json`).

```bash
yarn install
yarn start --clear
```

`EXPO_PUBLIC_API_BASE` in `.env` sets the API address. Without it the app looks for a backend on
your own network.

## Check it

```bash
yarn test
npx expo install --check    # package versions match the Expo SDK
```

GitHub runs both, plus a full bundle, on every push.

## Build it

**iPhone** (local Xcode). Always set the API address, or sign-in cannot reach the server:

```bash
cd ios && pod install
EXPO_PUBLIC_API_BASE=<API address> xcodebuild ...
```

**Android** (in the EAS cloud; the address is in `eas.json`):

```bash
EAS_NO_VCS=1 npx eas-cli@latest build -p android --profile preview
```

The `ios` folder is committed, so changes to icons, permissions or plugins in `app.json` must also
be made there.

## Where things are

| Folder | What it holds |
|---|---|
| `src/navigation` | All routes, by role |
| `src/screens` | Screens, one folder per dashboard |
| `src/components` | Shared pieces, including voice |
| `src/services` | API client, sign-in, notifications, location |
| `src/utils` | Small helpers, with tests in `__tests__` |

If Reanimated reports a Worklets version mismatch, see `FIX_WORKLETS.md`.
