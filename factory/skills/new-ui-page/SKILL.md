---
name: new-ui-page
description: Step by step recipe for a new page, app or shared view model in the UI project. Use when adding, planning or reviewing one.
---

# New page

`src/common` is the shared kernel: `core` → `domain` → `infra` | `ui`. It knows no DOM outside a folder named `web`, no
React outside `ui/react` and no package, because the mobile app is built from it too. The `AGENTS.md` of the project
says where each new file goes; read it first.

`<access>` is `admin`, `public`, `user` or `common`, as in the address of the API.

1. **Model**: `common/domain/model/<feature>/`, with `req` and `resp` for what goes over the wire.
2. **Port**: `common/domain/repo/<feature>/<Name>Repository.ts`.
3. **Use case**: `common/domain/usecase/<access>/<feature>/<Verb><Name>UseCase.ts`, one for each verb. Test it with a fake
   port. A decision over several models goes to `common/domain/rules/<feature>`.
4. **Data store**: `common/infra/datastore/<feature>/<Name>DataStore.ts` fulfils the port through `ApiClient`, one call
   for each method and no `if`.
5. **View model**: `common/ui/viewmodel/<app>/<feature>/<Name>Contract.ts` with the state, the actions and the first
   state, and `<Name>ViewModel.ts` on `BaseViewModel`. The state is ready to show: formatted texts and decided booleans.
   Test every transition.
6. **Wire it** in `ui/<app>/di`, or in `di` when several apps use it.
7. **Page**: `ui/<app>/pages/<feature>/<Name>Page.tsx` reads `useViewModel(...)` and calls an action. No branch on data, no
   fetch, no format. Its own parts go to `components/` beside it.
8. `make <project>-before-commit`, and the same for a mobile project that shares the kernel.

A view model that two apps show goes under `common/ui/viewmodel/<feature>`. One that a single app shows stays under
`<app>`, so a change releases that app alone. A component moves outward only when a second page or a second app needs it.

Imports name their folder: `@shared/…` for `src/common`, `@ui/…` for `src/ui`, `@di/…` for `src/di`. A relative import
fails `make <project>-arch-check`.

When the `frontend-design` skill is there, load it for how the page looks. With the `chrome-devtools` skill, open the page
and read its console before you call it done.

## New app
Copy `src/ui/<existing>` to `src/ui/<new>`, add `"<new>Version": "0.1.0"` to `package.json`, add the app to the
project in `factory.yml` and run `make factory-sync`. It has its own version, release branch and address.
