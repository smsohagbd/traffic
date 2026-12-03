function escapeHtmlAttr(val: string): string {
  return val
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Builds the ultra-lightweight "Funnel Ad 1" pre-lander page.
 *
 * This page is intentionally static (only depends on slug + fallback URL) so it can be
 * served from the Cloudflare edge cache in ~50ms with zero server-side traffic checks.
 *
 * All human/bot checking happens AFTER the visitor clicks:
 *   click -> gather fingerprint -> POST /api/collect (landerClick) -> redirect
 *   - human -> offer URL (geo-resolved server-side)
 *   - bot   -> fallback URL
 * On any network failure the page falls back to the configured fallback URL.
 */
export function buildLanderHtml(slug: string, fallbackUrl: string): string {
  const safeSlug = JSON.stringify(slug).replaceAll("</", "<\\/");
  const safeFallback = JSON.stringify(fallbackUrl || "/blog").replaceAll("</", "<\\/");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="referrer" content="strict-origin-when-cross-origin" />
<link rel="icon" href="data:," />
<title>Private Members Access</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
body{background-color:#110d18;background-image:radial-gradient(circle at center,#1b132a 0%,#0c0912 100%);color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px;overflow:hidden;cursor:pointer}
.modal-card{background:#1b1526;border:1px solid rgba(139,92,246,.15);border-radius:18px;max-width:390px;width:100%;padding:32px 24px;text-align:center;box-shadow:0 20px 40px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.05);position:relative;animation:fadeIn .4s ease-out}
@keyframes fadeIn{from{opacity:0;transform:scale(.95)}to{opacity:1;transform:scale(1)}}
.close-btn{position:absolute;top:16px;right:20px;font-size:20px;color:rgba(255,255,255,.3);cursor:pointer;transition:color .2s}
.close-btn:hover{color:rgba(255,255,255,.7)}
.status-badge{display:inline-flex;align-items:center;gap:8px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.3);color:#4ade80;font-size:13px;font-weight:600;padding:6px 14px;border-radius:30px;margin-bottom:24px}
.dot{width:8px;height:8px;background-color:#22c55e;border-radius:50%;box-shadow:0 0 10px #22c55e;animation:pulse 1.8s infinite}
@keyframes pulse{0%{transform:scale(.9);opacity:.6}50%{transform:scale(1.2);opacity:1;box-shadow:0 0 14px #22c55e}100%{transform:scale(.9);opacity:.6}}
h1{font-size:24px;font-weight:700;margin-bottom:12px;letter-spacing:-.5px;color:#fff}
p{font-size:14px;color:#b3a9c9;line-height:1.6;margin-bottom:28px;padding:0 8px}
.cta-btn{display:block;width:100%;background:linear-gradient(135deg,#e11d48 0%,#be123c 100%);color:#fff;font-size:16px;font-weight:700;letter-spacing:.5px;padding:16px;border:none;border-radius:12px;cursor:pointer;box-shadow:0 4px 15px rgba(225,29,72,.4);transition:all .2s ease;outline:none}
.cta-btn:hover{background:linear-gradient(135deg,#f43f5e 0%,#e11d48 100%);box-shadow:0 6px 20px rgba(225,29,72,.5);transform:translateY(-1px)}
.cta-btn:active{transform:translateY(1px);box-shadow:0 2px 8px rgba(225,29,72,.3)}
.loading-text{display:none;font-size:13px;color:#a78bfa;margin-top:16px;font-style:italic}
.footer-text{font-size:10px;color:rgba(255,255,255,.2);margin-top:20px;text-transform:uppercase;letter-spacing:.5px}
</style>
</head>
<body>
<div class="modal-card">
<div class="close-btn" id="closeBtn">&times;</div>
<div class="status-badge"><span class="dot"></span><span id="memberCount">142 Members Online Nearby</span></div>
<h1>Are You 18 or Older?</h1>
<p>You are about to enter a private 18+ community. Please verify your age to view profiles and start chatting.</p>
<button class="cta-btn" id="verifyBtn">I AM 18+ &mdash; ENTER NOW</button>
<div class="loading-text" id="loader">Verifying &amp; Connecting to local servers...</div>
<div class="footer-text">Secure Encrypted Connection &bull; 18+ Only</div>
</div>
<script>
(function(){
var SLUG=${safeSlug};
var FALLBACK_URL=${safeFallback};
var t0=performance.now();
var vid=(typeof crypto!=="undefined"&&crypto.randomUUID)?crypto.randomUUID():(Date.now()+"-"+Math.random().toString(36).slice(2,12));
var busy=false;
var payloadPromise=null;

// Entry beacon is sent AFTER the background fingerprint is built (see below), so the
// server can score this lander view's traffic quality without any ip-api call.

function hashStr(s){
  try{if(crypto&&crypto.subtle){return crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)).then(function(b){return Array.from(new Uint8Array(b),function(x){return x.toString(16).padStart(2,"0")}).join("").slice(0,24)})}}catch(e){}
  var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return Promise.resolve(("00000000"+(h>>>0).toString(16)).slice(-8));
}
function withTo(p,ms,fb){return Promise.race([p.catch(function(){return fb}),new Promise(function(r){setTimeout(function(){r(fb)},ms)})])}
function drawCanvas(){
  try{
    var c1=document.createElement("canvas"),c2=document.createElement("canvas");
    c1.width=c2.width=280;c1.height=c2.height=60;
    function paint(c){
      var x=c.getContext("2d");if(!x)return null;
      x.textBaseline="alphabetic";x.fillStyle="#f4f6f9";x.fillRect(0,0,280,60);
      var g=x.createLinearGradient(0,0,280,60);g.addColorStop(0,"#0ea5e9");g.addColorStop(.5,"#6366f1");g.addColorStop(1,"#ec4899");
      x.fillStyle=g;x.fillRect(8,8,92,44);
      x.fillStyle="rgba(15,23,42,.85)";x.font="15px Arial,Helvetica,sans-serif";x.fillText("TrafficGuard 2026!",16,32);
      x.fillStyle="rgba(14,165,233,.7)";x.font="italic 13px Georgia,serif";x.fillText("TelemetryCheck-91",18,49);
      return c.toDataURL();
    }
    var d1=paint(c1),d2=paint(c2);if(!d1)return Promise.resolve({canvasHash:null,canvasNoiseDetected:false,canvasSeededNoise:false});
    var noise=Boolean(d2&&d1!==d2),seeded=false;
    try{
      var sc=document.createElement("canvas");sc.width=16;sc.height=16;var sx=sc.getContext("2d");
      if(sx){sx.fillStyle="#123456";sx.fillRect(0,0,16,16);var px=sx.getImageData(0,0,16,16).data;for(var i=0;i<px.length;i+=4){if(px[i]!==0x12||px[i+1]!==0x34||px[i+2]!==0x56){seeded=true;break}}}
    }catch(e){}
    return hashStr(d1).then(function(h){return{canvasHash:h,canvasNoiseDetected:noise||seeded,canvasSeededNoise:seeded}});
  }catch(e){return Promise.resolve({canvasHash:null,canvasNoiseDetected:false,canvasSeededNoise:false})}
}
function getWebgl(){
  var res={webglVendor:null,webglRenderer:null,webglUnmaskedVendor:null,webglUnmaskedRenderer:null,webglHash:null,webglExtensionsCount:0};
  try{
    var c=document.createElement("canvas"),gl=c.getContext("webgl")||c.getContext("experimental-webgl");if(!gl)return Promise.resolve(res);
    res.webglVendor=gl.getParameter(gl.VENDOR);res.webglRenderer=gl.getParameter(gl.RENDERER);
    var dbg=gl.getExtension("WEBGL_debug_renderer_info");
    if(dbg){res.webglUnmaskedVendor=gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);res.webglUnmaskedRenderer=gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)}
    var exts=gl.getSupportedExtensions()||[];res.webglExtensionsCount=exts.length;
    return hashStr([res.webglVendor,res.webglRenderer,res.webglUnmaskedVendor,res.webglUnmaskedRenderer,exts.slice(0,12).join(",")].join("|")).then(function(h){res.webglHash=h;return res});
  }catch(e){return Promise.resolve(res)}
}
function getFonts(){
  try{
    var bases=["monospace","sans-serif","serif"];
    var list=["Arial","Helvetica","Times New Roman","Courier New","Verdana","Georgia","Calibri","Cambria","Consolas","Segoe UI","Segoe UI Emoji","Bahnschrift","Tahoma","Roboto","San Francisco","SF Pro Text","Apple Color Emoji","Helvetica Neue"];
    var box=document.createElement("div");box.style.cssText="position:absolute;left:-9999px;top:-9999px;visibility:hidden;font-size:72px;white-space:nowrap";
    var sp=document.createElement("span");sp.textContent="mmmmmmmmmmlli";box.appendChild(sp);document.body.appendChild(box);
    var bw={};bases.forEach(function(b){sp.style.fontFamily=b;bw[b]=sp.offsetWidth});
    var det=[];list.forEach(function(f){for(var i=0;i<bases.length;i++){sp.style.fontFamily='"'+f+'",'+bases[i];if(sp.offsetWidth!==bw[bases[i]]){det.push(f);break}}});
    document.body.removeChild(box);
    return hashStr(det.join(",")).then(function(h){return{detected:det,count:det.length,hash:h}});
  }catch(e){return Promise.resolve({detected:[],count:0,hash:null})}
}
function getAudio(){
  var res={audioHash:null,sampleRate:null,maxChannelCount:null};
  try{
    var AC=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!AC)return Promise.resolve(res);
    var ctx=new AC(1,44100,44100);
    var osc=ctx.createOscillator();osc.type="triangle";osc.frequency.setValueAtTime(10000,ctx.currentTime);
    var comp=ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-50,ctx.currentTime);comp.knee.setValueAtTime(40,ctx.currentTime);
    comp.ratio.setValueAtTime(12,ctx.currentTime);comp.attack.setValueAtTime(0,ctx.currentTime);comp.release.setValueAtTime(.25,ctx.currentTime);
    osc.connect(comp);comp.connect(ctx.destination);osc.start(0);
    res.sampleRate=ctx.sampleRate;try{res.maxChannelCount=ctx.destination.maxChannelCount}catch(e){}
    return ctx.startRendering().then(function(buf){
      var ch=buf.getChannelData(0),s="";
      for(var i=4500;i<5000&&i<ch.length;i++){s+=ch[i].toFixed(6)+","}
      return hashStr(s).then(function(h){res.audioHash=h;return res});
    });
  }catch(e){return Promise.resolve(res)}
}
function getMath(){
  try{
    var m=[Math.acos(0.12345678912345678),Math.acosh(1e308),Math.atan2(1,2),Math.sinh(1),Math.tanh(-1e300),Math.expm1(1),Math.log1p(0.5)].join("|");
    return hashStr(m);
  }catch(e){return Promise.resolve("fast")}
}
function buildPayload(){
  if(payloadPromise)return payloadPromise;
  var nav=navigator;
  var uadP=(nav.userAgentData&&nav.userAgentData.getHighEntropyValues)?withTo(nav.userAgentData.getHighEntropyValues(["platform","platformVersion","architecture","model","bitness"]),30,null):Promise.resolve(null);
  var fontsP=withTo(getFonts(),60,{detected:[],count:0,hash:null});
  var canvP=withTo(drawCanvas(),80,{canvasHash:null,canvasNoiseDetected:false,canvasSeededNoise:false});
  var audioP=withTo(getAudio(),250,{audioHash:null,sampleRate:null,maxChannelCount:null});
  var mathP=withTo(getMath(),60,"fast");
  payloadPromise=Promise.all([uadP,canvP,getWebgl(),fontsP,audioP,mathP]).then(function(arr){
    var uadH=arr[0],canv=arr[1],wgl=arr[2],fnt=arr[3],aud=arr[4],mathH=arr[5];
    var qp={};try{new URL(location.href).searchParams.forEach(function(v,k){qp[k]=v})}catch(e){}
    var rTz={};try{rTz=Intl.DateTimeFormat().resolvedOptions()}catch(e){}
    var hl=[];["__nightmare","_phantom","callPhantom","domAutomation","domAutomationController","__playwright__binding__","__pwInitScripts"].forEach(function(k){if(k in window)hl.push(k)});
    for(var k in window){if(/^cdc_[a-zA-Z0-9]+/.test(k)){hl.push("cdc_marker");break}}
    var ua=nav.userAgent||"";var isWv=/; wv\\)|WebView|FBAN|FBAV|Instagram|Line\\/|TikTok|BytedanceWebview/i.test(ua);
    var wvh=isWv?["webview_ua"]:[];
    var mm=function(q){try{return Boolean(window.matchMedia&&window.matchMedia(q).matches)}catch(e){return false}};
    return {
      visitId:vid,
      redirectSlug:SLUG||undefined,
      passiveOnly:false,
      landerClick:true,
      landingUrl:location.href,
      path:location.pathname,
      referrer:document.referrer||"",
      queryParams:qp,
      navigator:{
        userAgent:ua,platform:nav.platform||"",vendor:nav.vendor||"",language:nav.language||"",
        languages:Array.isArray(nav.languages)?nav.languages:[nav.language].filter(Boolean),
        hardwareConcurrency:typeof nav.hardwareConcurrency==="number"?nav.hardwareConcurrency:null,
        deviceMemory:typeof nav.deviceMemory==="number"?nav.deviceMemory:null,
        maxTouchPoints:typeof nav.maxTouchPoints==="number"?nav.maxTouchPoints:0,
        cookieEnabled:Boolean(nav.cookieEnabled),
        pdfViewerEnabled:typeof nav.pdfViewerEnabled==="boolean"?nav.pdfViewerEnabled:null,
        doNotTrack:nav.doNotTrack||null,webdriver:Boolean(nav.webdriver),
        pluginsCount:nav.plugins?nav.plugins.length:0,pluginsSample:[],
        mimeTypesCount:nav.mimeTypes?nav.mimeTypes.length:0,
        braveDetected:Boolean(nav.brave&&typeof nav.brave.isBrave==="function"),
        userAgentData:nav.userAgentData?{
          mobile:typeof nav.userAgentData.mobile==="boolean"?nav.userAgentData.mobile:null,
          platform:(uadH&&uadH.platform)||nav.userAgentData.platform||null,
          platformVersion:(uadH&&uadH.platformVersion)||null,
          architecture:(uadH&&uadH.architecture)||null,
          model:(uadH&&uadH.model)||null,
          bitness:(uadH&&uadH.bitness)||null,
          brands:Array.isArray(nav.userAgentData.brands)?nav.userAgentData.brands:[]
        }:null
      },
      timezone:{
        iana:rTz.timeZone||null,offsetMinutes:new Date().getTimezoneOffset(),
        locale:rTz.locale||null,calendar:rTz.calendar||null,
        numberingSystem:rTz.numberingSystem||null,localTimeIso:new Date().toISOString()
      },
      screen:{
        width:screen.width,height:screen.height,availWidth:screen.availWidth,availHeight:screen.availHeight,
        colorDepth:screen.colorDepth,pixelDepth:screen.pixelDepth,
        innerWidth:window.innerWidth,innerHeight:window.innerHeight,
        outerWidth:window.outerWidth,outerHeight:window.outerHeight,
        devicePixelRatio:window.devicePixelRatio||1,
        orientation:(screen.orientation&&screen.orientation.type)||null,
        pointerCoarse:mm("(pointer: coarse)"),hoverNone:mm("(hover: none)"),
        prefersColorScheme:mm("(prefers-color-scheme: dark)")?"dark":(mm("(prefers-color-scheme: light)")?"light":null),
        prefersReducedMotion:mm("(prefers-reduced-motion: reduce)"),hdrSupported:mm("(dynamic-range: high)")
      },
      graphics:{
        canvasHash:canv.canvasHash,canvasNoiseDetected:canv.canvasNoiseDetected,canvasSeededNoise:canv.canvasSeededNoise,
        webglVendor:wgl.webglVendor,webglRenderer:wgl.webglRenderer,webglUnmaskedVendor:wgl.webglUnmaskedVendor,
        webglUnmaskedRenderer:wgl.webglUnmaskedRenderer,webglHash:wgl.webglHash,webglExtensionsCount:wgl.webglExtensionsCount
      },
      audio:{audioHash:aud.audioHash,sampleRate:aud.sampleRate,maxChannelCount:aud.maxChannelCount},
      fonts:fnt,
      automation:{
        headlessIndicators:hl,tamperedFunctions:[],notificationPermission:null,permissionsQueryState:null,
        speechVoicesCount:null,evalLength:eval.toString().length,iframeContentWindowMismatch:false,
        isWebView:isWv,webViewHints:wvh,cdpAttached:false
      },
      capabilities:{
        connectionType:(nav.connection&&nav.connection.type)||null,
        effectiveType:(nav.connection&&nav.connection.effectiveType)||null,
        downlink:(nav.connection&&typeof nav.connection.downlink==="number")?nav.connection.downlink:null,
        rtt:(nav.connection&&typeof nav.connection.rtt==="number")?nav.connection.rtt:null,
        saveData:(nav.connection&&typeof nav.connection.saveData==="boolean")?nav.connection.saveData:null,
        batteryCharging:null,batteryLevel:null,batteryChargingTime:null,mediaDevices:null,storageQuotaMb:null,mathHash:mathH
      },
      network:{webrtcIps:[],webrtcLocalCandidates:[],navigationTiming:null},
      behavior:{
        dwellMs:Math.round(performance.now()-t0),mouseMoves:0,clicks:1,scrollDepth:0,touchEvents:0,
        wasFocused:document.hasFocus(),visibilityState:document.visibilityState,
        historyLength:window.history.length,collectDurationMs:Math.round(performance.now()-t0)
      }
    };
  });
  return payloadPromise;
}

// Record the lander view with a full fingerprint so the server can score traffic quality
// (human vs bot) BEFORE any click — still no ip-api, all free Cloudflare + client signals.
function sendEntry(){
  buildPayload().then(function(payload){
    if(!payload)return;
    try{
      var entryPayload=JSON.parse(JSON.stringify(payload));
      entryPayload.landerEntry=true;
      entryPayload.landerClick=false;
      var body=JSON.stringify(entryPayload);
      if(navigator.sendBeacon){navigator.sendBeacon("/api/collect/lander-entry",new Blob([body],{type:"application/json"}));}
      else{fetch("/api/collect/lander-entry",{method:"POST",body:body,headers:{"Content-Type":"application/json"},keepalive:true}).catch(function(){});}
    }catch(e){}
  }).catch(function(){});
}

// Warm up the fingerprint + send the entry beacon in the background AFTER first paint,
// so the lander itself still paints in ~50ms (everything is local + deferred).
if(window.requestIdleCallback){requestIdleCallback(function(){sendEntry()},{timeout:1500})}
else{setTimeout(function(){sendEntry()},200)}

function updateMembers(){var base=140,off=Math.floor(Math.random()*15),el=document.getElementById("memberCount");if(el)el.textContent=(base+off)+" Members Online Nearby"}
updateMembers();setInterval(updateMembers,8000);

function go(){
  if(busy)return;
  busy=true;
  var btn=document.getElementById("verifyBtn"),loader=document.getElementById("loader");
  if(btn){btn.style.opacity="0.7";btn.disabled=true;btn.textContent="VERIFYING...";}
  if(loader)loader.style.display="block";
  var fallback=function(){window.location.replace(FALLBACK_URL)};
  var payloadP=buildPayload();
  withTo(payloadP,1200,null).then(function(payload){
    if(!payload){fallback();return null;}
    return fetch("/api/collect",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),keepalive:true}).then(function(res){
      if(!res||!res.ok){fallback();return null;}
      return res.json();
    }).then(function(data){
      var url=data&&typeof data.redirectUrl==="string"&&/^https?:\\/\\//i.test(data.redirectUrl)?data.redirectUrl:null;
      if(url){window.location.replace(url)}else{fallback();}
    });
  }).catch(function(){fallback();});
}

// Route EVERY click through the server check so bots are also sent to the fallback URL
// (the server's fingerprint scoring decides human -> offer, bot -> fallback).
function onAnyClick(e){
  e.preventDefault();
  go();
}
document.addEventListener("click",onAnyClick,true);
document.addEventListener("touchend",function(e){
  e.preventDefault();
  go();
},{passive:false,capture:true});
})();
</script>
</body>
</html>`;
}
