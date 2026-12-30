# sf-mobile: Expo, React Native

`make dev` starts Expo (`w` opens the browser, `i` iOS, `a` Android). It is built from the kernel of the UI project:
`@shared/*` in `tsconfig.json` is the only place that names its folder. `EXPO_PUBLIC_API_URL` is the address of the
API; without it the greeting is made locally.

## Package structure

```
app/                           the routes of expo-router: take a view model, render a screen
  _layout.tsx  index.tsx
src/
  domain/<feature>/            rules only the app has: no React, no React Native, no package
  infra/<capability>/          one adapter for each capability of the device: config, cache, monitor
  ui/
    theme/                     palette.ts, and spacing or type once they repeat
    hooks/                     useViewModel.ts and hooks that fit any screen
    components/                building blocks without a feature: Heading.tsx
    navigation/                the addresses of the routes, once there are several
    features/<feature>/        NewsScreen.tsx, hooks that need di, components/ for its own parts
  di/                          wires everything
tests/unit/                    mirrors src
```

### Who may know whom

| Folder | Knows |
|--------|-------|
| `domain` | the kernel |
| `infra` | `domain`; React Native and Expo, but not React |
| `ui/theme`, `hooks`, `components`, `navigation` | `domain` and each other; never `di`, `infra` or a feature |
| `ui/features` | the above |
| `di` | everything |
| `app` | `di`, `infra`, `ui`; never `domain` |

### Where a new file goes

| You write | It goes to | Not when |
|-----------|------------|----------|
| a view model or a use case | the kernel of the UI project, `ui/viewmodel/mobile/<feature>` when only the app shows it | never here |
| a rule about pixels, devices or the app itself | `domain` | the web would want it too: the kernel |
| a capability of the device | an interface in the kernel or in `domain`, its adapter in `infra` | a screen never imports the native module |
| a building block | `ui/components`, everything through props | it needs `di` or a view model: `ui/features` |
| a part of one screen | `ui/features/<feature>/components` | a second feature needs it: `ui/components` |
| a screen that differs on a tablet | `NewsScreen.phone.tsx` and `NewsScreen.tablet.tsx`, chosen in `NewsScreen.tsx` | only sizes differ: one screen |

### Rules

- A screen reads a state that is ready to show and calls an action. A `.tsx` file reaches no use case and no data store.
- A route file holds no layout and no rule.
- Nothing from `@shared/ui/react` or a `web` folder: that code needs the React of the other project or a browser.
- Create a folder with its first file.
- Imports use the names in `tsconfig.json`, never a relative path.
- `architecture.test.ts` checks these rules by reading the imports.

## Good to know

- `make build` bundles both platforms and catches what types and tests let through.
- Add packages with `npx expo install`, so the versions fit the SDK. A native package means a store build.
- `scripts/eas.sh` is the only place that calls EAS. `app.json` holds the version, `otaVersion.json` counts the updates;
  the release writes both.
- The `new-mobile-screen` and `mobile-release` skills are the recipes.
