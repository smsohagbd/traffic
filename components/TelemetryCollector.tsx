"use client";

import { useEffect, useRef, useState } from "react";
import type { ClientFingerprintPayload } from "@/lib/types";

async function hashString(input: string): Promise<string> {
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0"))
        .join("")
        .slice(0, 24);
    }
  } catch {
    // Fallback below
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ("00000000" + (h >>> 0).toString(16)).slice(-8);
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

function drawFingerprintScene(ctx: CanvasRenderingContext2D) {
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f4f6f9";
  ctx.fillRect(0, 0, 280, 60);

  const grad = ctx.createLinearGradient(0, 0, 280, 60);
  grad.addColorStop(0, "#0ea5e9");
  grad.addColorStop(0.5, "#6366f1");
  grad.addColorStop(1, "#ec4899");
  ctx.fillStyle = grad;
  ctx.fillRect(8, 8, 92, 44);

  ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
  ctx.font = "15px Arial, Helvetica, sans-serif";
  ctx.fillText("PopGuard 🛡️ 98765!@#", 14, 30);

  ctx.fillStyle = "rgba(255, 196, 0, 0.72)";
  ctx.font = "italic 13px Georgia, serif";
  ctx.fillText("EdgeVerify-Cwm fjord", 16, 48);

  ctx.beginPath();
  ctx.strokeStyle = "#10b981";
  ctx.lineWidth = 2;
  ctx.moveTo(195, 12);
  ctx.bezierCurveTo(215, 4, 245, 56, 270, 20);
  ctx.stroke();

  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "rgba(239, 68, 68, 0.6)";
  ctx.beginPath();
  ctx.arc(230, 32, 16, 0, Math.PI * 2);
  ctx.fill();
}

async function collectCanvasFingerprint(): Promise<{
  hash: string | null;
  noiseDetected: boolean;
  seededNoise: boolean;
}> {
  try {
    const c1 = document.createElement("canvas");
    c1.width = 280;
    c1.height = 60;
    const ctx1 = c1.getContext("2d");
    if (!ctx1) return { hash: null, noiseDetected: false, seededNoise: false };
    drawFingerprintScene(ctx1);
    const d1 = c1.toDataURL();
    const d1SecondRead = c1.toDataURL();

    const c2 = document.createElement("canvas");
    c2.width = 280;
    c2.height = 60;
    const ctx2 = c2.getContext("2d");
    let d2 = d1;
    if (ctx2) {
      drawFingerprintScene(ctx2);
      d2 = c2.toDataURL();
    }

    // Solid-color pixel perturbation test catches deterministic/seeded canvas noise
    let seededNoise = false;
    try {
      const cSolid = document.createElement("canvas");
      cSolid.width = 16;
      cSolid.height = 16;
      const ctxSolid = cSolid.getContext("2d");
      if (ctxSolid) {
        ctxSolid.fillStyle = "#123456";
        ctxSolid.fillRect(0, 0, 16, 16);
        const px = ctxSolid.getImageData(0, 0, 16, 16).data;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i] !== 0x12 || px[i + 1] !== 0x34 || px[i + 2] !== 0x56 || px[i + 3] !== 255) {
            seededNoise = true;
            break;
          }
        }
      }
    } catch {
      seededNoise = false;
    }

    const noiseDetected = d1 !== d1SecondRead || d1 !== d2 || seededNoise;
    const hash = await hashString(d1);
    return { hash, noiseDetected, seededNoise };
  } catch {
    return { hash: null, noiseDetected: false, seededNoise: false };
  }
}

