import type { NextConfig } from "next";

/** Module landing paths → their first tab (mirrors src/config/modules.ts). */
const MODULE_DEFAULT_TABS: Record<string, string> = {
  "/double-entry": "entry",
  "/accrual": "entry",
  "/coa": "accounts",
  "/journals": "crj",
  "/cash": "transactions",
  "/receivables": "overview",
  "/payables": "overview",
  "/financial-reports": "list",
  "/setup": "funds",
};

const isDev = process.env.NODE_ENV !== "production";

/** Origin of NEXT_PUBLIC_API_BASE_URL when it is absolute (the default `/api/backend` is same-origin). */
function apiOrigin(): string | null {
  try {
    const raw = process.env.NEXT_PUBLIC_API_BASE_URL;
    return raw && /^https?:\/\//i.test(raw) ? new URL(raw).origin : null;
  } catch {
    return null;
  }
}

/**
 * Content-Security-Policy. Every script, style, font and image is served by this app (next/font
 * self-hosts the fonts), and the browser only calls this origin. Next.js inlines small bootstrap
 * scripts in statically rendered pages, so scripts need 'unsafe-inline' unless every page is made
 * dynamic for per-request nonces; the other directives (no plugins, no framing, no foreign forms,
 * no foreign connections) still apply. Dev mode adds what React Refresh needs.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${apiOrigin() ? ` ${apiOrigin()}` : ""}${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: csp },
  // Clickjacking: also covered by frame-ancestors, kept for older browsers.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  // Browsers ignore HSTS on plain HTTP, so this only takes effect once the site is served over HTTPS.
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  // Don't advertise the framework (X-Powered-By: Next.js).
  poweredByHeader: false,
  // Self-contained server bundle (.next/standalone) for the production Docker image.
  // Has no effect on `next dev`; `next start` still works but warns, use `node .next/standalone/server.js` instead.
  output: "standalone",
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  async redirects() {
    return Object.entries(MODULE_DEFAULT_TABS).map(([source, tab]) => ({
      source,
      destination: `${source}/${tab}`,
      permanent: false,
    }));
  },
};

export default nextConfig;
