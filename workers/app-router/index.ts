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
      const originPath =
        url.pathname === "/" || url.pathname === "/index.html"
          ? "/app/mobile/index.html"
          : url.pathname;
      const target = new URL(originPath + url.search, "https://muntru.me");

      // Do not forward the original Host header ("app.muntru.me") to avoid redirect loops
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
      });

      const outHeaders = new Headers(resp.headers);
      outHeaders.delete("x-frame-options");
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers: outHeaders,
      });
    }

    return fetch(request);
  },
};
