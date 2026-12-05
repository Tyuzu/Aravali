Created 4 todos

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/core.ts#1-1), lines 1 to 260

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/storage.ts#1-1), lines 1 to 220

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/routes/navigate.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/routes/index.ts#1-1), lines 1 to 260

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/middleware/middleware.ts#1-1), lines 1 to 260

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/api/api.ts#1-1), lines 1 to 260

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/api/apiAuth.ts#1-1), lines 1 to 220

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/state.ts)

Starting: *Audit state and storage implementation* (2/4)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/core.ts#260-260), lines 260 to 520

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/auth.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/listeners.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/routes/routerV2.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/i18n/i18n.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/config/envConfig.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/routes/location.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/types.ts)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/state/core.ts#520-520), lines 520 to 647

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/routes/index.ts#260-260), lines 260 to 328

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/api/apiAuth.ts#220-220), lines 220 to 443

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/middleware/middleware.ts#220-220), lines 220 to 330

Searched for regex `localStorage\.getItem|sessionStorage\.getItem|localStorage\.setItem|sessionStorage\.setItem` (`**/front/src/**`), 103 results

Searched for regex `clearState\(|getState\(|setState\(` (`**/front/src/state/**`), 10 results

Checked [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/app.ts), no problems found

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/package.json)

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/tsconfig.json)

Starting: *Summarize findings and priorities* (4/4)

Searched for regex `auth:unauthorized|auth:logout|remote-logout|clearState` (`**/front/src/**`), 16 results

Searched for regex `getRouteStateHelper|restoreScroll\(|saveScroll\(` (`**/front/src/**`), 6 results

Searched for regex `featureFlagGuard|metaGuard|featureFlags` (`**/front/src/**`), 10 results

Searched for regex `refreshToken|scheduleBackgroundRefresh` (`**/front/src/**`), 13 results

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/services/auth/authService.ts#280-280), lines 280 to 333

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/routes/newRoutes.ts#420-420), lines 420 to 465