async function collectWebGLFingerprint() {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const gl =
      (canvas.getContext("webgl2") as WebGLRenderingContext | null) ||
      (canvas.getContext("webgl") as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) {
      return {
        webglVendor: null,
        webglRenderer: null,
        webglUnmaskedVendor: null,
        webglUnmaskedRenderer: null,
        webglHash: null,
        webglExtensionsCount: 0,
        webglNoiseDetected: false,
      };
    }

    const webglVendor = String(gl.getParameter(gl.VENDOR) ?? "");
    const webglRenderer = String(gl.getParameter(gl.RENDERER) ?? "");
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const webglUnmaskedVendor = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) ?? "")
      : null;
    const webglUnmaskedRenderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? "")
      : null;

    let webglNoiseDetected = false;
    try {
      gl.viewport(0, 0, 4, 4);
      gl.clearColor(0.2, 0.4, 0.6, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const buf1 = new Uint8Array(4 * 4 * 4);
      const buf2 = new Uint8Array(4 * 4 * 4);
      gl.readPixels(0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, buf1);
      gl.readPixels(0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, buf2);
      for (let i = 0; i < buf1.length; i++) {
        if (buf1[i] !== buf2[i]) {
          webglNoiseDetected = true;
          break;
        }
      }
    } catch {
      webglNoiseDetected = false;
    }

    const exts = gl.getSupportedExtensions() ?? [];
    const params = [
      webglVendor,
      webglRenderer,
      webglUnmaskedVendor ?? "",
      webglUnmaskedRenderer ?? "",
      String(gl.getParameter(gl.VERSION) ?? ""),
      String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) ?? ""),
      String(gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? ""),
      String(gl.getParameter(gl.MAX_VERTEX_ATTRIBS) ?? ""),
      String(gl.getParameter(gl.MAX_VIEWPORT_DIMS) ?? ""),
      exts.join(","),
    ].join("|");

    return {
      webglVendor: webglVendor || null,
      webglRenderer: webglRenderer || null,
      webglUnmaskedVendor: webglUnmaskedVendor || null,
      webglUnmaskedRenderer: webglUnmaskedRenderer || null,
      webglHash: await hashString(params),
      webglExtensionsCount: exts.length,
      webglNoiseDetected,
    };
  } catch {
    return {
      webglVendor: null,
      webglRenderer: null,
      webglUnmaskedVendor: null,
      webglUnmaskedRenderer: null,
      webglHash: null,
      webglExtensionsCount: 0,
      webglNoiseDetected: false,
    };
  }
}

async function collectAudioFingerprint(): Promise<{
  audioHash: string | null;
  sampleRate: number | null;
  maxChannelCount: number | null;
}> {
  try {
    const AudioCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!AudioCtx) return { audioHash: null, sampleRate: null, maxChannelCount: null };

    const ctx = new AudioCtx(1, 44100, 44100);
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(10000, ctx.currentTime);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-50, ctx.currentTime);
    comp.knee.setValueAtTime(40, ctx.currentTime);
    comp.ratio.setValueAtTime(12, ctx.currentTime);
    comp.attack.setValueAtTime(0, ctx.currentTime);
    comp.release.setValueAtTime(0.25, ctx.currentTime);

    osc.connect(comp);
    comp.connect(ctx.destination);
    osc.start(0);

    const rendered = await withTimeout(ctx.startRendering(), 400, null);
    if (!rendered) {
      return {
        audioHash: null,
        sampleRate: ctx.sampleRate,
        maxChannelCount: ctx.destination.maxChannelCount ?? null,
      };
    }

    const channel = rendered.getChannelData(0);
    let sliceStr = "";
    for (let i = 4500; i < 5000 && i < channel.length; i++) {
      sliceStr += channel[i].toFixed(6) + ",";
    }

    return {
      audioHash: await hashString(sliceStr),
      sampleRate: rendered.sampleRate,
      maxChannelCount: ctx.destination.maxChannelCount ?? null,
    };
  } catch {
    return { audioHash: null, sampleRate: null, maxChannelCount: null };
  }
}

const FONT_CANDIDATES = [
  "Segoe UI",
  "Consolas",
  "Calibri",
  "Cambria",
  "Bahnschrift",
  "Segoe UI Emoji",
  "Arial",
  "Verdana",
  "Tahoma",
  "Trebuchet MS",
  "Times New Roman",
  "Georgia",
  "Courier New",
  "Impact",
  "San Francisco",
  "SF Pro Text",
  "Helvetica Neue",
  "Helvetica",
  "Menlo",
  "Monaco",
  "Apple Color Emoji",
  "Roboto",
  "Noto Sans",
  "Droid Sans",
  "Noto Color Emoji",
  "Ubuntu",
  "DejaVu Sans",
  "Liberation Sans",
  "Cantarell",
  "FreeSans",
  "Fira Sans",
  "Noto Serif",
];

