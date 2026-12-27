---
name: new-page
description: Step by step recipe for a new page, app or shared view model in the UI project. Use when adding, planning or reviewing one.
---

# New page

`src/common` is the shared kernel: `core` → `domain` → `infra` | `ui`. It knows no DOM, no React outside
`ui/react` and no package, because the mobile app is built from it too.

1. **Domain**: the types and the repository port in `common/domain/<name>/`.
2. **Use case**: `common/domain/usecase/<Verb><Name>UseCase.ts`, one per verb. Test it with a fake port.
3. **Infra**: `common/infra/<name>/Http<Name>Repository.ts` for the port.
4. **View model**: `common/ui/viewmodel/<Name>ViewModel.ts`. The state is ready to render: formatted texts and
   decided booleans. Test every transition.
5. **Wire it** in `di/container.ts`.
6. **Page**: `ui/<app>/...tsx` reads the state and calls an action. No branch on data, no fetch, no format.
7. `make <project>-before-commit`, and the same for a mobile project that shares the kernel.

A view model that only one app uses goes under `common/ui/viewmodel/<app>/`, so a change releases that app alone.

Imports name their folder: `@shared/…` for `src/common`, `@ui/…` for `src/ui`, `@di/…` for `src/di`. A relative import
fails `make <project>-arch-check`.

## New app
Copy `src/ui/<existing>` to `src/ui/<new>`, add `"<new>Version": "0.1.0"` to `package.json`, add the app to the
project in `factory.yml` and run `make factory-sync`. It has its own version, release branch and address.