Read [](file:///d%3A/Kadak/Dhinchak/Aravali/front/src/services/activity/metrics.ts#1-1), lines 1 to 120

Ran terminal command: cd 'd:\Kadak\Dhinchak\Aravali\front'; npx tsc --noEmit
Completed with input: cd 'd:\Kadak\Dhinchak\Aravali\front'; npx tsc --noEmit

Completed: *Summarize findings and priorities* (4/4)

## Overall assessment

The reviewed frontend has strong structure: strict TypeScript, route guards, abortable navigation, state listeners, cross-tab auth handling, and refresh-token support. The main improvements are consistency, race safety, and reducing duplicated state/storage logic.

## Priority fixes

1. Fix route scroll restoration  
   `getRouteStateHelper()` expects `state.routeState` to be an object, but it is a `Map`.  
   - `writeRouteState()` is not used anywhere by the loader.
   - `saveScroll()` stores scroll separately.
   - `restoreScroll()` receives the wrong value.

   Improve this by storing actual scroll positions in a dedicated map, e.g. key by `pathname + search`, and call `saveScroll()`/`restoreScroll()` directly. Remove the unused `getRouteStateHelper()` fallback.

2. Unify navigation and abort state  
   `navigate()` manually aborts requests, while `abortInflightApiRequests()` also aborts a second controller. The scopes can become inconsistent.

   - Keep navigation cancellation and general request cancellation separate.
   - Always check `navigationId` after middleware and module loading.
   - Use one active `AbortController` source for route/API requests.
   - End navigation scopes explicitly after completion.

3. Centralize auth state ownership  
   Auth information currently exists in:
   - `auth`
   - `token`
   - `user`
   - `isLoggedIn`
   - `roles`
   - `permissions`
   - local/session storage
   - refresh broadcasts

   This creates alias and synchronization bugs. Keep a single canonical `auth` object and derived getters only. Remove or clearly mark legacy aliases as compatibility-only.

4. Verify refresh behavior  
   Token refresh has good cross-tab locking, but several edge cases need testing:
   - Refresh request fails with 401.
   - Lock expires or stale lock remains.
   - Multiple tabs refresh at slightly different times.
   - Timer fires after logout.
   - Broadcast payload is malformed.
   - Refresh succeeds but claims update is incomplete.

   Add a small auth state machine: `idle → refreshing → authenticated/unauthenticated`, and serialize refresh calls.

5. Make storage access resilient  
   Several modules access `localStorage` and `sessionStorage` directly. Storage may throw, be disabled, or contain malformed JSON.

   - Add a typed storage utility.
   - Wrap JSON parsing by default.
   - Define schemas and migration versions.
   - Remove legacy token migration after its release cycle.

6. Add route-level tests  
   Test navigation and guards for:
   - Back/forward navigation.
   - Same-route navigation.
   - Redirect loops.
   - Abort after route changes.
   - Auth, guest, role, permission, onboarding, and feature guards.
   - Scroll restoration.
   - Duplicate or stale `popstate` events.

## API improvements

- `liveFetch`, `bannerFetch`, and similar helpers call `apixFetch()` directly, bypassing notifications and `401` dispatch behavior. Use one public API wrapper with a configurable base URL.
- Avoid broadcasting a notification for every network failure; allow callers to opt into `Notify`.
- Normalize response parsing and error shape. `ApiError` is useful, but data should have a typed shape.
- Add status and timeout handling for network errors rather than treating every non-abort exception as the same.
- Restrict 401 handling to authenticated APIs or avoid redirecting on public endpoint failures.

## Router improvements

- Add route metadata caching.
- Use exact middleware return types instead of `boolean | string | void`.
- Cache loaded modules separately from render functions.
- Improve stale render protection if a previous render is still executing.
- Add explicit route lifecycle methods:
  - `beforeEnter`
  - `afterEnter`
  - `beforeLeave`
  - `afterLeave`
- The route cache key is only `route.path`, which may collide for parameterized routes. Include parameterized identity or document that cached routes are static render functions.

## State system improvements

- Replace the Proxy-based state implementation with a smaller store if the aliases are removed.
- The Proxy mutates nested objects without deep validation.
- Arrays and maps require special handling.
- Listener batching is good, but repeated auth notifications produce several microtask callbacks. Batch auth updates into a single key update.
- Do not expose an unrestricted `[key: string]: unknown` on `AppState`; this weakens the strict typing.

A good target is:

```text
store
  auth
  ui
  route
  profile
  notifications
```

with persistence handled by a separate adapter.

## i18n improvements

- `detectLanguage()` reads storage directly and may throw in restricted browsing modes.
- `setLanguage()` recursively loads English but does not return fallback status.
- Validate translation schema before replacing the active dictionary.
- Add in-memory HTTP caching instead of `cache: "no-cache"`.
- Preserve the current language while a new translation request is in progress.
- Add RTL handling for Arabic rather than only language selection.
- Preload the fallback language or ship it locally.

## Startup improvements

- `startApplication()` already resets correctly only in the catch path.
- Duplicate initialization can occur from rapid `DOMContentLoaded` and direct calls, despite the startup promise.
- Authentication should have an explicit hydration stage before route guards execute.
- Translation loading should not block the initial route unless it is essential.
- Consider splitting startup into:
  1. Synchronous state hydration.
  2. Route match and auth guard.
  3. Optional translation/performance setup.
  4. Deferred layout and analytics setup.

## Security

- Storing JWTs in session/local storage exposes them to XSS. Prefer an HttpOnly, Secure, SameSite cookie for refresh and, ideally, access sessions.
- If bearer tokens remain necessary, keep only the shortest-lived token possible in memory and reserve sessionStorage for compatibility.
- Add explicit CSP support and audit third-party scripts.
- Do not include bearer tokens in WebSocket query strings when cookies or headers are available.

## Verification status

The focused files reported no VS Code diagnostics. A full project TypeScript check found 14 errors in editor-related modules, mainly unresolved imports:

- Missing ImageStudio implementation.
- Missing PDF workspace.
- Missing scan capture page.
- Missing video editor page.
- Missing editor store/persistence modules.

These missing modules become cascading implicit `any` errors. Fixing the module paths and restoring store exports should resolve most of them.

## Recommended implementation order

1. Fix route scroll restoration.
2. Replace direct auth hydration with a canonical auth store.
3. Fix the editor missing-module errors.
4. Consolidate API wrappers and error handling.
5. Add navigation/auth unit tests.
6. Move refresh/access token handling to secure cookies if the backend supports it.