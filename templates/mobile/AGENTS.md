# ms-mobile: Expo, React Native

`make dev` starts Expo (`w` opens the browser, `i` iOS, `a` Android). It is built from the kernel of the UI project:
`@shared/*` in `tsconfig.json` is the only place that names its folder. `EXPO_PUBLIC_API_URL` is the address of the
API; without it the greeting is made locally.

| Folder | Holds |
|--------|-------|
| `src/domain` | rules only the app has |
| `src/infra` | device and configuration |
| `src/ui/kit` | building blocks without a feature |
| `src/ui/features` | screens |
| `src/di` | wires everything |
| `app` | the routes of expo-router, one line each |

- Imports use the names in `tsconfig.json`, never a relative path.
- Use cases and view models come from the kernel. Nothing from `@shared/ui/react` or a `web` folder: that code needs
  the React of the other project or a browser.
- `make build` bundles both platforms and catches what types and tests let through.
- Add packages with `npx expo install`, so the versions fit the SDK. A native package means a store build.
- `scripts/eas.sh` is the only place that calls EAS. `app.json` holds the version, `otaVersion.json` counts the updates;
  the release writes both.

The `new-feature` and `mobile-release` skills are the recipes.