async function collectFontsProbe(): Promise<{ detected: string[]; count: number; hash: string | null }> {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return { detected: [], count: 0, hash: null };

    const testStr = "mmmmmmmmmmlli";
    const baseFonts = ["monospace", "sans-serif", "serif"] as const;
    const baseWidths: Record<string, number> = {};
    for (const base of baseFonts) {
      ctx.font = `72px ${base}`;
      baseWidths[base] = ctx.measureText(testStr).width;
    }

    const detected: string[] = [];
    for (const font of FONT_CANDIDATES) {
      const differs = baseFonts.some((base) => {
        ctx.font = `72px '${font}', ${base}`;
        return ctx.measureText(testStr).width !== baseWidths[base];
      });
      if (differs) detected.push(font);
    }

    return {
      detected,
      count: detected.length,
      hash: await hashString(detected.join(",")),
    };
  } catch {
    return { detected: [], count: 0, hash: null };
  }
}

function detectAutomationAndTampering() {
  const headlessIndicators: string[] = [];
  const tamperedFunctions: string[] = [];
  const webViewHints: string[] = [];

  const win = window as unknown as Record<string, unknown>;
  const doc = document as unknown as Record<string, unknown>;

  if (navigator.webdriver) headlessIndicators.push("navigator.webdriver");
  if (/HeadlessChrome/i.test(navigator.userAgent)) headlessIndicators.push("HeadlessChrome_UA");

  const suspiciousWinKeys = [
    "callPhantom",
    "_phantom",
    "__nightmare",
    "domAutomation",
    "domAutomationController",
    "__playwright",
    "__pw_manual",
    "__webdriver_evaluate",
    "__selenium_unwrapped",
    "__fxdriver_unwrapped",
    "_Selenium_IDE_Recorder",
  ];
  for (const key of suspiciousWinKeys) {
    if (key in win && win[key] !== undefined) headlessIndicators.push(`window.${key}`);
    if (key in doc && doc[key] !== undefined) headlessIndicators.push(`document.${key}`);
  }

  for (const key of Object.keys(win)) {
    if ((/^cdc_[a-zA-Z0-9]{10,}_[A-Za-z]+$/.test(key) || /^__\$webdriver/.test(key)) && win[key] !== undefined && win[key] !== null) {
      headlessIndicators.push(`window.${key}`);
    }
  }
  for (const key of Object.keys(doc)) {
    if ((/^\$cdc_/.test(key) || /^__webdriver/.test(key)) && doc[key] !== undefined && doc[key] !== null) {
      headlessIndicators.push(`document.${key}`);
    }
  }

  // Check native function tampering (anti-detect / stealth wrapper detection)
  try {
    const wdDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, "webdriver");
    if (wdDesc?.get) {
      const fnStr = Function.prototype.toString.call(wdDesc.get);
      if (!fnStr.includes("[native code]")) tamperedFunctions.push("Navigator.webdriver.get");
    }
    const hcDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, "hardwareConcurrency");
    if (hcDesc?.get) {
      const fnStr = Function.prototype.toString.call(hcDesc.get);
      if (!fnStr.includes("[native code]")) tamperedFunctions.push("Navigator.hardwareConcurrency.get");
    }
    const canvasToDataUrlStr = Function.prototype.toString.call(HTMLCanvasElement.prototype.toDataURL);
    if (!canvasToDataUrlStr.includes("[native code]")) tamperedFunctions.push("HTMLCanvasElement.toDataURL");
    const getImgDataStr = Function.prototype.toString.call(CanvasRenderingContext2D.prototype.getImageData);
    if (!getImgDataStr.includes("[native code]")) tamperedFunctions.push("Canvas2D.getImageData");
    const pluginsDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, "plugins");
    if (pluginsDesc?.get && !Function.prototype.toString.call(pluginsDesc.get).includes("[native code]")) {
      tamperedFunctions.push("Navigator.plugins.get");
    }
    const langDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, "languages");
    if (langDesc?.get && !Function.prototype.toString.call(langDesc.get).includes("[native code]")) {
      tamperedFunctions.push("Navigator.languages.get");
    }
  } catch {
    // Ignore strict environments
  }

  let cdpAttached = false;
  try {
    const err = new Error();
    Object.defineProperty(err, "stack", {
      get() {
        cdpAttached = true;
        return "";
      },
    });
    console.debug(err);
  } catch {
    cdpAttached = false;
  }

  let iframeContentWindowMismatch = false;
  try {
    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    document.body?.appendChild(iframe);
    const iw = iframe.contentWindow;
    // Compare webdriver only when BOTH frames report a real boolean (some Safari/iOS builds
    // expose undefined in one frame) — otherwise a browser quirk would read as tampering.
    const pw = typeof navigator.webdriver === "boolean" ? navigator.webdriver : null;
    const iwWd = iw?.navigator && typeof iw.navigator.webdriver === "boolean" ? iw.navigator.webdriver : null;
    if (pw !== null && iwWd !== null && pw !== iwWd) {
      iframeContentWindowMismatch = true;
      tamperedFunctions.push("iframe.navigator.webdriver_mismatch");
    }
    iframe.remove();
  } catch {
    // Ignore CSP sandbox blocks
  }

  // WebView detection
  const ua = navigator.userAgent || "";
  if (/\bwv\b/i.test(ua)) webViewHints.push("Android_WV_UA");
  if ("ReactNativeWebView" in win) webViewHints.push("ReactNativeWebView");
  if ("Android" in win && typeof win.Android === "object") webViewHints.push("AndroidBridge");
  if (/iPhone|iPad|iPod/i.test(ua) && !/Safari/i.test(ua) && /AppleWebKit/i.test(ua)) {
    webViewHints.push("iOS_WKWebView");
  }

  let speechVoicesCount: number | null = null;
  try {
    if ("speechSynthesis" in window && typeof window.speechSynthesis.getVoices === "function") {
      speechVoicesCount = window.speechSynthesis.getVoices().length;
    }
  } catch {
    speechVoicesCount = null;
  }

  return {
    headlessIndicators,
    tamperedFunctions,
    evalLength: eval.toString().length,
    iframeContentWindowMismatch,
    isWebView: webViewHints.length > 0,
    webViewHints,
    speechVoicesCount,
    notificationPermission: typeof Notification !== "undefined" ? Notification.permission : null,
    cdpAttached,
  };
}

