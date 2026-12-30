# sf-ui: React, Vite

One project, a shared kernel and any number of apps. `make dev APP=web` starts one, on `PORT` (5173 by default).
`VITE_API_URL` is the address of the API; without it the greeting is made locally.

## Package structure

```
src/
  common/                      the kernel: every app and the mobile project are built from it
    core/                      no business word, no framework
      concurrency/             StateFlow.ts
      rest/                    ApiClient.ts: the interface
    domain/
      model/<feature>/         News.ts, req/CreateNewsReq.ts, resp/ListNewsResp.ts
      repo/<feature>/          NewsRepository.ts for the API, <Capability>Port.ts for the platform
      rules/<feature>/         a decision that needs more than one model
      usecase/<access>/<feature>/  one use case for each verb: ReadNewsUseCase.ts
    infra/
      rest/                    HttpApiClient.ts: headers, addresses, errors
      datastore/<feature>/     NewsDataStore.ts: fulfils the repository, one call for each method
    ui/
      viewmodel/               BaseViewModel.ts
        <app>/<feature>/       NewsContract.ts (state and actions), NewsViewModel.ts
        <feature>/             the same, when several apps show it
      react/                   the only place in common that knows React
        concurrency/           useViewModel.ts
        web/components/        what two or more apps render
  di/                          wires what the apps share
  ui/<app>/                    one app: its own version, address and release
    main.tsx  index.html
    pages/<feature>/           NewsPage.tsx, components/ for its own parts
    components/                what two or more pages of this app render
    di/                        wires what only this app needs
    router/                    once the app has more than one page
tests/unit/                    mirrors src
```

`<access>` follows the address of the API: `admin` for `/admin/…`, `public` for what a guest may call, `user` for what
belongs to the person signed in, `common` for what both sides call.

### Who may know whom

| Folder | Knows |
|--------|-------|
| `common/core` | nothing |
| `common/domain` | `core` |
| `common/infra` | `core`, `domain` |
| `common/ui` | `core`, `domain`; never `infra` |
| `common/ui/react` | the above and React |
| `ui/<app>` | `common` and `di`; never another app |

### Where a new file goes

| You write | It goes to | Not when |
|-----------|------------|----------|
| a rule about one model's own data | a method of that model | it needs a second model: `domain/rules` |
| a call of the API | a method of a data store | it holds an `if`: the use case or the view model |
| something the platform provides (storage, network, clock) | an interface in `core`, or a `Port` in `domain/repo` when it has a business meaning | never call the browser in `common` |
| code that needs the DOM | a folder named `web`: `infra/cache/web/` | portable code imports it; it may not |
| a condition, a format, a text | the view model | never a `.tsx` file |
| a view model of one app | `viewmodel/<app>/<feature>`, so a change releases that app alone | two apps show it: `viewmodel/<feature>` |
| a component | `pages/<feature>/components` | a second page needs it: `ui/<app>/components`; a second app: `react/web/components` |

### Rules

- Data flows one way: data store, use case, view model, page.
- A page reads `useViewModel(...)` and calls an action. It reaches no use case and no data store.
- A view model has one state, ready to show. Its contract file holds the state, the actions and the first state.
- **The kernel is shared with the mobile app.** Outside `ui/react` and `web` it uses no DOM, no React and no package.
  `tsconfig.kernel.json` compiles it without the DOM.
- Create a folder with its first file. The suffix of a file decides its folder.
- Imports use `@shared/`, `@ui/` and `@di/`, never a relative path. `tsconfig.json` is the only place that defines them.
- `architecture.test.ts` checks all of this by reading the imports and the names.

## Good to know

- Every `VITE_*` value a build needs is an `ARG` in the `Dockerfile`, and is public.
- `package.json` holds one version per app; the release writes it.
- The `new-ui-page` skill is the recipe for a page or a new app.
