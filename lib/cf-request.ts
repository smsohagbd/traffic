import type { CloudflareRequestMeta } from "./types";

export function extractCloudflareRequestMeta(request: Request): CloudflareRequestMeta {
  const cf = ((request as unknown as { cf?: Record<string, any> }).cf ?? {}) as Record<string, any>;
  const headers = request.headers;

  const rawIp =
    headers.get("cf-connecting-ip") ||
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "127.0.0.1";

  const ipVersion = rawIp.includes(":") ? "IPv6" : rawIp.includes(".") ? "IPv4" : "unknown";

  const lat = cf.latitude !== undefined ? Number(cf.latitude) : null;
  const lon = cf.longitude !== undefined ? Number(cf.longitude) : null;
  const asn = cf.asn !== undefined ? Number(cf.asn) : null;
  const rtt = cf.clientTcpRtt !== undefined ? Number(cf.clientTcpRtt) : null;
  const botScore =
    cf.botManagement && typeof cf.botManagement.score === "number" ? cf.botManagement.score : null;

  return {
    ipAddress: rawIp,
    ipVersion,
    country: typeof cf.country === "string" ? cf.country : headers.get("cf-ipcountry") || null,
    region: typeof cf.region === "string" ? cf.region : null,
    regionCode: typeof cf.regionCode === "string" ? cf.regionCode : null,
    city: typeof cf.city === "string" ? cf.city : null,
    postalCode: typeof cf.postalCode === "string" ? cf.postalCode : null,
    continent: typeof cf.continent === "string" ? cf.continent : null,
    latitude: lat !== null && Number.isFinite(lat) ? lat : null,
    longitude: lon !== null && Number.isFinite(lon) ? lon : null,
    timezone: typeof cf.timezone === "string" ? cf.timezone : null,
    asn: asn !== null && Number.isFinite(asn) ? asn : null,
    asOrganization: typeof cf.asOrganization === "string" ? cf.asOrganization : null,
    colo: typeof cf.colo === "string" ? cf.colo : null,
    httpProtocol: typeof cf.httpProtocol === "string" ? cf.httpProtocol : null,
    tlsVersion: typeof cf.tlsVersion === "string" ? cf.tlsVersion : null,
    tlsCipher: typeof cf.tlsCipher === "string" ? cf.tlsCipher : null,
    clientTcpRtt: rtt !== null && Number.isFinite(rtt) ? rtt : null,
    botScore,
    verifiedBot: Boolean(cf.botManagement?.verifiedBot),
    corporateProxy: Boolean(cf.botManagement?.corporateProxy),
    isEUCountry: cf.isEUCountry === "1" || cf.isEUCountry === true,
    headers: {
      userAgent: headers.get("user-agent"),
      acceptLanguage: headers.get("accept-language"),
      acceptEncoding: headers.get("accept-encoding"),
      referer: headers.get("referer"),
      secChUa: headers.get("sec-ch-ua"),
      secChUaPlatform: headers.get("sec-ch-ua-platform"),
      secChUaMobile: headers.get("sec-ch-ua-mobile"),
      secChUaModel: headers.get("sec-ch-ua-model"),
      secFetchSite: headers.get("sec-fetch-site"),
      secFetchMode: headers.get("sec-fetch-mode"),
      secFetchDest: headers.get("sec-fetch-dest"),
      xRequestedWith: headers.get("x-requested-with"),
      dnt: headers.get("dnt"),
    },
  };
}
