import type {
  AnomalyFlag,
  ClientFingerprintPayload,
  CloudflareRequestMeta,
  IpIntelResult,
  TimezoneAnalysis,
  TrustAssessment,
  VerdictType,
} from "./types";

const SOFTWARE_GPU_PATTERNS = [
  /swiftshader/i,
  /llvmpipe/i,
  /softpipe/i,
  /mesa\s*(offscreen|dri|software)/i,
  /virtualbox/i,
  /vmware/i,
  /qemu/i,
  /apple\s*software\s*renderer/i,
  /parallels/i,
  /google\s*swiftshader/i,
  /angle\s*\(.*swiftshader/i,
];

const MILD_SOFTWARE_GPU_PATTERNS = [/microsoft\s*basic\s*render/i];

function isPublicValidIp(ip: string): boolean {
  const s = ip.trim();
  if (!s || s.endsWith(".local")) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) {
    const parts = s.split(".").map(Number);
    if (parts.some((n) => n < 0 || n > 255)) return false;
    if (s.startsWith("10.") || s.startsWith("192.168.") || s.startsWith("127.") || s.startsWith("169.254.") || s === "0.0.0.0") {
      return false;
    }
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return false;
    return true;
  }
  if (s.includes(":") && !s.startsWith(":") && /^[0-9a-fA-F:]+$/.test(s) && s.split(":").length >= 3) {
    const low = s.toLowerCase();
    return !(low === "::1" || low.startsWith("fe80:") || low.startsWith("fc") || low.startsWith("fd"));
  }
  return false;
}

export function analyzeWebRtcLeak(
  httpIp: string | null | undefined,
  webrtcIps: string[]
): { mismatchedIps: string[]; sameSubnetIps: string[] } {
  const publicIps = webrtcIps.filter(isPublicValidIp);
  if (!httpIp || publicIps.length === 0) {
    return { mismatchedIps: [], sameSubnetIps: [] };
  }
  const httpParts = /^\d{1,3}(\.\d{1,3}){3}$/.test(httpIp) ? httpIp.split(".") : null;
  const mismatchedIps: string[] = [];
  const sameSubnetIps: string[] = [];

  for (const ip of publicIps) {
    if (ip === httpIp) continue;
    const ipParts = /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ? ip.split(".") : null;
    if (
      httpParts &&
      ipParts &&
      httpParts[0] === ipParts[0] &&
      httpParts[1] === ipParts[1] &&
      httpParts[2] === ipParts[2]
    ) {
      sameSubnetIps.push(ip);
    } else {
      mismatchedIps.push(ip);
    }
  }
  return { mismatchedIps, sameSubnetIps };
}

const BOT_UA_PATTERNS = [
  /headlesschrome/i,
  /phantomjs/i,
  /selenium/i,
  /webdriver/i,
  /puppeteer/i,
  /playwright/i,
  /nightmare/i,
  /curl\//i,
  /wget\//i,
  /python-requests/i,
  /httpx/i,
  /aiohttp/i,
  /go-http-client/i,
  /scrapy/i,
  /bot\b/i,
  /crawler/i,
  /spider/i,
  /slurp/i,
  /lighthouse/i,
  /gtmetrix/i,
  /pingdom/i,
  /ahrefs/i,
  /semrush/i,
];

export function parseUserAgent(ua: string | null | undefined): TrustAssessment["parsedUa"] {
  const s = ua ?? "";
  if (!s) {
    return { browserName: "Unknown", browserVersion: "", osName: "Unknown", osVersion: "", deviceType: "unknown" };
  }

  let browserName = "Unknown";
  let browserVersion = "";
  if (/EdgA?\/([\d.]+)/.test(s)) {
    browserName = "Edge";
    browserVersion = s.match(/EdgA?\/([\d.]+)/)?.[1] ?? "";
  } else if (/OPR\/([\d.]+)/.test(s) || /Opera\/([\d.]+)/.test(s)) {
    browserName = "Opera";
    browserVersion = (s.match(/OPR\/([\d.]+)/) || s.match(/Opera\/([\d.]+)/))?.[1] ?? "";
  } else if (/SamsungBrowser\/([\d.]+)/.test(s)) {
    browserName = "Samsung Internet";
    browserVersion = s.match(/SamsungBrowser\/([\d.]+)/)?.[1] ?? "";
  } else if (/Firefox\/([\d.]+)/.test(s) || /FxiOS\/([\d.]+)/.test(s)) {
    browserName = "Firefox";
    browserVersion = (s.match(/Firefox\/([\d.]+)/) || s.match(/FxiOS\/([\d.]+)/))?.[1] ?? "";
  } else if (/CriOS\/([\d.]+)/.test(s)) {
    browserName = "Chrome (iOS)";
    browserVersion = s.match(/CriOS\/([\d.]+)/)?.[1] ?? "";
  } else if (/HeadlessChrome\/([\d.]+)/.test(s)) {
    browserName = "Headless Chrome";
    browserVersion = s.match(/HeadlessChrome\/([\d.]+)/)?.[1] ?? "";
  } else if (/Chrome\/([\d.]+)/.test(s)) {
    browserName = "Chrome";
    browserVersion = s.match(/Chrome\/([\d.]+)/)?.[1] ?? "";
  } else if (/Version\/([\d.]+).*Safari/.test(s) || /Safari\/([\d.]+)/.test(s)) {
    browserName = "Safari";
    browserVersion = (s.match(/Version\/([\d.]+)/) || s.match(/Safari\/([\d.]+)/))?.[1] ?? "";
  } else if (BOT_UA_PATTERNS.some((p) => p.test(s))) {
    browserName = "Bot / Script";
  }

  let osName = "Unknown";
  let osVersion = "";
  if (/Windows NT ([\d.]+)/.test(s)) {
    osName = "Windows";
    const nt = s.match(/Windows NT ([\d.]+)/)?.[1];
    osVersion = nt === "10.0" ? "10/11" : nt ?? "";
  } else if (/Android ([\d.]+)/.test(s)) {
    osName = "Android";
    osVersion = s.match(/Android ([\d.]+)/)?.[1] ?? "";
  } else if (/iPhone OS ([\d_]+)/.test(s) || /iPad; CPU OS ([\d_]+)/.test(s)) {
    osName = "iOS";
    osVersion = ((s.match(/iPhone OS ([\d_]+)/) || s.match(/iPad; CPU OS ([\d_]+)/))?.[1] ?? "").replaceAll("_", ".");
  } else if (/Mac OS X ([\d_]+)/.test(s)) {
    osName = "macOS";
    osVersion = (s.match(/Mac OS X ([\d_]+)/)?.[1] ?? "").replaceAll("_", ".");
  } else if (/CrOS/.test(s)) {
    osName = "ChromeOS";
  } else if (/Linux/.test(s)) {
    osName = "Linux";
  }

  let deviceType: TrustAssessment["parsedUa"]["deviceType"] = "desktop";
  if (BOT_UA_PATTERNS.some((p) => p.test(s))) deviceType = "bot";
  else if (/iPad|Tablet|PlayBook|Silk/i.test(s) || (/Android/i.test(s) && !/Mobile/i.test(s))) deviceType = "tablet";
  else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry/i.test(s)) deviceType = "mobile";
  else if (osName === "Unknown" && browserName === "Unknown") deviceType = "unknown";

  return { browserName, browserVersion, osName, osVersion, deviceType };
}

