# ms-ui: React, Vite

One project, a shared kernel and any number of apps. `make dev APP=web` starts one, on `PORT` (5173 by default).
`VITE_API_URL` is the address of the API; without it the greeting is made locally.

| Folder | Holds |
|--------|-------|
| `src/common/core` | the base view model |
| `src/common/domain` | types, repository ports, use cases |
| `src/common/infra` | what fulfils the ports |
| `src/common/ui/viewmodel` | view models: the state of a screen, ready to show |
| `src/common/ui/react` | the only part of the kernel that knows React |
| `src/di` | wires everything |
| `src/ui/<app>` | one app: its own page, version and address |

- **The kernel is shared with the mobile app.** Outside `ui/react` it uses no DOM, no React and no package.
  `tsconfig.kernel.json` compiles it without the DOM.
- A view reads `useViewModel(...)` and calls an action. It reaches no use case and no repository.
- Imports use `@shared/`, `@ui/` and `@di/`, never a relative path. `tsconfig.json` is the only place that defines them.
- One app never imports another.
- `tests/unit` mirrors `src`; `architecture.test.ts` checks the rules above by reading the imports.
- Every `VITE_*` value a build needs is an `ARG` in the `Dockerfile`, and is public.
- `package.json` holds one version per app; the release writes it.

The `new-page` skill is the recipe for a page or a new app.
