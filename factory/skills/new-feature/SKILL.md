---
name: new-feature
description: Step by step recipe for a new feature or screen in the mobile project. Use when adding, planning or reviewing one.
---

# New mobile feature

`domain` → `infra` → `ui/kit` → `ui/features` → `app/`. The use cases and view models come from the kernel of
the UI project through `@shared/*`; start there with the `new-page` skill.

1. View model and its test in the kernel. Nothing in it may need a browser or React Native.
2. Building blocks that carry no feature in `src/ui/kit`.
3. The screen in `src/ui/features/<feature>/<Name>Screen.tsx`: reads the state, calls an action.
4. The route in `app/<path>.tsx`: takes the view model from `@di/container` and renders the screen. Nothing else.
5. A device capability (storage, camera) is an adapter in `src/infra` behind a port in `src/domain`.
6. Tests in `tests/unit`, mirroring the folder. `make <project>-before-commit`, then `make <project>-build`,
   which catches a browser API that types and tests let through.

A new native module changes the fingerprint: the release becomes a store build. See `mobile-release`.
