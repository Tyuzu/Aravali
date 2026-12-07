## Next Improvements

### High priority

1. **Make lint usable**
   - Currently: 41 errors and 1409 warnings.
   - Add vite.config.ts to TypeScript lint coverage.
   - Remove obsolete .eslintrc.json; flat config is already active.
   - Make CI treat lint/type/build as required checks.

2. **Fix project automation**
   - Add test scripts for the existing Node test files.
   - Add frontend CI: install, typecheck, lint, test, build.
   - The current CI only validates the Go backend.
   - Remove the stale `src/routes/index.ts.tmp`.


### Medium priority

4. **Type unsafe areas**
   - 476 matches include `any`, casts, or `Record<string, any>`.
   - Start with routing, API services, state, cart, product, delivery, and payment.
   - Replace `Record<string, any>` with domain interfaces.
   - Replace `catch (error: any)` with `unknown`.

5. **Reduce DOM injection risks**
   - 137+ `innerHTML` usages exist.
   - Replace dynamic template injection with `createElement` where user/API data is rendered.
   - Add sanitization for remaining SVG and rich-content rendering.

6. **Memory and cache limits**
   - `moduleCache` in routerV2.ts has no eviction limit.
   - Bound module caching or rely on browser chunk caching.
   - Consolidate route-level and layout-level caching.

### Security and dependencies

7. **Address `npm audit`**
   - Production dependency audit currently reports a moderate Terser sourcemap advisory.
   - Run `npm audit fix`, then verify the production build and hidden-sourcemap behavior.

8. **Security validation**
   - Audit authentication cookies, refresh handling, CSP compatibility, upload endpoints, and WebSocket authorization.
   - CSP and security headers need verification against inline SVG/style usage and third-party scripts.

### Testing priority

Start with:

- Route matching and redirects
- Auth refresh and logout
- Cart calculations
- Crop/product detail route parameters
- Navigation abort behavior
- State listener updates
- Payment and delivery API failures
- A browser smoke test for `/crop/tomato` and protected routes