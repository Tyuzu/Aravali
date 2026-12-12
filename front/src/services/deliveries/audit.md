# Deliveries Full Audit

Audit scope: frontend delivery pages/services, delivery routes and styles, and backend delivery, driver, tracking, proof, webhook, and state-machine endpoints.

## Executive summary

The delivery feature has a substantial frontend, but it is not currently production-safe:

- Critical authorization gaps allow arbitrary authenticated users to perform courier operations.
- Live tracking is disconnected: the browser never uploads GPS, and backend location keys/public-token mappings are not produced.
- Detail/tracking/proof APIs are tenant-scoped rather than owner/courier-scoped.
- Frontend status models, routes, and lifecycle actions are inconsistent with backend state names and APIs.
- Webhook update/delete/test behavior is broken or insecure.
- There are UX failures in dialogs, role switching, polling, proof upload, and mobile/accessibility behavior.

No code was changed during this audit.

## Critical findings

### 1. Any authenticated tenant user can act as a courier

- `resolveDriverID()` falls back to the authenticated user ID, and `/drivers/me/*` routes do not verify that the user has a valid registered driver profile: `backend/internal/deliveries/drivers/drivers.go:13-20`, `backend/internal/deliveries/drivers/driversRoutes.go:13-31`.
- Available jobs and claim operations therefore do not enforce courier role or registration.

**Recommendation:** Require a server-side driver profile and role/permission check in middleware or each handler. Fail closed for every `/drivers/me/*` operation. Do not use the user ID as a fallback driver ID.

### 2. A courier can accept another courier's assigned delivery

- `AcceptJob()` passes delivery/tenant/driver IDs to `acceptDeliveryAssignment()`: `backend/internal/deliveries/drivers/drivers.go:165-184`.
- `acceptDeliveryAssignment()` validates status transitions but never verifies `current.DriverID == driverID`: `backend/internal/deliveries/drivers/driversDB.go:130-157`.

**Recommendation:** Add `driverid == driverID` to the conditional update and return conflict/not-found for mismatches.

### 3. Live GPS and public tracking are disconnected

- The dashboard calls `navigator.geolocation.watchPosition`, but its callback only updates text and never calls `sendGPSLocation()`: `front/src/services/deliveries/DriverDashboard.ts:177-193`.
- The backend stores `gps:driver:<driverID>` and publishes a driver event, while tracking reads `location:delivery:<deliveryID>`: `backend/internal/deliveries/drivers/drivers.go:191-211`, `backend/internal/deliveries/tracking/tracking.go:29-43`.
- Public tracking reads `token:map:<token>`, but no code creates that mapping: `backend/internal/deliveries/tracking/tracking.go:139-158`.

**Recommendation:** Send active delivery-aware GPS updates from the frontend; require an active assigned delivery; update `location:delivery:<id>` and the public token-to-delivery mapping with TTL/expiry.

### 4. Delivery detail, events, proof, tracking, and status history lack participant authorization

- Reads are tenant-scoped only: `backend/internal/deliveries/deliveryDB.go:38-44`.
- Any authenticated user in the tenant can call delivery detail, tracking, event, history, and proof endpoints: `backend/internal/deliveries/deliveries.go:334-356`, `backend/internal/deliveries/tracking/tracking.go:11-55`, `backend/internal/deliveries/tracking/tracking.go:63-137`.

**Recommendation:** Allow detail/tracking/proof reads only for the sender or assigned courier. Restrict proof upload and location update to the assigned courier. Keep public token endpoints limited to explicitly approved public fields.

### 5. Creation persists and returns a plaintext handover OTP

- `CreateDelivery()` stores a plaintext `HandoverOTP` alongside a hash and serializes the complete delivery in the 201 response: `backend/internal/deliveries/deliveryModels.go:45-46`, `backend/internal/deliveries/deliveries.go:277-313`.

**Recommendation:** Keep plaintext OTP return restricted to the sender and a short, secure handoff channel. Never include it in arbitrary delivery list/detail responses or logs, and document/standardize its visibility.

## High findings

### 6. Webhook update/delete filtering does not match stored records

- Webhooks are stored under `id`, but update/delete filter on `_id`: `backend/internal/deliveries/delwebhooks/delwebhooks.go:48-79`, `backend/internal/deliveries/delwebhooks/dwhDB.go:29-47`.

**Recommendation:** Filter with `id: webhookID` plus `tenantid`, and whitelist mutable fields.

