export interface Env {
  ORIGIN: string;
}

export default {
  async fetch(request, env, ctx) {
    const targetBase = env.ORIGIN;
    const url = new URL(request.url);
    const targetUrl = targetBase + url.pathname + url.search;
    const incomingUrl = new URL(request.url);

	  const headers = new Headers(request.headers);
    headers.set("Host", incomingUrl.host);
    headers.set("X-Forwarded-Host", incomingUrl.host);
    headers.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", ""));

		if (isDeliveryApiPath(url.pathname)) {
			return new Response(null, { status: 404 });
		}

		headers.delete("Api-Key");
		headers.delete("Preview");

    const cookieHeader = headers.get("Cookie");

    if (cookieHeader) {
      const cookies = cookieHeader.split(";").map(c => c.trim());

      const allowedPrefixes = [
        "UMB_",
        "__Host-umb",
        ".AspNetCore.",
        "Umbraco"
      ];

      // Filter cookies
      const filteredCookies = cookies.filter(cookie => {
        const [name] = cookie.split("=");
        return allowedPrefixes.some(prefix => name.startsWith(prefix))
      });

      if (filteredCookies.length > 0) {
        headers.set("Cookie", filteredCookies.join("; "));
      } else {
        // Remove Cookie header entirely if nothing remains
        headers.delete("Cookie");
      } 
    }

    const proxyRequest = new Request(targetUrl.toString(), {
      method: request.method,
      headers,
      body: request.method !== "GET" && request.method !== "HEAD"
        ? request.body
        : undefined,
      redirect: "manual"
    });

	  const response:Response = await fetch(proxyRequest);

	  return response;
  }
} satisfies ExportedHandler<Env>;

const DELIVERY_API_PATH = "/umbraco/delivery/api";

// Compare the path as ASP.NET routes it: escapes decoded, dot segments resolved and case
// ignored. Repeated slashes are collapsed too, as a proxy in front of Umbraco may do that.
function isDeliveryApiPath(pathname: string): boolean {
	const path = resolveDotSegments(decodeAsciiEscapes(pathname).replace(/[\\/]+/g, "/")).toLowerCase();
	return path === DELIVERY_API_PATH || path.startsWith(`${DELIVERY_API_PATH}/`);
}

// Only ASCII escapes, so a malformed or multi-byte sequence cannot make decoding fail.
function decodeAsciiEscapes(path: string): string {
	return path.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function resolveDotSegments(path: string): string {
	const segments: string[] = [];
	for (const segment of path.split("/").slice(1)) {
		if (segment === "..") {
			segments.pop();
		} else if (segment !== ".") {
			segments.push(segment);
		}
	}
	return `/${segments.join("/")}`;
}
