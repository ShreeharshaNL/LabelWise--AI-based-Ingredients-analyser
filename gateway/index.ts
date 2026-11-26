export default {
  async fetch(request: Request): Promise<Response> {
    const originalUrl = new URL(request.url);
    const targetUrl = new URL(request.url);
    targetUrl.hostname = "labelwise-eyh.pages.dev";
    targetUrl.protocol = "https:";
    targetUrl.port = "";

    const headers = new Headers(request.headers);
    headers.set("Host", "labelwise-eyh.pages.dev");
    headers.set("X-Forwarded-Host", originalUrl.hostname);
    headers.set("X-Forwarded-Proto", originalUrl.protocol.replace(":", ""));
    const clientIp = request.headers.get("cf-connecting-ip");
    if (clientIp) {
      headers.set("X-Forwarded-For", clientIp);
    }

    const init: RequestInit = {
      method: request.method,
      headers: headers,
      redirect: "manual",
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
      // @ts-ignore
      init.duplex = "half";
    }

    const response = await fetch(targetUrl.toString(), init);

    const responseHeaders = new Headers(response.headers);
    const location = responseHeaders.get("Location");
    if (location) {
      try {
        const locUrl = new URL(location, targetUrl);
        if (locUrl.hostname === "labelwise-eyh.pages.dev") {
          locUrl.hostname = originalUrl.hostname;
          locUrl.protocol = originalUrl.protocol;
          responseHeaders.set("Location", locUrl.toString());
        }
      } catch {
        // ignore
      }
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  },
};