export function evaluateTrafficTrust(params: {
  cfMeta: CloudflareRequestMeta;
  ipIntel: IpIntelResult;
  tzAnalysis: TimezoneAnalysis;
  languageCountryMatch: boolean | null;
  client: ClientFingerprintPayload | null;
  jsExecuted: boolean;
  repeatFingerprintCount?: number;
}): TrustAssessment {
  const { cfMeta, ipIntel, tzAnalysis, languageCountryMatch, client, jsExecuted, repeatFingerprintCount = 0 } = params;
  const ua = client?.navigator?.userAgent || cfMeta.headers.userAgent || "";
  const parsedUa = parseUserAgent(ua);
  const flags: AnomalyFlag[] = [];

  let networkScore = 100;
  let timezoneScore = 100;
  let deviceScore = 100;
  let fingerprintScore = 100;
  let behaviorScore = 100;

  const addFlag = (flag: AnomalyFlag) => {
    flags.push(flag);
    if (flag.category === "network") networkScore = Math.max(0, networkScore - flag.penalty);
    else if (flag.category === "timezone") timezoneScore = Math.max(0, timezoneScore - flag.penalty);
    else if (flag.category === "device") deviceScore = Math.max(0, deviceScore - flag.penalty);
    else if (flag.category === "browser") deviceScore = Math.max(0, deviceScore - flag.penalty);
    else if (flag.category === "fingerprint") fingerprintScore = Math.max(0, fingerprintScore - flag.penalty);
    else if (flag.category === "behavior") behaviorScore = Math.max(0, behaviorScore - flag.penalty);
  };

  // 1. NETWORK & IP INTELLIGENCE CHECKS
  if (ipIntel.isTor) {
    addFlag({
      code: "TOR_EXIT_NODE",
      category: "network",
      severity: "high",
      title: "Tor Exit Node IP",
      detail: "Visitor IP is a known Tor exit node.",
      penalty: 65,
    });
  } else if (ipIntel.isVpn) {
    addFlag({
      code: "VPN_IP",
      category: "network",
      severity: "high",
      title: "Commercial VPN / Tunnel IP",
      detail: `IP classified as VPN (${ipIntel.providerName || ipIntel.asOrg || "Unknown provider"}).`,
      penalty: 42,
    });
  } else if (ipIntel.isProxy) {
    addFlag({
      code: "PROXY_IP",
      category: "network",
      severity: "high",
      title: "Proxy Server IP",
      detail: `IP flagged as open/HTTP/SOCKS proxy (${ipIntel.providerName || "Unknown"}).`,
      penalty: 50,
    });
  } else if (ipIntel.isDatacenter) {
    addFlag({
      code: "DATACENTER_IP",
      category: "network",
      severity: "high",
      title: "Datacenter / Hosting IP",
      detail: `Traffic originates from cloud/VPS/datacenter ASN${cfMeta.asn ? ` AS${cfMeta.asn}` : ""} (${ipIntel.providerName || cfMeta.asOrganization || "Hosting"}).`,
      penalty: 48,
    });
  }

  if (ipIntel.isCrawler || cfMeta.verifiedBot) {
    addFlag({
      code: "CRAWLER_BOT_IP",
      category: "network",
      severity: "high",
      title: "Known Crawler / Bot Network",
      detail: cfMeta.verifiedBot ? "Cloudflare verified bot signature." : "IP identified as automated crawler.",
      penalty: 70,
    });
  }

  if (cfMeta.botScore !== null && cfMeta.botScore < 30) {
    addFlag({
      code: "CF_LOW_BOT_SCORE",
      category: "network",
      severity: "high",
      title: `Cloudflare Bot Score: ${cfMeta.botScore}/99`,
      detail: "Cloudflare edge bot management flagged this request as likely automated.",
      penalty: 40,
    });
  }

  if (cfMeta.clientTcpRtt !== null && cfMeta.clientTcpRtt > 450) {
    addFlag({
      code: "HIGH_TCP_RTT",
      category: "network",
      severity: "low",
      title: `High TCP RTT (${cfMeta.clientTcpRtt} ms)`,
      detail: "Elevated handshake latency to nearest Cloudflare edge can indicate tunneling/proxy hops.",
      penalty: 10,
    });
  }

  // WebRTC Public IP leak check
  const { mismatchedIps, sameSubnetIps } = analyzeWebRtcLeak(
    cfMeta.ipAddress,
    client?.network?.webrtcIps ?? []
  );
  if (mismatchedIps.length > 0) {
    addFlag({
      code: "WEBRTC_IP_MISMATCH",
      category: "network",
      severity: "high",
      title: "WebRTC IP Leak Mismatch",
      detail: `HTTP IP is ${cfMeta.ipAddress} while WebRTC exposed ${mismatchedIps.join(", ")} — strong proxy/VPN indicator.`,
      penalty: 35,
    });
  } else if (sameSubnetIps.length > 0) {
    addFlag({
      code: "WEBRTC_CGNAT_SAMESUBNET",
      category: "network",
      severity: "info",
      title: "WebRTC Same-Subnet ISP NAT",
      detail: `HTTP IP ${cfMeta.ipAddress} and WebRTC IP ${sameSubnetIps.join(", ")} share the same /24 ISP block (normal residential CGNAT).`,
      penalty: 0,
    });
  }

  // 2. TIMEZONE & LOCALE CONSISTENCY
  if (tzAnalysis.ianaOffsetValid === false) {
    addFlag({
      code: "TIMEZONE_API_SPOOFED",
      category: "timezone",
      severity: "high",
      title: "Internal Timezone API Tampering",
      detail: `Intl timezone (${tzAnalysis.browserTimezone}) conflicts with Date.getTimezoneOffset() (${tzAnalysis.browserCalculatedOffsetMinutes}m vs ${tzAnalysis.browserOffsetMinutes}m).`,
      penalty: 55,
    });
  }

  if (tzAnalysis.status === "mismatch") {
    const absDiff = tzAnalysis.diffMinutes ?? 0;
    const mobileTimezoneDifference = parsedUa.deviceType === "mobile" || parsedUa.deviceType === "tablet";
    addFlag({
      code: "IP_BROWSER_TZ_MISMATCH",
      category: "timezone",
      // Mobile browsers and traffic networks commonly run with UTC or a manually
      // selected timezone. Keep this useful as telemetry without rejecting mobile
      // visitors solely because their clock zone differs from the IP geolocation.
      severity: mobileTimezoneDifference ? "low" : absDiff >= 120 ? "high" : "medium",
      title: mobileTimezoneDifference
        ? "Mobile Timezone Diff (Soft Signal)"
        : "IP vs Browser Timezone Mismatch",
      detail: mobileTimezoneDifference
        ? `${tzAnalysis.explanation} Mobile timezone differences are treated as a soft signal unless corroborated by stronger automation or network evidence.`
        : tzAnalysis.explanation,
      penalty: mobileTimezoneDifference ? 8 : absDiff >= 120 ? 45 : 25,
    });
  } else if (tzAnalysis.status === "offset_match") {
    addFlag({
      code: "IP_BROWSER_TZ_ALIAS_DIFF",
      category: "timezone",
      severity: "info",
      title: "Timezone Offset Matches (Different City Zone)",
      detail: tzAnalysis.explanation,
      penalty: 0,
    });
  }

  if (languageCountryMatch === false) {
    addFlag({
      code: "LANGUAGE_GEO_MISMATCH",
      category: "timezone",
      severity: "low",
      title: "Browser Language vs IP Country Mismatch",
      detail: `Browser languages (${client?.navigator.languages.slice(0, 3).join(", ")}) are uncommon for IP country ${cfMeta.country}.`,
      penalty: 8,
    });
  }

  // 3. NO-JS / BOT EXECUTION CHECKS
  if (!jsExecuted || !client) {
    addFlag({
      code: "NO_JS_EXECUTION",
      category: "behavior",
      severity: "high",
      title: "JavaScript Not Executed",
      detail: "Visitor hit page or noscript fallback without executing browser fingerprint JavaScript.",
      penalty: 75,
    });
  }

  if (BOT_UA_PATTERNS.some((p) => p.test(ua))) {
    addFlag({
      code: "BOT_USER_AGENT",
      category: "browser",
      severity: "high",
      title: "Automated / Headless User-Agent",
      detail: `User-Agent matches known automation or bot pattern: "${ua.slice(0, 120)}".`,
      penalty: 70,
    });
  }

  if (client) {
    // 4. HEADLESS / AUTOMATION / BROWSER TAMPERING
    if (client.navigator.webdriver) {
      addFlag({
        code: "NAVIGATOR_WEBDRIVER",
        category: "browser",
        severity: "high",
        title: "navigator.webdriver = true",
        detail: "Browser explicitly reports WebDriver/Selenium/Playwright automation control.",
        penalty: 80,
      });
    }

    if (client.automation.headlessIndicators.length > 0) {
      const strong = client.automation.headlessIndicators.some((s) =>
        /webdriver|selenium|playwright|__pw|puppeteer|phantom|nightmare|callphantom|headlesschrome|cdc_|domautomation/i.test(s)
      );
      const iosLike = parsedUa.osName === "iOS" || parsedUa.osName === "Android";
      if (strong || !iosLike) {
        addFlag({
          code: "HEADLESS_ARTIFACTS",
          category: "browser",
          severity: strong ? "high" : "medium",
          title: strong ? "Automation / Headless Artifacts Detected" : "Suspicious Browser Artifacts Detected",
          detail: `Detected signals: ${client.automation.headlessIndicators.join(", ")}`,
          penalty: strong ? 65 : 25,
        });
      }
    }

    if (client.automation.tamperedFunctions.length > 0) {
      addFlag({
        code: "TAMPERED_NATIVE_PROTOTYPES",
        category: "browser",
        severity: "high",
        title: "Patched / Spoofed Native Browser APIs",
        detail: `Anti-detect or stealth script tampering detected on: ${client.automation.tamperedFunctions.join(", ")}`,
        penalty: 50,
      });
    }

    const isHiddenPopunder =
      client.behavior.visibilityState === "hidden" || !client.behavior.wasFocused;
    const isZeroViewport =
      client.screen.innerWidth === 0 || client.screen.innerHeight === 0;
    if (
      (client.screen.outerWidth === 0 || client.screen.outerHeight === 0) &&
      !isHiddenPopunder &&
      (parsedUa.deviceType === "desktop" || isZeroViewport)
    ) {
      addFlag({
        code: "ZERO_OUTER_WINDOW",
        category: "browser",
        severity: "high",
        title: "Zero Window Outer Dimensions",
        detail: `outerWidth=${client.screen.outerWidth}, outerHeight=${client.screen.outerHeight} (classic headless browser artifact).`,
        penalty: 55,
      });
    }

    const maxScreenDim = Math.max(client.screen.width, client.screen.height);
    const maxAvailFitsRotated =
      client.screen.availWidth <= maxScreenDim &&
      client.screen.availHeight <= maxScreenDim &&
      client.screen.availWidth * client.screen.availHeight <=
        client.screen.width * client.screen.height;
    if (
      (client.screen.availWidth > client.screen.width || client.screen.availHeight > client.screen.height) &&
      !(parsedUa.deviceType !== "desktop" && maxAvailFitsRotated)
    ) {
      addFlag({
        code: "INVALID_SCREEN_GEOMETRY",
        category: "device",
        severity: "medium",
        title: "Impossible Screen Geometry",
        detail: `avail (${client.screen.availWidth}x${client.screen.availHeight}) exceeds physical screen (${client.screen.width}x${client.screen.height}).`,
        penalty: 30,
      });
    }

    // Check Notification vs Permissions API headless trap (ignore Safari/iOS where Notifications or Permissions behave differently)
    if (
      parsedUa.osName !== "iOS" &&
      client.automation.notificationPermission === "denied" &&
      client.automation.permissionsQueryState === "prompt"
    ) {
      addFlag({
        code: "PERMISSIONS_MISMATCH_TRAP",
        category: "browser",
        severity: "high",
        title: "Notification vs Permissions Headless Mismatch",
        detail: "Notification.permission is 'denied' while permissions.query returns 'prompt' (classic headless Chrome signature).",
        penalty: 45,
      });
    }

    // UA vs Client Hints (navigator.userAgentData) mismatch
    const uad = client.navigator.userAgentData;
    if (uad) {
      if (Array.isArray(uad.brands)) {
        const headlessBrand = uad.brands.find((b) => /headless/i.test(b.brand));
        if (headlessBrand) {
          addFlag({
            code: "HEADLESS_CH_BRAND",
            category: "browser",
            severity: "high",
            title: "Headless Brand in Client Hints",
            detail: `navigator.userAgentData.brands contains "${headlessBrand.brand}".`,
            penalty: 70,
          });
        }
        const uaChromeMatch = ua.match(/(?:Chrome|EdgA?|CriOS)\/(\d+)/);
        const chBrand = uad.brands.find((b) => /^(Google Chrome|Microsoft Edge|Chromium)$/i.test(b.brand));
        if (uaChromeMatch && chBrand && chBrand.version) {
          const uaMajor = Number(uaChromeMatch[1]);
          const chMajor = Number(chBrand.version);
          if (Number.isFinite(uaMajor) && Number.isFinite(chMajor) && Math.abs(uaMajor - chMajor) >= 2) {
            addFlag({
              code: "UA_CH_VERSION_MISMATCH",
              category: "browser",
              severity: "high",
              title: "User-Agent vs Client Hints Version Mismatch",
              detail: `User-Agent claims v${uaMajor} while ${chBrand.brand} Client Hints reports v${chMajor} (UA spoofing).`,
              penalty: 45,
            });
          }
        }
      }
      if (uad.platform) {
        const chPlat = uad.platform.toLowerCase();
        if (
          (parsedUa.osName === "Windows" && !chPlat.includes("windows")) ||
          (parsedUa.osName === "Android" && !chPlat.includes("android")) ||
          (parsedUa.osName === "macOS" && !chPlat.includes("mac"))
        ) {
          addFlag({
            code: "UA_CLIENT_HINTS_PLATFORM_MISMATCH",
            category: "browser",
            severity: "high",
            title: "User-Agent vs Client Hints OS Mismatch",
            detail: `UA claims ${parsedUa.osName} while navigator.userAgentData.platform reports "${uad.platform}".`,
            penalty: 55,
          });
        }
      }
      if (uad.mobile !== null) {
        const uaSaysMobile = parsedUa.deviceType === "mobile";
        if (uaSaysMobile !== uad.mobile && parsedUa.deviceType !== "tablet") {
          addFlag({
            code: "UA_MOBILE_CH_MISMATCH",
            category: "browser",
            severity: "medium",
            title: "Mobile Flag Mismatch (UA vs Client Hints)",
            detail: `UA deviceType=${parsedUa.deviceType} while userAgentData.mobile=${uad.mobile}.`,
            penalty: 30,
          });
        }
      }
    }

    if (
      client.navigator.deviceMemory !== null &&
      ![0.25, 0.5, 1, 2, 4, 8, 16, 32, 64].includes(client.navigator.deviceMemory)
    ) {
      addFlag({
        code: "INVALID_DEVICE_MEMORY",
        category: "device",
        severity: "high",
        title: "Non-Standard Spoofed deviceMemory Value",
        detail: `navigator.deviceMemory=${client.navigator.deviceMemory} is not a standard power-of-two Chrome bucket.`,
        penalty: 50,
      });
    }

    if (client.automation.cdpAttached) {
      addFlag({
        code: "CDP_OR_DEVTOOLS_ATTACHED",
        category: "browser",
        severity: "low",
        title: "CDP / DevTools Runtime Attached",
        detail: "Console Error.stack serialization triggered (active Chrome DevTools Protocol RPA or open DevTools).",
        penalty: 12,
      });
    }

    // Visible telemetry for iframe/parent webdriver mismatch. Standalone it is NOT definitive
    // bot proof (real iOS Safari can report webdriver differently between same-origin frames),
    // so it no longer hard-caps the score by itself — it only adds a medium penalty and shows
    // up on the dashboard. It still corroborates weak headless indicators in hasDefinitiveBot.
    if (client.automation.iframeContentWindowMismatch) {
      addFlag({
        code: "IFRAME_WEBDRIVER_MISMATCH",
        category: "browser",
        severity: "medium",
        title: "Iframe / Parent webdriver Mismatch",
        detail: "navigator.webdriver differs between the page and a same-origin iframe (incomplete automation spoof or browser quirk).",
        penalty: 20,
      });
    }

    // Mobile UA touch & pointer sanity check
    if (parsedUa.deviceType === "mobile") {
      if (client.navigator.maxTouchPoints === 0 && !client.screen.pointerCoarse) {
        addFlag({
          code: "MOBILE_NO_TOUCH",
          category: "device",
          severity: "high",
          title: "Mobile UA Without Touch Hardware",
          detail: "User-Agent claims mobile device, yet maxTouchPoints=0 and pointer is not coarse (likely desktop emulator/spoof).",
          penalty: 45,
        });
      }
      if (client.navigator.platform && /win32|linux x86_64|macintel/i.test(client.navigator.platform)) {
        addFlag({
          code: "MOBILE_DESKTOP_PLATFORM",
          category: "device",
          severity: "high",
          title: "Mobile UA Running on Desktop Platform",
          detail: `Mobile UA paired with navigator.platform="${client.navigator.platform}".`,
          penalty: 50,
        });
      }
    }

    // Android WebView / In-App Browser detection (very relevant for PopAds traffic quality)
    if (client.automation.isWebView || Boolean(cfMeta.headers.xRequestedWith)) {
      addFlag({
        code: "IN_APP_WEBVIEW",
        category: "browser",
        severity: "info",
        title: "In-App WebView Traffic",
        detail: `Traffic originated inside an embedded app WebView (${cfMeta.headers.xRequestedWith || client.automation.webViewHints.join(", ") || "WebView"}).`,
        penalty: 6,
      });
    }

    // 5. HARDWARE, GRAPHICS & FINGERPRINT INTEGRITY
    const renderer = client.graphics.webglUnmaskedRenderer || client.graphics.webglRenderer || "";
    if (renderer && SOFTWARE_GPU_PATTERNS.some((p) => p.test(renderer))) {
      addFlag({
        code: "SOFTWARE_VM_GPU",
        category: "device",
        severity: "high",
        title: "Software / Virtual Machine GPU Renderer",
        detail: `WebGL reports "${renderer}" (typical of headless servers, cloud VMs, or emulators).`,
        penalty: 55,
      });
    } else if (renderer && MILD_SOFTWARE_GPU_PATTERNS.some((p) => p.test(renderer))) {
      // "Microsoft Basic Render Driver" is extremely common on REAL Windows desktops when
      // Chrome hardware acceleration is off (battery saver, driver glitch) or over RDP/VM.
      // On its own it must NOT push a real PC toward a bot verdict, so this is an info-level
      // signal (no meaningful penalty) that still lets other genuine bot checks fire.
      addFlag({
        code: "BASIC_RENDER_DRIVER_GPU",
        category: "device",
        severity: "info",
        title: "Basic Software GPU (Hardware Acceleration Off or RDP/VM)",
        detail: `WebGL reports "${renderer}" - common when Chrome graphics acceleration is disabled or inside Windows VMs/RDP.`,
        penalty: 5,
      });
    } else if (!client.graphics.webglHash && parsedUa.deviceType !== "bot") {
      addFlag({
        code: "NO_WEBGL_CONTEXT",
        category: "fingerprint",
        severity: "medium",
        title: "WebGL Unavailable",
        detail: "Browser failed to initialize WebGL context.",
        penalty: 20,
      });
    }

    // GPU vs OS plausibility checks (catches anti-detect profiles faking another OS)
    if (renderer) {
      if (parsedUa.osName === "iOS" && /(nvidia|geforce|radeon|amd|intel|swiftshader|llvmpipe|adreno|mali|direct3d|d3d11)/i.test(renderer)) {
        addFlag({
          code: "IOS_IMPOSSIBLE_GPU",
          category: "device",
          severity: "high",
          title: "Spoofed iOS Device (Non-Apple GPU)",
          detail: `User-Agent claims iOS while GPU reports "${renderer}".`,
          penalty: 65,
        });
      }
      if (parsedUa.osName !== "Windows" && /(direct3d|d3d11|d3d9)/i.test(renderer)) {
        addFlag({
          code: "OS_GPU_API_MISMATCH",
          category: "device",
          severity: "high",
          title: "Windows Direct3D GPU on Non-Windows OS",
          detail: `User-Agent claims ${parsedUa.osName} while WebGL uses Windows Direct3D ("${renderer}").`,
          penalty: 65,
        });
      }
      if (
        (parsedUa.osName === "Windows" || parsedUa.osName === "Android" || parsedUa.osName === "Linux") &&
        /apple\s*(m\d|gpu)/i.test(renderer)
      ) {
        addFlag({
          code: "WINDOWS_APPLE_GPU",
          category: "device",
          severity: "high",
          title: "Apple GPU Reported on Non-Apple OS",
          detail: `User-Agent claims ${parsedUa.osName} while GPU reports "${renderer}".`,
          penalty: 65,
        });
      }
    }

    // OS vs Installed System Fonts mismatch (catches AdsPower / Dolphin cross-OS profiles)
    const detectedFonts = client.fonts.detected ?? [];
    // Tahoma is excluded here because Android/iOS system fallback fonts can match Tahoma's
    // width in the canvas/DOM probe; the remaining 6 are strictly Windows-exclusive.
    const windowsFonts = detectedFonts.filter((f) => f === "Bahnschrift" || f === "Segoe UI Emoji" || f === "Segoe UI" || f === "Calibri" || f === "Cambria" || f === "Consolas");
    const appleFonts = detectedFonts.filter((f) => f === "San Francisco" || f === "SF Pro Text" || f === "Apple Color Emoji" || f === "Helvetica Neue");
    // Font mismatch is SOFT telemetry only (user decision): the width-probe can report
    // fallback-font false positives on real Android/iOS, so it must never drive a bot
    // verdict or a score hard cap. Emulator spoofing is still caught by GPU, platform,
    // client-hints and touch checks; fonts only corroborate.
    if (
      (parsedUa.osName === "macOS" || parsedUa.osName === "iOS" || parsedUa.osName === "Android") &&
      windowsFonts.length >= 2
    ) {
      addFlag({
        code: "OS_FONTS_MISMATCH",
        category: "fingerprint",
        severity: "info",
        title: "Windows System Fonts on Non-Windows Profile",
        detail: `Profile claims ${parsedUa.osName} while host exposes Windows-exclusive fonts (${windowsFonts.join(", ")}).`,
        penalty: 10,
      });
    } else if (
      (parsedUa.osName === "Windows" || parsedUa.osName === "Android") &&
      appleFonts.length >= 2
    ) {
      addFlag({
        code: "OS_FONTS_MISMATCH",
        category: "fingerprint",
        severity: "info",
        title: "Apple System Fonts on Non-Apple Profile",
        detail: `Profile claims ${parsedUa.osName} while host exposes Apple-exclusive system fonts (${appleFonts.join(", ")}).`,
        penalty: 10,
      });
    }

    // Soft desktop-window-on-mobile-UA telemetry. dpr=1 and Windows-like fonts can be
    // produced by mobile browsers, privacy modes, browser zoom, and embedded traffic
    // environments, so this must not be a high-severity bot signal by itself.
    const claimedMobileOs =
      parsedUa.osName === "Android" || parsedUa.osName === "iOS";
    if (claimedMobileOs && client.screen.devicePixelRatio <= 1.25 && windowsFonts.length >= 2) {
      addFlag({
        code: "MOBILE_DPR_DESKTOP_WINDOW",
        category: "device",
        severity: "medium",
        title: "Unusual Mobile Rendering Profile (dpr 1)",
        detail: `Mobile UA with devicePixelRatio=${client.screen.devicePixelRatio} and Windows-like fonts (${windowsFonts.join(", ")}). This is an unusual profile, not definitive bot proof.`,
        penalty: 15,
      });
    }

    // Canvas double-render or solid-fill noise injection (anti-detect browser fingerprint randomization)
    // Exempt Brave Farbling and iOS WebKit built-in Advanced Fingerprinting Protection (which also perturbs getImageData).
    // Anti-detect desktops spoofing iOS are still caught by GPU/Font mismatch + webdriver checks.
    const isIosCanvasNoiseProtection =
      parsedUa.osName === "iOS" && !client.navigator.webdriver;
    if (client.graphics.canvasNoiseDetected && !client.navigator.braveDetected && !isIosCanvasNoiseProtection) {
      addFlag({
        code: "CANVAS_NOISE_INJECTION",
        category: "fingerprint",
        severity: "high",
        title: client.graphics.canvasSeededNoise
          ? "Deterministic Canvas Pixel Spoofing Detected"
          : "Canvas Fingerprint Randomization Detected",
        detail: client.graphics.canvasSeededNoise
          ? "Solid single-color canvas pixels were altered (classic anti-detect browser seeded canvas noise)."
          : "Rendering the exact same Canvas 2D scene twice produced different hashes (classic anti-detect browser or fingerprint spoofer).",
        penalty: 50,
      });
    } else if (client.graphics.canvasNoiseDetected && (client.navigator.braveDetected || isIosCanvasNoiseProtection)) {
      addFlag({
        code: "PRIVACY_CANVAS_FARBLING",
        category: "fingerprint",
        severity: "info",
        title: client.navigator.braveDetected
          ? "Brave Browser Privacy Farbling"
          : "iOS Safari Privacy Canvas Protection",
        detail: client.navigator.braveDetected
          ? "Brave browser detected with standard canvas privacy randomization."
          : "iOS WebKit privacy mode detected with built-in canvas noise protection.",
        penalty: 5,
      });
    }

    if (client.graphics.webglNoiseDetected && !client.navigator.braveDetected) {
      addFlag({
        code: "WEBGL_NOISE_INJECTION",
        category: "fingerprint",
        severity: "high",
        title: "WebGL Pixel Noise Randomization Detected",
        detail: "Repeated WebGL readPixels on identical render buffer produced inconsistent bytes.",
        penalty: 45,
      });
    }

    // Our probe requests 44100 Hz, but browsers may negotiate another valid output rate
    // (especially Android/embedded browsers). Keep this as telemetry only; it must never
    // classify a visitor as a bot by itself.
    if (
      typeof client.audio?.sampleRate === "number" &&
      client.audio.sampleRate > 0 &&
      client.audio.sampleRate !== 44100
    ) {
      addFlag({
        code: "AUDIO_SAMPLE_RATE_SPOOFED",
        category: "fingerprint",
        severity: "info",
        title: "Spoofed WebAudio Sample Rate",
        detail: `OfflineAudioContext was created at 44100 Hz but reported sampleRate=${client.audio.sampleRate} (WebAudio hook/anti-detect spoofing).`,
        penalty: 0,
      });
    }

    // Default headless 800x600 screen + 0 speech voices on Windows/macOS desktop
    if (
      parsedUa.deviceType === "desktop" &&
      (parsedUa.osName === "Windows" || parsedUa.osName === "macOS")
    ) {
      if (client.screen.width === 800 && client.screen.height === 600) {
        addFlag({
          code: "HEADLESS_DEFAULT_SCREEN",
          category: "device",
          severity: "medium",
          title: "Default Headless Screen Resolution (800x600)",
          detail: "Desktop profile uses 800x600 physical screen dimensions (default Chromium/Playwright headless size).",
          penalty: 25,
        });
      }
      if (
        (parsedUa.browserName === "Chrome" || parsedUa.browserName === "Edge" || parsedUa.browserName === "Headless Chrome") &&
        client.automation.speechVoicesCount === 0
      ) {
        addFlag({
          code: "ZERO_SPEECH_VOICES",
          category: "device",
          severity: "low",
          title: "No OS Speech Synthesis Voices",
          detail: `Desktop ${parsedUa.osName} reports 0 speechSynthesis voices (common in headless sessions).`,
          penalty: 15,
        });
      }
    }

    // Desktop Linux headless often has 0 speech voices & 0 media devices
    if (
      parsedUa.deviceType === "desktop" &&
      parsedUa.osName === "Linux" &&
      client.automation.speechVoicesCount === 0 &&
      client.capabilities.mediaDevices &&
      client.capabilities.mediaDevices.audiooutput === 0
    ) {
      addFlag({
        code: "LINUX_HEADLESS_ENVIRONMENT",
        category: "device",
        severity: "medium",
        title: "Headless Linux Container Environment",
        detail: "Linux desktop reports 0 speech synthesis voices and 0 audio output devices.",
        penalty: 35,
      });
    }

    // Repeat identical hardware fingerprint across many sessions/IPs
    // iOS/Android same-model devices can share render fingerprints; keep this as a soft signal.
    const repeatWarnThreshold = parsedUa.osName === "iOS" ? 80 : parsedUa.osName === "Android" ? 40 : 8;
    const repeatHighThreshold = parsedUa.osName === "iOS" ? 200 : parsedUa.osName === "Android" ? 100 : 30;
    if (repeatFingerprintCount >= repeatWarnThreshold) {
      addFlag({
        code: "HIGH_REPEAT_FINGERPRINT",
        category: "fingerprint",
        severity: repeatFingerprintCount >= repeatHighThreshold ? "medium" : "low",
        title: `Repeated Device Fingerprint (${repeatFingerprintCount}x)`,
        detail: `This exact hardware/canvas/WebGL/audio fingerprint has already visited ${repeatFingerprintCount} times.`,
        penalty: repeatFingerprintCount >= repeatHighThreshold ? 15 : 5,
      });
    }

    // 6. BEHAVIOR SIGNALS (Initial landing can be unfocused on popunders; only mild note if hidden + 0 interaction)
    if (client.behavior.visibilityState === "hidden" && !client.behavior.wasFocused) {
      addFlag({
        code: "HIDDEN_BACKGROUND_LOAD",
        category: "behavior",
        severity: "low",
        title: "Loaded Hidden / Unfocused Tab",
        detail: "Page executed in a hidden or unfocused window (common in popunders or background iframe bots).",
        penalty: 10,
      });
    }
  }

  // Weighted final Trust Score (0-100)
  const weighted =
    networkScore * 0.30 +
    timezoneScore * 0.20 +
    deviceScore * 0.28 +
    fingerprintScore * 0.14 +
    behaviorScore * 0.08;

  // Hard caps for definitive bot/fake/datacenter verdicts so scores remain intuitive
  let trustScore = Math.round(Math.max(0, Math.min(100, weighted)));
  // Behavioural automation signals that also catch bots running on real residential/cellular IPs:
  // - iframe contentWindow mismatch (browser automation / injected context)
  // - zero speech voices on a desktop-like environment (headless Chromium has no TTS voices)
  // - CDP attached flag / tampered native prototypes already feed the spoof path below
  const zeroSpeechVoices =
    client != null &&
    client.automation.speechVoicesCount === 0 &&
    parsedUa.deviceType === "desktop";
  const iframeMismatch = client?.automation.iframeContentWindowMismatch === true;
  const cdpAttached = client?.automation.cdpAttached === true;

  const desktopChromium =
    parsedUa.deviceType === "desktop" &&
    (parsedUa.browserName === "Chrome" || parsedUa.browserName === "Edge" || parsedUa.browserName === "Headless Chrome");
  const noMediaDevices =
    client?.capabilities.mediaDevices != null &&
    (client.capabilities.mediaDevices.audioinput ?? 0) === 0 &&
    (client.capabilities.mediaDevices.videoinput ?? 0) === 0 &&
    (client.capabilities.mediaDevices.audiooutput ?? 0) === 0;
  const notificationMismatch =
    client?.automation.notificationPermission === "denied" &&
    client?.automation.permissionsQueryState === "prompt";

  const headlessIndicators = client?.automation.headlessIndicators ?? [];
  const strongHeadlessIndicator = headlessIndicators.some((s) =>
    /webdriver|selenium|playwright|__pw|puppeteer|phantom|nightmare|callphantom|headlesschrome|cdc_|domautomation/i.test(s)
  );
  const hasDefinitiveBot =
    !jsExecuted ||
    client?.navigator.webdriver ||
    strongHeadlessIndicator ||
    (headlessIndicators.length > 0 && (iframeMismatch || cdpAttached || (desktopChromium && zeroSpeechVoices))) ||
    BOT_UA_PATTERNS.some((p) => p.test(ua)) ||
    ipIntel.isCrawler ||
    cfMeta.verifiedBot ||
    (desktopChromium && zeroSpeechVoices && noMediaDevices) ||
    (desktopChromium && notificationMismatch);

  const highDeviceOrFpFlags = flags.filter(
    (f) =>
      f.severity === "high" &&
      (f.category === "device" || f.category === "browser" || f.category === "fingerprint")
  );
  const hasDefinitiveSpoof =
    tzAnalysis.ianaOffsetValid === false ||
    (client?.automation.tamperedFunctions.length ?? 0) > 0 ||
    highDeviceOrFpFlags.length >= 2 ||
    flags.some((f) => f.code === "HEADLESS_CH_BRAND" || f.code === "INVALID_DEVICE_MEMORY");

  if (hasDefinitiveBot) {
    trustScore = Math.min(trustScore, 24);
  } else if (hasDefinitiveSpoof) {
    trustScore = Math.min(trustScore, 29);
  } else if (ipIntel.isTor || ipIntel.isProxy) {
    trustScore = Math.min(trustScore, 39);
  } else if (ipIntel.isDatacenter && !ipIntel.isVpn) {
    trustScore = Math.min(trustScore, 44);
  } else if (highDeviceOrFpFlags.length === 1) {
    trustScore = Math.min(trustScore, 59);
  }

  const botRiskScore = 100 - trustScore;

  let verdict: VerdictType = "REAL_HUMAN";
  const mobileTimezoneMismatch =
    (parsedUa.deviceType === "mobile" || parsedUa.deviceType === "tablet") &&
    tzAnalysis.status === "mismatch";
  if (hasDefinitiveBot || hasDefinitiveSpoof || trustScore < 35) {
    verdict = "LIKELY_FAKE_BOT";
  } else if (ipIntel.isDatacenter && !ipIntel.isVpn && trustScore < 55) {
    verdict = "DATACENTER_TRAFFIC";
  } else if (trustScore < 70 || ipIntel.isVpn || ipIntel.isProxy || (tzAnalysis.status === "mismatch" && !mobileTimezoneMismatch)) {
    verdict = "SUSPICIOUS";
  }

  const highFlags = flags.filter((f) => f.severity === "high").map((f) => f.title);
  const verdictSummary =
    highFlags.length > 0
      ? highFlags.slice(0, 3).join(" • ")
      : verdict === "REAL_HUMAN"
        ? `Clean ${ipIntel.ipType} network with matching timezone & authentic device hardware`
        : flags.map((f) => f.title).slice(0, 2).join(" • ") || "Minor anomalies observed";

  return {
    trustScore,
    botRiskScore,
    verdict,
    verdictSummary,
    breakdown: {
      networkScore,
      timezoneScore,
      deviceScore,
      fingerprintScore,
      behaviorScore,
    },
    flags,
    parsedUa,
  };
}
