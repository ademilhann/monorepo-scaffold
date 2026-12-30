---
name: new-mobile-screen
description: Step by step recipe for a new feature or screen in the mobile project. Use when adding, planning or reviewing one.
---

# New mobile screen

`domain` → `infra` or `ui/{theme,hooks,components}` → `ui/features` → `app`. The use cases and view models come from the
kernel of the UI project through `@shared/*`; start there with the `new-ui-page` skill. The `AGENTS.md` of the project says
where each new file goes.

1. View model and its test in the kernel, under `common/ui/viewmodel/mobile/<feature>` when only the app shows it. Nothing
   in it may need a browser or React Native.
2. Building blocks that carry no feature in `src/ui/components`, with colours and sizes from `src/ui/theme`.
3. The screen in `src/ui/features/<feature>/<Name>Screen.tsx`: reads the state, calls an action. Its own parts go to
   `components/` beside it.
4. The route in `app/<path>.tsx`: takes the view model from `@di/container` and renders the screen. Nothing else.
5. A device capability (storage, camera) is an adapter in `src/infra/<capability>` behind an interface in the kernel or
   in `src/domain`. A screen never imports the native module.
6. Tests in `tests/unit`, mirroring the folder. `make <project>-before-commit`, then `make <project>-build`,
   which catches a browser API that types and tests let through.

Take nothing from `@shared/ui/react` or a `web` folder. A new native module changes the fingerprint: the release becomes a
store build. See `mobile-release`.
