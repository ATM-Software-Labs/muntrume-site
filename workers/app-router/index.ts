export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (
      url.hostname === "muntru.me" &&
      url.pathname.startsWith("/app/mobile") &&
      request.headers.get("x-mmt-origin-fetch") !== "1"
    ) {
      return Response.redirect("https://app.muntru.me/" + url.search, 301);
    }

    if (url.hostname === "app.muntru.me") {
      if (url.pathname === "/app/mobile" || url.pathname === "/app/mobile/") {
        return Response.redirect("https://app.muntru.me/" + url.search, 301);
      }

      const isRootHtml = url.pathname === "/" || url.pathname === "/index.html";
      const originPath = isRootHtml ? "/app/mobile/index.html" : url.pathname;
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

      const resp = await fetch(target.toString(), {
        method: request.method,
        headers: upstreamHeaders,
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
      });

      const outHeaders = new Headers(resp.headers);
      outHeaders.delete("x-frame-options");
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
