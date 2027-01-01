// APP_HOST_LIVE="1" only once app.muntru.me resolves (DNS + Worker custom domain/route).
// Until then muntru.me/app/mobile/ is served same-origin instead of redirecting to a dead host.
type Env = { APP_HOST_LIVE?: string };

const APP_SHELL = "/app/mobile/index.html";

function offlineShell(): Response {
  const html = "<!doctype html><html lang=\"es\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>MMT Companion</title><meta name=\"robots\" content=\"noindex\"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0c10;color:#e6e8eb;font:15px/1.5 system-ui,sans-serif}main{max-width:420px;padding:24px}a{color:#00e699}</style></head><body><main><h1 style=\"font-size:18px\">MMT Companion</h1><p>Servidor lento o en mantenimiento. Reintenta en unos segundos o abre la copia del nodo EU.</p><p lang=\"en\">Server slow or under maintenance. Retry in a few seconds or open the EU node copy.</p><p><a href=\"/\">Reintentar / Retry</a> · <a href=\"https://eu.muntru.me/app/mobile/\">eu.muntru.me/app/mobile/</a></p></main></body></html>";
  return new Response(html, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "15" } });
}

export default {
  async fetch(request: Request, env: Env = {}): Promise<Response> {
    const url = new URL(request.url);

    if (
      url.hostname === "muntru.me" &&
      url.pathname.startsWith("/app/mobile") &&
      env.APP_HOST_LIVE === "1" &&
      request.headers.get("x-mmt-origin-fetch") !== "1"
    ) {
      return Response.redirect("https://app.muntru.me/" + url.search, 301);
    }

    if (url.hostname === "app.muntru.me") {
      if (url.pathname === "/app/mobile" || url.pathname === "/app/mobile/") {
        return Response.redirect("https://app.muntru.me/" + url.search, 301);
      }

      const isRootHtml = url.pathname === "/" || url.pathname === "/index.html";
      const wantsHtml = isRootHtml || (request.headers.get("accept") || "").includes("text/html");
      const originPath = isRootHtml ? APP_SHELL : url.pathname;
      const target = new URL(originPath + url.search, "https://muntru.me");

      // Do not forward the original Host header ("app.muntru.me") to avoid redirect loops
      const upstreamHeaders = new Headers();
      upstreamHeaders.set("x-mmt-origin-fetch", "1");
      const accept = request.headers.get("accept");
      if (accept) upstreamHeaders.set("accept", accept);
      const acceptLang = request.headers.get("accept-language");
      if (acceptLang) upstreamHeaders.set("accept-language", acceptLang);
      if (isRootHtml) {
        upstreamHeaders.set("cache-control", "no-cache");
      }

      let resp: Response;
      try {
        resp = await fetch(target.toString(), {
          method: request.method,
          headers: upstreamHeaders,
          redirect: "follow",
          signal: AbortSignal.timeout(8000),
        });
        // Unknown page on app.muntru.me: serve the app shell instead of a 404.
        if (resp.status === 404 && wantsHtml && originPath !== APP_SHELL) {
          resp = await fetch(new URL(APP_SHELL, "https://muntru.me").toString(), {
            headers: upstreamHeaders,
            redirect: "follow",
            signal: AbortSignal.timeout(8000),
          });
        }
      } catch {
        if (wantsHtml) return offlineShell();
        return new Response("upstream timeout", { status: 504, headers: { "cache-control": "no-store" } });
      }
      if (wantsHtml && resp.status >= 500) return offlineShell();

      const outHeaders = new Headers(resp.headers);
      outHeaders.delete("x-frame-options");
      outHeaders.set("strict-transport-security", "max-age=31536000; includeSubDomains");
      outHeaders.set("x-content-type-options", "nosniff");
      outHeaders.set("referrer-policy", "strict-origin-when-cross-origin");
      const ct = (outHeaders.get("content-type") || "").toLowerCase();
      if (isRootHtml || ct.includes("text/html")) {
        outHeaders.set("cache-control", "no-cache, must-revalidate");
      }
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers: outHeaders,
      });
    }

    if (url.hostname === "docs.muntru.me") {
      const p = url.pathname;
      const isStaticAsset =
        p.startsWith("/_astro/") ||
        p.startsWith("/assets/") ||
        p.startsWith("/og/") ||
        p.startsWith("/data/") ||
        p.startsWith("/api/") ||
        p.startsWith("/docs") ||
        p.startsWith("/ai-docs") ||
        p.startsWith("/guides") ||
        p.startsWith("/discord") ||
        p.startsWith("/setups") ||
        p.startsWith("/calendar") ||
        p.startsWith("/overlay") ||
        p.startsWith("/endurance") ||
        p.startsWith("/join") ||
        p.startsWith("/chat") ||
        p.startsWith("/garage") ||
        p.startsWith("/skins") ||
        p.startsWith("/telemetry") ||
        p.startsWith("/legal") ||
        p.startsWith("/terms") ||
        p.startsWith("/privacy") ||
        /\.[a-z0-9]{2,5}$/i.test(p);

      let originPath = p;
      if (p === "/" || p === "/index.html") {
        originPath = "/docs/index.html";
      } else if (p === "/en" || p === "/en/" || p === "/en/index.html") {
        originPath = "/docs/en/index.html";
      } else if (!isStaticAsset) {
        originPath = `/docs${p.endsWith("/") ? p : `${p}/`}`;
      }

      const target = new URL(originPath + url.search, "https://muntru.me");
      const upstreamHeaders = new Headers();
      upstreamHeaders.set("x-mmt-origin-fetch", "1");
      const accept = request.headers.get("accept");
      if (accept) upstreamHeaders.set("accept", accept);
      const acceptLang = request.headers.get("accept-language");
      if (acceptLang) upstreamHeaders.set("accept-language", acceptLang);

      const resp = await fetch(target.toString(), {
        method: request.method,
        headers: upstreamHeaders,
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
      });

      const outHeaders = new Headers(resp.headers);
      outHeaders.delete("x-frame-options");
      outHeaders.set("strict-transport-security", "max-age=31536000; includeSubDomains");
      outHeaders.set("x-content-type-options", "nosniff");
      outHeaders.set("referrer-policy", "strict-origin-when-cross-origin");
      const ct = (outHeaders.get("content-type") || "").toLowerCase();
      if (ct.includes("text/html")) {
        outHeaders.set("cache-control", "public, max-age=0, must-revalidate");
      }
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers: outHeaders,
      });
    }

    if (url.hostname === "api.muntru.me") {
      if (url.pathname === "/" || url.pathname === "/index.html") {
        const target = new URL("/api/index.html" + url.search, "https://muntru.me");
        const upstreamHeaders = new Headers();
        upstreamHeaders.set("x-mmt-origin-fetch", "1");
        const resp = await fetch(target.toString(), {
          method: request.method,
          headers: upstreamHeaders,
          redirect: "follow",
          signal: AbortSignal.timeout(10000),
        });
        const outHeaders = new Headers(resp.headers);
        outHeaders.delete("x-frame-options");
        outHeaders.set("cache-control", "public, max-age=0, must-revalidate");
        return new Response(resp.body, {
          status: resp.status,
          statusText: resp.statusText,
          headers: outHeaders,
        });
      }
      return fetch(request);
    }

    return fetch(request);
  },
};
