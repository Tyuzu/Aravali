# Project Audit Summary

## Overall status

The project builds and core checks pass, but there are important security, maintainability, and test-coverage risks.

## Passing checks

- Go tests: passed across the repository.
- `go vet Dhinchak.`: passed.
- Frontend typecheck: passed.
- Frontend unit tests: 17/17 passed.
- Frontend production build: passed.
- Frontend project structure check: passed.
- Production npm dependencies: 0 vulnerabilities.
- Git working tree: unchanged and clean after auditing.

## Critical findings

### 1. Exposed local credentials

.env contains real-looking:

- Stripe key
- JWT and refresh secrets
- SMTP password
- PostgreSQL password
- Ticket HMAC secret
- Spotify token

The file is ignored and not currently tracked, but it must be treated as compromised if it has existed in developer workstations or backups.

**Actions:**

- Rotate every credential immediately.
- Remove secrets from the local file and use managed environment variables.
- Add secret scanning to CI.
- Audit shell history and backups if this file was shared.

## High findings

### 2. Very low backend test coverage

Most backend packages have 0–5% statement coverage. Critical areas including authentication, payments, chat, routes, file management, and workers have no meaningful tests.

**Priority:**

- Add payment and webhook tests.
- Add authentication/refresh/authorization tests.
- Add route and middleware integration tests.
- Test file upload and SSRF-sensitive proxy behavior.

### 3. Two divergent backend entrypoints

The repository has both:

- main.go
- main.go

They contain different server and middleware configuration. This creates deployment ambiguity and configuration drift.

Standardize on one entrypoint and remove or clearly mark the other.

## Medium findings

### 8. Logging quality and sensitive data risk

Backend logging uses many direct `log.Printf`/`log.Println` calls. Some log identifiers, request data, update payloads, and file metadata.

Recommendation:

- Standardize on Zap logger.
- Remove debug output.
- Do not log credentials, passwords, cookies, authorization headers, OTPs, or raw payment payloads.
- Add structured fields rather than interpolated strings.

### 9. Message queue infrastructure appears disabled

infra.go contains the NATS/JetStream initialization implementation commented out, causing `app.MQ` to remain nil.

If MQ and background event processing are required in production, restore and test the implementation.

### 10. Frontend build fragmentation

The production build generated 102 chunks with 186 initial chunks before merging.

This can impact caching and initial load performance. Investigate route-based chunk boundaries and remove dynamic imports that duplicate static imports of the i18n module.

## Security-positive observations

- Frontend HTML and SVG sanitization is implemented.
- Password, JWT, and payment secrets are mostly environment-driven.
- Stripe webhooks use signature verification.
- CORS allowlists are environment configured.
- Server includes request, read-header, write, and idle timeouts.
- Production dependencies passed npm audit.
- Repository has a Content Security Policy configuration.

## Recommended immediate order

1. Rotate and remove exposed credentials.
2. Standardize the backend entrypoint.
3. Restore or explicitly remove NATS/MQ functionality.
4. Add authentication, payment, webhook, and route integration tests.
5. Run `gofmt` and Prettier across the source trees.
6. Add formatting, lint, test, and secret-scanning checks to CI.