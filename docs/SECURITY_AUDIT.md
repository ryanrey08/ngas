# ngas-frontend security audit (2026-12-20)

Scope: everything in this repository (Next.js app, same-origin API proxy, Docker/CI config).
The backend (Laravel eNGAS API) was not changed; items it owns are listed at the end.

## What was already in good shape

- **Token handling.** The backend bearer token lives only in the httpOnly, SameSite=Lax
  `ngas_token` cookie (Secure over HTTPS), set and read by the server routes in
  `src/app/api/backend`. Browser JavaScript never sees it; nothing sensitive is in localStorage
  (only the sidebar preference and selected institution are persisted). Auth state is never
  persisted and is re-checked with `GET /auth/me` on every load.
- **CSRF.** Every proxy route requires same-origin `Sec-Fetch-Site`/`Origin` and the
  `X-Requested-With` header (forces a CORS preflight that is never approved).
- **Session handling.** A 401 from any request clears the cookie (proxy) and the Redux/RTK Query
  state, then sends the user to `/login?reason=expired`. Logout revokes the token on the backend
  and clears the cookie even if the backend is down. Protected routes are blocked by middleware
  (cookie present) and by `AuthGate` (backend-verified session) before anything renders.
- **Proxy hygiene.** Path segments are whitelisted, `..` is refused, the backend URL is
  server-only, upstream redirects are not followed, outgoing `X-Request-Id`/`X-Institution-Id`
  are validated, and network failures map to generic 503/504 messages.
- **XSS.** No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` anywhere; all
  API data is rendered as React text.
- **Secrets.** No credentials or keys in the code; `.env*` (except `.env.example`) is
  git-ignored and docker-ignored; only non-secret `NEXT_PUBLIC_*` values reach the bundle.
- **Container.** Non-root user, read-only root filesystem, npm removed from the runtime image.

## Findings and fixes

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Critical (dev tooling) | `cross-spawn` 7.0.6: command/argument injection on Windows (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f) | Lockfile update to 7.1.2 |
| 2 | High | `postcss` 8.4.31 bundled by `next` and 8.5.32: XSS via `</style>` in stringify output, source-map path traversal / file read (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849). `npm audit` only offered `next@16` (breaking) | `overrides.postcss: ^8.5.35` (same major), `next` 15.5.29 → 15.5.31 (patch) |
| 3 | Moderate (dev tooling) | `minimatch` (via `@typescript-eslint/*`): ReDoS and incorrect `escape()` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) | Lockfile update (`@typescript-eslint/*` 8.76.0, `minimatch` 11.0.19) |
| 4 | Medium | No security headers: no CSP, clickjacking protection, `nosniff`, referrer or permissions policy; `X-Powered-By: Next.js` advertised | `next.config.ts`: CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, HSTS (prod), `poweredByHeader: false` |
| 5 | Medium | Proxy relayed backend 5xx bodies verbatim: with `APP_DEBUG=true` a Laravel exception (stack trace, SQL, file paths) reaches the browser | `relay()` replaces any backend 5xx body with a generic problem+json, keeping only a validated request id |
| 6 | Low | Proxy passed upstream `Location` headers, which can disclose internal backend hosts | Only relative `Location` values are passed |
| 7 | Medium | Proxy buffered request bodies of any size (memory exhaustion on a 384 MB container) | 6 MB cap (`readBody`, 413), login body capped at 4 KB and must be `{ email: string, password: string }` |
| 8 | Medium | Open redirect after login: `?from=/\evil.com` passed the check (browsers read `/\` as `//`) | `isSafeInternalPath()` (rejects `//`, `\`, control characters, anything resolving off-origin), used by `safeRedirectPath` and `loginUrl` |
| 9 | Low | Notification `href` from the API was used as a link target unchecked | Only internal paths become links |
| 10 | Medium | CSV exports wrote cell text as-is: `=`, `+`, `-`, `@` values run as formulas in Excel (CSV injection) | `csvSafeCell()` prefixes such text with `'`; numbers and negative amounts unchanged |
| 11 | Medium | Restricted pages rendered (and fired their API calls) when opened by direct URL, e.g. `/users` without `users.view`; only the sidebar hid them | `PermissionGate` on every module page, `/users` and `/settings` shows "Access denied" |
| 12 | Low | Revised COA import accepted any file client-side | `.xlsx` extension/MIME, non-empty, ≤ 5 MB (the backend's own limits) checked before upload |
| 13 | Low | One-time temporary password of a new user stayed in component state and the RTK mutation cache after the modal closed | Cleared on close and right after display |
| 14 | Low | Signing out in one tab left other open tabs showing the user's data until their next request | Sign-out is broadcast (`BroadcastChannel`); other tabs clear state and return to login |

`react`/`react-dom` were also moved to the latest 19.1 patch (19.1.0 → 19.1.10) and
`eslint-config-next` to 15.5.31 to match `next`. No major upgrades; Tailwind stays pinned.

## Dependency audit

- Before: 9 vulnerabilities (1 critical, 1 high, 7 moderate).
- After: 0 vulnerabilities.

## Remaining items (backend / infrastructure — not changed here)

1. **Serve the app over HTTPS.** Production is `http://139.59.235.11:3001`: passwords and the
   session cookie cross the network in clear text, the cookie cannot be `Secure`, and HSTS is
   ignored. Put a domain on Caddy (automatic TLS); the app already switches to Secure cookies
   when `X-Forwarded-Proto: https`.
2. **Backend permissions for accounting modules.** The backend defines permissions only for
   user/role administration and reports, so the frontend lets every active user into the
   accounting modules. The backend must add and enforce module permissions; the frontend gates
   (`BACKEND_PERMISSION` in `src/config/navigation.ts`) can then map to them.
3. **`APP_DEBUG=false` in production** on the backend (the proxy now hides 5xx details, but
   direct backend access would not).
4. **Password reset.** No forgot/reset endpoints exist; the page tells users to contact an admin.
5. **Login throttling and token lifetime** are backend responsibilities (the app shows the
   backend's 429 `Retry-After`).
6. **CSP `script-src 'unsafe-inline'`.** Next.js inlines bootstrap scripts in statically rendered
   pages; removing it needs per-request nonces, i.e. dynamic rendering of every page. Other CSP
   directives still block foreign scripts, framing, plugins and foreign connections.
7. **Mock mode in production.** Builds default to `NEXT_PUBLIC_API_MODE=mock`, so modules
   without backend endpoints show sample data. Switch to `real` per module as endpoints arrive.
