## Audit summary

The frontend is functional—TypeScript passes and 16 route/state tests pass. However, code quality and security debt are significant.

### High priority

1. **Fix the 41 ESLint errors**
   - The lint summary reports 41 errors and 1,362 warnings.
   - ESLint cannot parse `vite.config.ts` because the project service configuration is incomplete.
   - `d:\...\front\src\utils\imagePaths.ts:166` contains a control-character regex ESLint rejects.
   - Add the Vite config to ESLint/TypeScript project coverage or adjust the parser configuration.

2. **Remove legacy token-storage fallbacks**
   - `pages/auth/auth.ts` still checks `localStorage` and `sessionStorage` for a token.
   - fetchProfile.ts and getUserID.ts also read legacy token/user data.
   - This conflicts with the otherwise strong memory-only access-token implementation and can cause stale authenticated UI state.

3. **Establish consistent auth hydration**
   - Startup waits for `refreshToken()` before rendering the initial route.
   - Network timeout may delay every page load by up to 10 seconds.
   - Render first, then refresh asynchronously where authentication is not required; for protected routes, retain loading/redirect behavior.

4. **Prevent stale or orphaned UI state**
   - Multiple services create `setInterval`, WebSocket reconnect timers, and long-lived listeners that are not visibly tied to route cleanup.
   - Navigation should provide a route-scoped disposal mechanism for timers, observers, sockets, and event listeners.
   - The browser’s wallet page and chat-heavy features are especially affected.

### Medium priority

1. **Replace `innerHTML` and `document.write` patterns**
   - There are 106 `innerHTML` usages and at least one `document.write` invoice implementation.
   - Most are container clearing or DOM construction, but an accidental dynamic value could create XSS.
   - Prefer `replaceChildren()`, `textContent`, and the existing `createElement` helpers.
   - `services/cart/invoice.ts` already performs HTML escaping—keep that protected.

2. **Reduce `any` usage**
   - There are 1,362 warnings, with widespread `any`, unused variables, and implicit loose typing.
   - Start with state, API, middleware, and route contracts.
   - The most valuable first targets are `state/core.ts`, `state/storage.ts`, `api/apiAuth.ts`, and `middleware/middleware.ts`.

3. **Remove duplicate routing implementations**
   - The router appears in both `routes/routerV2.ts` and older/alternate routing utilities.
   - Consolidate route matching, guard execution, redirect handling, and route lifecycle code into one implementation.

4. **Centralize storage**
   - Direct `localStorage`/`sessionStorage` access appears in dozens of components and services.
   - Introduce typed storage helpers for language, theme, drafts, preferences, analytics IDs, and auth redirects.
