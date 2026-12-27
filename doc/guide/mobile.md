[Documentation](../README.md) / Guides

# Mobile

## Once
`make init-doctor` does this under *Mobile*, and `EXPO_TOKEN` under *GitHub*. By hand, in the mobile project:

```bash
npx eas-cli init                 # links it to your Expo account
npx eas-cli update:configure     # turns on updates over the air
npx eas-cli env:set production --name EXPO_PUBLIC_API_URL --value https://api.example.com --visibility plaintext
npx eas-cli build --profile production --platform all
```

The last one asks for your store accounts. Do the same `env:set` for `preview`. Replace `assets/icon.png`.

## Every release

```mermaid
flowchart LR
  classDef agent fill:#d9c7ff,stroke:#6b46c1,color:#1e1038
  classDef machine fill:#cfe5ff,stroke:#2f6fb5,color:#0b2138
  classDef good fill:#c9f2d3,stroke:#2e8b4f,color:#0c2e17

  Change["A change"]:::agent --> Native{"Native side<br/>changed?"}:::machine
  Native -- "no" --> Some["Over the air<br/>to 10 percent"]:::machine --> Watch{"Healthy?"}:::machine -- "yes" --> All["Everybody"]:::good
  Native -- "yes" --> Store["Store build<br/>for both stores"]:::machine
```

The release compares the native side of the app with the builds in the stores. When it is the same, the JavaScript goes out over
the air to `ci.mobile.rollout_percent` of the devices, and to everyone after the watch. When it changed, EAS builds and submits to both
stores. The `mobile-release` skill describes what fails silently and which check stands in the way.

## By hand
Run the workflow **Mobile** with `build`, `submit`, `update` or `rollback`.

## The shared kernel
The app is built from `src/common` of the UI project named under `shares_with`. Without a UI project it brings its own copy in `shared/`.

---

[Previous: Deploy](deploy.md) · [All documents](../README.md) · [Next: Release](release.md)
