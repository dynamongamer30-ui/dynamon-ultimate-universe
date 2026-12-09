import { campaignProxy } from "./lib/campaignProxy.server";
import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { siteImageResponse } from "./lib/siteImages";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Strict-Transport-Security": "max-age=15552000",
  "Content-Security-Policy-Report-Only":
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data: blob: https:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com; connect-src 'self' https://dfxcpxzylyycrirtnkof.supabase.co wss://dfxcpxzylyycrirtnkof.supabase.co https://generator.dynamongamer30.workers.dev https://dg.dynamongamer30.workers.dev https://royal-void-v2.dynamongamer30.workers.dev https://challenges.cloudflare.com; frame-src 'self' https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com; media-src 'self' blob:; worker-src 'self' blob:",
};

function withSecurityHeaders(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  const pathname = new URL(request.url).pathname;
  if (pathname === "/unlock" || pathname.startsWith("/unlock/")) {
    // Enforce a dedicated policy for the token-bearing page. It blocks
    // third-party script execution even if a future shell change regresses.
    headers.set("Referrer-Policy", "no-referrer");
    headers.set(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob: https:; font-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' https://dfxcpxzylyycrirtnkof.supabase.co wss://dfxcpxzylyycrirtnkof.supabase.co; frame-src 'none'; media-src 'self' blob:; worker-src 'self' blob:",
    );
  }
  const privatePath =
    /^\/(?:admin(?:[-/]|$)|auth(?:\/|$)|profile(?:\/|$)|favorites(?:\/|$)|achievements(?:\/|$)|notifications(?:\/|$)|rewards(?:\/|$)|claim(?:\/|$)|phoenix-pass(?:\/|$)|api\/phoenix(?:\/|$)|unlock(?:\/|$)|generator(?:\/|$))/.test(
      new URL(request.url).pathname,
    );
  if (
    privatePath ||
    (/^\/[a-z0-9-]+\/[a-z0-9-]+$/.test(new URL(request.url).pathname) &&
      !/^\/(mods|links|api)\//.test(new URL(request.url).pathname)) ||
    response.status >= 400 ||
    request.headers.has("authorization") ||
    request.headers.has("cookie") ||
    headers.has("set-cookie")
  ) {
    headers.set("Cache-Control", "private, no-store");
    headers.set("CDN-Cache-Control", "no-store");
    headers.set("Cloudflare-CDN-Cache-Control", "no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);
      const legacy =
        url.pathname.match(/^\/phoenix-pass\/claim\/([a-z0-9-]+)$/) ||
        url.pathname.match(/^\/claim\/(tesla)$/);
      if (legacy)
        return withSecurityHeaders(
          new Response(null, {
            status: 308,
            headers: { Location: `/diwali-pass/${legacy[1]}`, "Cache-Control": "no-store" },
          }),
          request,
        );
      const campaign = await campaignProxy(request, (env ?? {}) as Record<string, unknown>);
      if (campaign) return withSecurityHeaders(campaign, request);
      const image = await siteImageResponse(request);
      if (image) return withSecurityHeaders(image, request);
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return withSecurityHeaders(await normalizeCatastrophicSsrResponse(response), request);
    } catch (error) {
      console.error(error);
      return withSecurityHeaders(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        request,
      );
    }
  },
};