### 7. Webhook test has no tenant/webhook validation

- `TestWebhook` publishes an arbitrary ID and never loads or validates the requested webhook: `backend/internal/deliveries/delwebhooks/delwebhooks.go:81-92`.

**Recommendation:** Resolve by webhook ID plus tenant, restrict access, and send an actual signed test event.

### 8. Server-side creation/GPS validation is incomplete

- Negative payout/weight, past expiry, malformed values, and invalid GPS ranges are not consistently rejected: `backend/internal/deliveries/deliveries.go:210-305`, `backend/internal/deliveries/drivers/drivers.go:191-211`.

**Recommendation:** Reject negative payout/weight, expired creation dates, invalid coordinate ranges, zero/zero coordinates, and GPS updates from users not assigned to an active delivery.

### 9. Tracking stepper statuses do not match the backend lifecycle

- Frontend tracking uses `DISPATCHED`, while backend uses `ASSIGNED`, `ACCEPTED`, and `PICKED_UP`: `front/src/services/deliveries/DeliveryTracking.ts:174-190`, `backend/internal/deliveries/stateMachine.go:3-24`.
- With `ASSIGNED`, `ACCEPTED`, or `PICKED_UP`, the tracking step index becomes `-1`.

**Recommendation:** Centralize backend status constants or an exact frontend status map and use the full six-stage lifecycle.

### 10. Payload date conversion can escape the submission error handler

- `new Date(expiresValue).toISOString()` runs before the `try/catch`: `front/src/services/deliveries/createDelivery.ts:87-101`.
- Invalid browser datetime values can throw `RangeError` and leave the form state inconsistent.

**Recommendation:** Validate and convert the date inside the guarded block, and disable submission while it is in progress.

### 11. Role state is local, mutable, and not tied to authorization

- User role is read from `localStorage` and changed by a UI toggle: `front/src/services/deliveries/deliveries.ts:49-57`, `front/src/services/deliveries/deliveries.ts:82-112`.
- The detail page defaults unrelated available deliveries to courier view based on `CREATED`: `front/src/services/deliveries/displayDelivery.ts:218-232`.

**Recommendation:** Derive sender/courier capability from server data and the authenticated user/driver profile. Do not use localStorage as authorization or as the source of truth.

### 12. Placeholder routes create misleading states

- `/delivery/addDriver` and `/driver/earnings` both render `DriverDashboard`, while `/deliveries/available` reuses the generic deliveries page: `front/src/routes/modules/delivery.ts:38-62`.

**Recommendation:** Implement dedicated registration and earnings views or redirect to real dashboard sections with explicit route data.

### 13. Generic status update and lifecycle endpoints duplicate lifecycle logic

- The frontend alternates between `/status` and dedicated lifecycle routes through `updateDeliveryLifecycle`; dashboard/detail use `/status` directly: `front/src/services/deliveries/deliveriesApi.ts:99-115`, `front/src/services/deliveries/displayDelivery.ts:620-658`.
- Backend state transitions are split across generic status handlers and dedicated handlers, increasing contract drift risk.

**Recommendation:** Choose dedicated lifecycle endpoints consistently and document one status contract. Keep generic status updates restricted to cancel/status compatibility if required.

## Medium findings

### 14. The OTP confirmation Promise can remain unresolved

- Dialog close/Escape/cancel is not wired to resolve `null`: `front/src/services/deliveries/deliveryDialogs.ts:1-99`.

**Recommendation:** Listen for `cancel` and `close`, settle exactly once, and restore focus to the initiating control.

### 15. Proof image is not keyboard-accessible

- The tracking proof image only handles mouse `click`, not keyboard activation: `front/src/services/deliveries/DeliveryTracking.ts:296-317`.

**Recommendation:** Use a real button/link or add Enter/Space handlers, visible focus, and descriptive accessible text.

### 16. Delivery dialog styles are missing

- `delivery-dialog` and `delivery-dialog-actions` have no dedicated stylesheet definitions.

**Recommendation:** Add scoped layout, focus, backdrop, and mobile styles.

### 17. Rejections are not validated or considered for available jobs

- `RejectJob` saves a rejection without verifying delivery ownership/tenant/driver state: `backend/internal/deliveries/drivers/drivers.go:186-198`.
- Available jobs do not exclude previously rejected jobs: `backend/internal/deliveries/drivers/driversDB.go:46-61`.

