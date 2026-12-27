# Mobile

## Once
In the mobile project:

```bash
npx eas-cli init                 # links it to your Expo account
npx eas-cli update:configure     # turns on updates over the air
npx eas-cli env:create --environment production --name EXPO_PUBLIC_API_URL --value https://api.example.com --visibility plaintext
npx eas-cli build --profile production --platform all
```

The last one asks for your store accounts. Do the same `env:create` for `preview`. Replace `assets/icon.png`. Then create an
[access token](https://expo.dev/settings/access-tokens) for `EXPO_TOKEN`.

## Every release
The release compares the native side of the app with the builds in the stores. When it is the same, the JavaScript goes out over
the air to `ci.mobile.rollout_percent` of the devices, and to everyone after the watch. When it changed, EAS builds and submits to both
stores. The `mobile-release` skill describes what fails silently and which check stands in the way.

## By hand
Run the workflow **Mobile** with `build`, `submit`, `update` or `rollback`.

## The shared kernel
The app is built from `src/common` of the UI project named under `shares_with`. Without a UI project it brings its own copy in `shared/`.