function isValidIpv4(s: string): boolean {
  const parts = s.split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isValidIpv6(s: string): boolean {
  return s.includes(":") && !s.startsWith(":") && /^[0-9a-fA-F:]+$/.test(s) && s.split(":").length >= 3;
}

function isPrivateIp(ip: string): boolean {
  if (ip.endsWith(".local")) return true;
  if (isValidIpv4(ip)) {
    if (ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("127.") || ip.startsWith("169.254.") || ip === "0.0.0.0") {
      return true;
    }
    const second = Number(ip.split(".")[1]);
    if (ip.startsWith("172.") && second >= 16 && second <= 31) return true;
    return false;
  }
  const low = ip.toLowerCase();
  return low === "::1" || low.startsWith("fe80:") || low.startsWith("fc") || low.startsWith("fd");
}

async function probeWebRtcIps(): Promise<{ publicIps: string[]; localCandidates: string[] }> {
  return withTimeout(
    new Promise<{ publicIps: string[]; localCandidates: string[] }>((resolve) => {
      try {
        const RTCPeer =
          window.RTCPeerConnection ||
          (window as unknown as { webkitRTCPeerConnection?: typeof RTCPeerConnection })
            .webkitRTCPeerConnection;
        if (!RTCPeer) {
          resolve({ publicIps: [], localCandidates: [] });
          return;
        }

        const pc = new RTCPeer({
          iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
        });
        const ips = new Set<string>();
        const locals = new Set<string>();
        let finished = false;

        const finish = () => {
          if (finished) return;
          finished = true;
          try {
            pc.close();
          } catch {}
          resolve({ publicIps: [...ips], localCandidates: [...locals] });
        };

        pc.onicecandidate = (ev) => {
          if (!ev.candidate) {
            finish();
            return;
          }
          const cand = ev.candidate.candidate || "";
          // Standard ICE candidate format: candidate:<foundation> <component> <proto> <prio> <address> <port> typ <type>
          const parts = cand.trim().split(/\s+/);
          const addr = (ev.candidate as RTCIceCandidate & { address?: string }).address || parts[4] || "";
          const typIdx = parts.indexOf("typ");
          const candType = typIdx !== -1 ? parts[typIdx + 1] : "";

          if (!addr) return;
          if (addr.endsWith(".local")) {
            locals.add(addr);
            return;
          }
          if (!isValidIpv4(addr) && !isValidIpv6(addr)) return;

          if (isPrivateIp(addr) || candType === "host") {
            locals.add(addr);
          } else {
            ips.add(addr);
          }
        };

        pc.createDataChannel("ptg");
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .catch(() => finish());

        setTimeout(finish, 1400);
      } catch {
        resolve({ publicIps: [], localCandidates: [] });
      }
    }),
    1500,
    { publicIps: [], localCandidates: [] }
  );
}

function getNavigationTiming() {
  try {
    const entries = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (!entries || entries.length === 0) return null;
    const nav = entries[0];
    return {
      dnsMs: Math.max(0, Math.round(nav.domainLookupEnd - nav.domainLookupStart)),
      tcpMs: Math.max(0, Math.round(nav.connectEnd - nav.connectStart)),
      tlsMs:
        nav.secureConnectionStart > 0
          ? Math.max(0, Math.round(nav.connectEnd - nav.secureConnectionStart))
          : null,
      ttfbMs: Math.max(0, Math.round(nav.responseStart - nav.requestStart)),
      domInteractiveMs: Math.max(0, Math.round(nav.domInteractive)),
      loadEventMs: nav.loadEventEnd > 0 ? Math.max(0, Math.round(nav.loadEventEnd)) : null,
    };
  } catch {
    return null;
  }
}

export function TelemetryCollector({
  redirectSlug,
  passiveOnly = false,
  showFallbackPrompt = false,
}: {
  redirectSlug?: string;
  passiveOnly?: boolean;
  showFallbackPrompt?: boolean;
}) {
  const initializedRef = useRef(false);
  const visitIdRef = useRef<string>("");
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (passiveOnly) {
      try {
        const recentGateTs = Number(sessionStorage.getItem("ptg_recent_gate") || "0");
        if (recentGateTs > 0 && Date.now() - recentGateTs < 15_000) {
          sessionStorage.removeItem("ptg_recent_gate");
          return;
        }
      } catch {
        // Ignore restricted sessionStorage
      }
    }

    const visitId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    visitIdRef.current = visitId;

    const startTime = performance.now();
    let mouseMoves = 0;
    let clicks = 0;
    let touchEvents = 0;
    let maxScrollDepth = 0;
    let wasFocused = document.hasFocus();
    let lastMouseTs = 0;

    const onMouseMove = () => {
      const now = performance.now();
      if (now - lastMouseTs > 45) {
        mouseMoves++;
        lastMouseTs = now;
      }
    };
    const onClick = () => {
      clicks++;
    };
    const onTouch = () => {
      touchEvents++;
    };
    const onFocus = () => {
      wasFocused = true;
    };
    const onScroll = () => {
      const docHeight = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        1
      );
      const pct = Math.min(100, Math.round((window.scrollY / docHeight) * 100));
      if (pct > maxScrollDepth) maxScrollDepth = pct;
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("click", onClick, { passive: true });
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("focus", onFocus, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });

    let cancelled = false;
    let collectCompleted = false;
    let enrichSentFinal = false;
    let engagementTimer = 0;

    const sendEnrich = (extra: Record<string, unknown> = {}) => {
      const payload = JSON.stringify({
        visitId,
        dwellMs: Math.round(performance.now() - startTime),
        mouseMoves,
        clicks,
        scrollDepth: maxScrollDepth,
        touchEvents,
        wasFocused: wasFocused || document.hasFocus(),
        visibilityState: document.visibilityState,
        navigationTiming: getNavigationTiming(),
        ...extra,
      });

      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/collect/enrich",
          new Blob([payload], { type: "application/json" })
        );
      } else {
        fetch("/api/collect/enrich", {
          method: "POST",
          body: payload,
          headers: { "Content-Type": "application/json" },
          keepalive: true,
        }).catch(() => {});
      }
    };

    const onPageHide = () => {
      if (!enrichSentFinal && collectCompleted) {
        enrichSentFinal = true;
        sendEnrich();
      }
    };
    window.addEventListener("pagehide", onPageHide);

    const runCollection = async () => {
      const collectStart = performance.now();
      const nav = navigator as Navigator & {
        deviceMemory?: number;
        connection?: { type?: string; effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };
        brave?: { isBrave?: () => Promise<boolean> };
        userAgentData?: {
          mobile?: boolean;
          platform?: string;
          brands?: Array<{ brand: string; version: string }>;
          getHighEntropyValues?: (hints: string[]) => Promise<Record<string, any>>;
        };
      };

      const urlObj = new URL(window.location.href);
      const queryParams: Record<string, string> = {};
      urlObj.searchParams.forEach((v, k) => {
        queryParams[k] = v;
      });

      const probeCapMs = passiveOnly ? 120 : 50;
      // Fast async browser capability checks
      const [uaDataHigh, permState, isBrave, canvasRes, webglRes, fontsRes] = await Promise.all([
        nav.userAgentData?.getHighEntropyValues
          ? withTimeout(
              nav.userAgentData.getHighEntropyValues([
                "platform",
                "platformVersion",
                "architecture",
                "model",
                "bitness",
              ]),
              probeCapMs,
              null
            )
          : Promise.resolve(null),
        navigator.permissions?.query
          ? withTimeout(
              navigator.permissions.query({ name: "notifications" as PermissionName }).then((r) => r.state),
              probeCapMs,
              null
            )
          : Promise.resolve(null),
        nav.brave?.isBrave ? withTimeout(nav.brave.isBrave(), probeCapMs, false) : Promise.resolve(false),
        collectCanvasFingerprint(),
        collectWebGLFingerprint(),
        collectFontsProbe(),
      ]);

      if (cancelled) return;

      const resolvedTz = Intl.DateTimeFormat().resolvedOptions();
      const auto = detectAutomationAndTampering();

      const mathStr = [
        Math.acos(0.12345678912345678),
        Math.acosh(1e308),
        Math.atan2(1, 2),
        Math.sinh(1),
        Math.tanh(-1e300),
        Math.expm1(1),
        Math.log1p(0.5),
      ].join("|");
      const mathHash = await hashString(mathStr);

      const pluginsSample: string[] = [];
      for (let i = 0; i < Math.min(navigator.plugins.length, 8); i++) {
        pluginsSample.push(navigator.plugins[i].name);
      }

      const payload: ClientFingerprintPayload = {
        visitId,
        redirectSlug: redirectSlug || undefined,
        passiveOnly,
        landingUrl: window.location.href,
        path: window.location.pathname,
        referrer: document.referrer || "",
        queryParams,
        navigator: {
          userAgent: navigator.userAgent,
          platform: navigator.platform || "",
          vendor: navigator.vendor || "",
          language: navigator.language || "",
          languages: Array.isArray(navigator.languages) ? [...navigator.languages] : [],
          hardwareConcurrency:
            typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null,
          deviceMemory: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null,
          maxTouchPoints: typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : 0,
          cookieEnabled: navigator.cookieEnabled,
          pdfViewerEnabled:
            "pdfViewerEnabled" in navigator
              ? Boolean((navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled)
              : null,
          doNotTrack: navigator.doNotTrack ?? null,
          webdriver: Boolean(navigator.webdriver),
          pluginsCount: navigator.plugins?.length ?? 0,
          pluginsSample,
          mimeTypesCount: navigator.mimeTypes?.length ?? 0,
          braveDetected: Boolean(isBrave),
          userAgentData: nav.userAgentData
            ? {
                mobile: typeof nav.userAgentData.mobile === "boolean" ? nav.userAgentData.mobile : null,
                platform: uaDataHigh?.platform ?? nav.userAgentData.platform ?? null,
                platformVersion: uaDataHigh?.platformVersion ?? null,
                architecture: uaDataHigh?.architecture ?? null,
                model: uaDataHigh?.model ?? null,
                bitness: uaDataHigh?.bitness ?? null,
                brands: Array.isArray(nav.userAgentData.brands) ? nav.userAgentData.brands : [],
              }
            : null,
        },
        timezone: {
          iana: resolvedTz.timeZone || null,
          offsetMinutes: new Date().getTimezoneOffset(),
          locale: resolvedTz.locale || null,
          calendar: resolvedTz.calendar || null,
          numberingSystem: resolvedTz.numberingSystem || null,
          localTimeIso: new Date().toString(),
        },
        screen: {
          width: window.screen.width,
          height: window.screen.height,
          availWidth: window.screen.availWidth,
          availHeight: window.screen.availHeight,
          colorDepth: window.screen.colorDepth,
          pixelDepth: window.screen.pixelDepth,
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          outerWidth: window.outerWidth,
          outerHeight: window.outerHeight,
          devicePixelRatio: window.devicePixelRatio || 1,
          orientation: window.screen.orientation?.type ?? null,
          pointerCoarse: window.matchMedia?.("(pointer: coarse)").matches ?? false,
          hoverNone: window.matchMedia?.("(hover: none)").matches ?? false,
          prefersColorScheme: window.matchMedia?.("(prefers-color-scheme: dark)").matches
            ? "dark"
            : window.matchMedia?.("(prefers-color-scheme: light)").matches
              ? "light"
              : null,
          prefersReducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
          hdrSupported: window.matchMedia?.("(dynamic-range: high)").matches ?? false,
        },
        graphics: {
          canvasHash: canvasRes.hash,
          canvasNoiseDetected: canvasRes.noiseDetected,
          canvasSeededNoise: canvasRes.seededNoise,
          ...webglRes,
        },
        audio: {
          audioHash: null,
          sampleRate: null,
          maxChannelCount: null,
        },
        fonts: fontsRes,
        automation: {
          headlessIndicators: auto.headlessIndicators,
          tamperedFunctions: auto.tamperedFunctions,
          notificationPermission: auto.notificationPermission,
          permissionsQueryState: permState,
          speechVoicesCount: auto.speechVoicesCount,
          evalLength: auto.evalLength,
          iframeContentWindowMismatch: auto.iframeContentWindowMismatch,
          isWebView: auto.isWebView,
          webViewHints: auto.webViewHints,
          cdpAttached: auto.cdpAttached,
        },
        capabilities: {
          connectionType: nav.connection?.type ?? null,
          effectiveType: nav.connection?.effectiveType ?? null,
          downlink: typeof nav.connection?.downlink === "number" ? nav.connection.downlink : null,
          rtt: typeof nav.connection?.rtt === "number" ? nav.connection.rtt : null,
          saveData: typeof nav.connection?.saveData === "boolean" ? nav.connection.saveData : null,
          batteryCharging: null,
          batteryLevel: null,
          batteryChargingTime: null,
          mediaDevices: null,
          storageQuotaMb: null,
          mathHash,
        },
        network: {
          webrtcIps: [],
          webrtcLocalCandidates: [],
          navigationTiming: getNavigationTiming(),
        },
        behavior: {
          dwellMs: Math.round(performance.now() - startTime),
          mouseMoves,
          clicks,
          scrollDepth: maxScrollDepth,
          touchEvents,
          wasFocused: wasFocused || document.hasFocus(),
          visibilityState: document.visibilityState,
          historyLength: window.history.length,
          collectDurationMs: Math.round(performance.now() - collectStart),
        },
      };

      // Send fast initial beacon immediately so ultra-fast bounces are never missed
      let redirectTarget: string | null = null;
      try {
        const res = await fetch("/api/collect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          keepalive: true,
        });
        if (res.ok) {
          collectCompleted = true;
          const data = (await res.json()) as { ok?: boolean; redirectUrl?: string | null };
          if (typeof data?.redirectUrl === "string" && /^https?:\/\//i.test(data.redirectUrl)) {
            redirectTarget = data.redirectUrl;
          }
        }
      } catch {
        // Ignore network errors
      }

      if (!passiveOnly && redirectTarget && !cancelled) {
        enrichSentFinal = true;
        if (engagementTimer) window.clearTimeout(engagementTimer);
        window.removeEventListener("pagehide", onPageHide);

        let redirectStartedAt = 0;
        const sendRedirectStatus = (status: string) => {
          const payloadStr = JSON.stringify({
            visitId,
            status,
            dwellMs: Math.max(0, Math.round(performance.now() - startTime)),
            redirectStartedMs:
              redirectStartedAt > 0
                ? Math.max(0, Math.round(redirectStartedAt - startTime))
                : undefined,
          });
          if (navigator.sendBeacon) {
            navigator.sendBeacon(
              "/api/collect/redirect-status",
              new Blob([payloadStr], { type: "application/json" })
            );
          } else {
            fetch("/api/collect/redirect-status", {
              method: "POST",
              body: payloadStr,
              headers: { "Content-Type": "application/json" },
              keepalive: true,
            }).catch(() => {});
          }
        };

        let navConfirmed = false;
        let retryBound = false;
        let stallTimer = 0;

        const onRedirectPageHide = () => {
          if (navConfirmed) return;
          navConfirmed = true;
          if (stallTimer) window.clearTimeout(stallTimer);
          sendRedirectStatus(
            document.visibilityState === "hidden" && retryBound
              ? "closed_before_visible"
              : "navigated"
          );
        };

        const bindForegroundRetry = () => {
          if (retryBound || cancelled || navConfirmed) return;
          retryBound = true;
          if (showFallbackPrompt) setFallbackUrl(redirectTarget);
          const onVisible = () => {
            if (document.visibilityState === "visible" || document.hasFocus()) {
              document.removeEventListener("visibilitychange", onVisible);
              window.removeEventListener("focus", onVisible);
              if (!cancelled && !navConfirmed) {
                redirectStartedAt = performance.now();
                sendRedirectStatus("redirecting");
                window.location.replace(redirectTarget);
              }
            }
          };
          document.addEventListener("visibilitychange", onVisible);
          window.addEventListener("focus", onVisible);
        };

        window.addEventListener("pagehide", onRedirectPageHide, { once: true });

        try {
          sessionStorage.setItem("ptg_recent_gate", String(Date.now()));
        } catch {}

        // Always attempt redirect immediately (Chrome/Edge/Android popunders navigate in background too).
        // If browser blocks background navigation (e.g. Safari iOS), fall back to foreground visibility retry.
        redirectStartedAt = performance.now();
        sendRedirectStatus("redirecting");
        window.location.replace(redirectTarget);

        stallTimer = window.setTimeout(() => {
          if (!cancelled && !navConfirmed) {
            sendRedirectStatus(
              document.visibilityState === "hidden" ? "waiting_visible" : "blocked_or_stalled"
            );
            bindForegroundRetry();
          }
        }, 1000);
        return;
      }

      // Async deep probes (Audio, MediaDevices, Battery, WebRTC STUN)
      const [audioRes, webrtcRes, mediaDevices, battery] = await Promise.all([
        collectAudioFingerprint(),
        probeWebRtcIps(),
        navigator.mediaDevices?.enumerateDevices
          ? withTimeout(
              navigator.mediaDevices.enumerateDevices().then((list) => ({
                audioinput: list.filter((d) => d.kind === "audioinput").length,
                videoinput: list.filter((d) => d.kind === "videoinput").length,
                audiooutput: list.filter((d) => d.kind === "audiooutput").length,
              })),
              400,
              null
            )
          : Promise.resolve(null),
        (navigator as Navigator & { getBattery?: () => Promise<any> }).getBattery
          ? withTimeout(
              (navigator as Navigator & { getBattery: () => Promise<any> })
                .getBattery()
                .then((b) => ({
                  charging: Boolean(b.charging),
                  level: typeof b.level === "number" ? Math.round(b.level * 100) / 100 : null,
                  chargingTime: Number.isFinite(b.chargingTime) ? b.chargingTime : null,
                })),
              300,
              null
            )
          : Promise.resolve(null),
      ]);

      if (!cancelled) {
        sendEnrich({
          audioHash: audioRes.audioHash,
          webrtcIps: webrtcRes.publicIps,
          webrtcLocalCandidates: webrtcRes.localCandidates,
          mediaDevices,
          batteryCharging: battery?.charging ?? null,
          batteryLevel: battery?.level ?? null,
          batteryChargingTime: battery?.chargingTime ?? null,
        });
      }
    };

    // Active redirect gates run immediately (setTimeout in background popunder tabs gets throttled >=1000ms by browsers)
    let timer = 0;
    if (!passiveOnly) {
      void runCollection();
    } else {
      timer = window.setTimeout(() => {
        void runCollection();
      }, 15);
    }

    engagementTimer = window.setTimeout(() => {
      if (!enrichSentFinal && collectCompleted) {
        enrichSentFinal = true;
        sendEnrich();
      }
    }, 3500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(engagementTimer);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("click", onClick);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [redirectSlug, passiveOnly, showFallbackPrompt]);

  if (!showFallbackPrompt || !fallbackUrl) return null;

  return (
    <a
      href={fallbackUrl}
      referrerPolicy="strict-origin-when-cross-origin"
      onClick={() => {
        if (visitIdRef.current) {
          const body = JSON.stringify({
            visitId: visitIdRef.current,
            status: "clicked_fallback",
          });
          if (navigator.sendBeacon) {
            navigator.sendBeacon(
              "/api/collect/redirect-status",
              new Blob([body], { type: "application/json" })
            );
          }
        }
      }}
      className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
    >
      Continue to Destination →
    </a>
  );
}