**Recommendation:** Verify the delivery and tenant, scope rejection records to both tenant and driver, and exclude rejected jobs for that courier.

### 18. Currency formatting is inconsistent

- Delivery cards and dashboard metrics hardcode `$`, while the app also uses different regional product values: `front/src/services/deliveries/deliveries.ts:528-533`, `front/src/services/deliveries/DriverDashboard.ts:478-481`.

**Recommendation:** Centralize currency formatting using application locale/currency configuration.

### 19. Proof upload workflow is missing

- Proof fetching/display exists, but no UI calls `addProofOfDelivery()`: `front/src/services/deliveries/deliveriesApi.ts:132-138`.

**Recommendation:** Add a courier proof upload flow with URL validation, upload state, confirmation, and error handling.

### 20. Detail fetch does not handle a rejected primary record distinctly

- `itemRes.status === "rejected"` produces an empty item but the page continues to render tracking, proof, and inferred actions: `front/src/services/deliveries/displayDelivery.ts:202-216`.

**Recommendation:** Render a not-found/forbidden error immediately and do not infer a role or render lifecycle actions when the primary record is unavailable.

### 21. Polling restarts the entire page every 15 seconds

- `DeliveryTracking()` calls `stopTrackingPolling()` and recreates the interval after each full page rerender: `front/src/services/deliveries/DeliveryTracking.ts:54-88`, `front/src/services/deliveries/DeliveryTracking.ts:337-344`.

**Recommendation:** Poll only the tracking data and update the existing DOM, or remove/recreate the interval consistently. Preserve focus and scroll state.

### 22. List/map and card edge cases are weak

- Map mode shows only the first coordinate-bearing delivery rather than a collection of coordinates: `front/src/services/deliveries/deliveries.ts:419-435`.
- Card distance formatting can produce `NaN km` or unstable values for malformed backend data: `front/src/services/deliveries/deliveries.ts:517-525`.
- `N/A` delivery IDs can reach navigation/API calls: `front/src/services/deliveries/deliveries.ts:517-520`.

**Recommendation:** Normalize API records, require a valid ID, and validate coordinate/distance values before rendering or navigation.

### 23. Create form lacks native and server-aligned range checks

- Payout and weight use `min="0"` but no JavaScript validation; negative values can be submitted if native validation is bypassed: `front/src/services/deliveries/createDelivery.ts:230-260`.
- Contact fields are not normalized or validated and expiry has no minimum value.

**Recommendation:** Add explicit positive/finite range validation in the submit handler and align browser constraints with backend validation.

## Lower-priority UX and quality findings

- Duplicate and conflicting delivery implementations/page wrappers exist under `front/src/pages/delivery` and `front/src/services/deliveries`; verify route imports and remove stale duplicates.
- `adspace()` calls can repeatedly add timers/listeners during rerenders and polling; ensure cleanup.
- There is no cancel/disabled/loading protection for several action buttons after a request starts.
- Card view, list view, and map view should preserve filter/sort/pagination state across rerenders.
- The observed `/deliveries` page is visually functional, but with no matching deliveries it cannot validate successful list rendering or API shape.
- Route role metadata (`driver/admin`) is not sufficient for server authorization and must remain advisory.

## API contract mismatches to resolve

| Area | Frontend | Backend |
|---|---|---|
| Record ID | `deliveryid` or `id` | `deliveryid` JSON |
| Active delivery envelope | array or `{deliveries}` | array |
| Status history | array or `{history}` | array |
| Events | array or `{events}` | array |
| Proof | array | array |
| Lifecycle | generic `/status` and dedicated lifecycle methods | dedicated lifecycle plus generic status |
| Driver GPS | `sendGPSLocation()` never called | `/drivers/me/location` |
| Available jobs | fetch array/envelope | array |

## Recommended remediation order

1. Enforce courier role/profile and sender/courier ownership on all delivery APIs.
2. Fix claim/accept race and ownership checks, including dedicated accept and generic status routes.
3. Implement GPS publication, delivery-location cache keys, and public token mapping.
4. Replace hardcoded frontend role inference with server-backed capability data.
5. Align status names and consolidate lifecycle API usage.
6. Add server validation for creation, GPS, proof, expiry, payout, weight, and coordinates.
7. Fix webhook filters and test behavior.
8. Add proof upload UI and complete dialog accessibility/error cleanup.
9. Fix tracking polling to update data rather than rerendering the page.
10. Add integration tests for authorization, state transitions, cache/tracking, and API envelope shapes.
