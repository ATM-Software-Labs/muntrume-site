/**
 * Client IP for guest rate limiting. X-Forwarded-For is client-controllable, so only the entry
 * appended by our own trusted proxy chain is used: with N trusted hops the client IP is the
 * N-th entry from the right. cf-connecting-ip is used only when explicitly trusted.
 */
export interface ClientIpOptions {
  trustedProxyHops: number;
  trustCfConnectingIp: boolean;
}

const IP_RE = /^[0-9a-fA-F:.]{2,45}$/;

export function getClientIp(headers: Headers, opts: ClientIpOptions): string {
  if (opts.trustCfConnectingIp) {
    const cf = headers.get("cf-connecting-ip")?.trim();
    if (cf && IP_RE.test(cf)) return cf;
  }
  if (opts.trustedProxyHops > 0) {
    const xff = headers.get("x-forwarded-for");
    if (xff) {
      const list = xff.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
      const candidate = list[list.length - opts.trustedProxyHops];
      if (candidate && IP_RE.test(candidate)) return candidate;
    }
    const real = headers.get("x-real-ip")?.trim();
    if (real && IP_RE.test(real)) return real;
  }
  return "unknown";
}
