function escapeHtmlAttr(val: string): string {
  return val
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Generates an ultra-lightweight (~4 KB) standalone HTML + vanilla JS redirect gate.
 * Eliminates ~350 KB Next.js/React JS download & hydration delay on /r/<slug> so PopAds
 * popunders reach /api/collect and start redirecting within ~100–250ms.
 */
export function buildFastGateHtml(slug?: string): string {
  const safeSlug = slug ? escapeHtmlAttr(slug) : "";
  const noscriptSrc = slug
    ? `/api/collect/noscript?slug=${encodeURIComponent(slug)}`
    : "/api/collect/noscript";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="referrer" content="strict-origin-when-cross-origin" />
<link rel="icon" href="data:," />
<title>Redirecting...</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#fff;color:#334155;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px}
p{margin:0;font-size:14px;font-weight:500}
a#ptg-fb{display:none;background:#0f172a;color:#fff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 20px;border-radius:8px}
</style>
</head>
<body>
<p>Redirecting, please wait...</p>
<a id="ptg-fb" href="#" referrerpolicy="strict-origin-when-cross-origin">Continue to Destination &rarr;</a>
<noscript><img src="${noscriptSrc}" alt="" width="1" height="1" style="position:absolute;width:1px;height:1px;opacity:0" /></noscript>
<script>
(function(){
var t0=performance.now();
var slug=${JSON.stringify(slug || "")};
var vid=(typeof crypto!=="undefined"&&crypto.randomUUID)?crypto.randomUUID():(Date.now()+"-"+Math.random().toString(36).slice(2,12));
var redirectStartedAt=0;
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
// Per-CPU floating-point precision. Distinct between SoC/CPU families even on the same
// browser+model line, so it adds real per-device entropy (not just per-model).
function getMath(){
  try{
    var m=[Math.acos(0.12345678912345678),Math.acosh(1e308),Math.atan2(1,2),Math.sinh(1),Math.tanh(-1e300),Math.expm1(1),Math.log1p(0.5)].join("|");
    return hashStr(m);
  }catch(e){return Promise.resolve("fast")}
}
function getVoices(){
  try{if(!("speechSynthesis" in window)||typeof window.speechSynthesis.getVoices!=="function")return 0;return window.speechSynthesis.getVoices().length||0}catch(e){return 0}
}
function getMedia(){
  try{
    if(!navigator.mediaDevices||typeof navigator.mediaDevices.enumerateDevices!=="function")return Promise.resolve(null);
    return withTo(navigator.mediaDevices.enumerateDevices().then(function(ds){
      var c={audioinput:0,videoinput:0,audiooutput:0};ds.forEach(function(d){if(d&&c[d.kind]!==undefined)c[d.kind]++});return c;
    }),120,null);
  }catch(e){return Promise.resolve(null)}
}
function getPerm(){
  try{
    if(!navigator.permissions||typeof navigator.permissions.query!=="function")return Promise.resolve(null);
    return withTo(navigator.permissions.query({name:"notifications"}).then(function(r){return r&&r.state||null}),120,null);
  }catch(e){return Promise.resolve(null)}
}
function getIframeMismatch(){
  try{
    var f=document.createElement("iframe");f.style.display="none";document.body.appendChild(f);
    var iw=f.contentWindow;var pw=navigator.webdriver;var iw2=iw&&iw.navigator?iw.navigator.webdriver:undefined;
    var bad=Boolean(typeof pw==="boolean"&&typeof iw2==="boolean"&&pw!==iw2);f.remove();return bad;
  }catch(e){return false}
}
function sendStatus(st){
  var b=JSON.stringify({visitId:vid,status:st,dwellMs:Math.max(0,Math.round(performance.now()-t0)),redirectStartedMs:redirectStartedAt>0?Math.max(0,Math.round(redirectStartedAt-t0)):undefined});
  if(navigator.sendBeacon)navigator.sendBeacon("/api/collect/redirect-status",new Blob([b],{type:"application/json"}));
  else fetch("/api/collect/redirect-status",{method:"POST",body:b,headers:{"Content-Type":"application/json"},keepalive:true}).catch(function(){});
}
var nav=navigator;
var uadP=(nav.userAgentData&&nav.userAgentData.getHighEntropyValues)?withTo(nav.userAgentData.getHighEntropyValues(["platform","platformVersion","architecture","model","bitness"]),30,null):Promise.resolve(null);
var fontsP=withTo(getFonts(),60,{detected:[],count:0,hash:null});
var canvP=withTo(drawCanvas(),80,{canvasHash:null,canvasNoiseDetected:false,canvasSeededNoise:false});
var audioP=withTo(getAudio(),250,{audioHash:null,sampleRate:null,maxChannelCount:null});
var mathP=withTo(getMath(),60,"fast");
Promise.all([uadP,canvP,getWebgl(),fontsP,audioP,mathP,getMedia(),getPerm()]).then(function(arr){
  var uadH=arr[0],canv=arr[1],wgl=arr[2],fnt=arr[3],aud=arr[4],mathH=arr[5],media=arr[6],permN=arr[7];
  var qp={};try{new URL(location.href).searchParams.forEach(function(v,k){qp[k]=v})}catch(e){}
  var rTz={};try{rTz=Intl.DateTimeFormat().resolvedOptions()}catch(e){}
  var voices=getVoices();var iframeMismatch=getIframeMismatch();
  var notifP=(typeof Notification!=="undefined"&&Notification.permission)?Notification.permission:null;
  var hl=[];["__nightmare","_phantom","callPhantom","__playwright__binding__","__pwInitScripts","__selenium_unwrapped","__webdriver_evaluate","__driver_evaluate","__fxdriver_evaluate","__fxdriver_unwrapped","_Selenium_IDE_Recorder"].forEach(function(k){try{if(window[k]!==undefined&&window[k]!==null)hl.push(k)}catch(e){}});
  try{var docKeys=Object.keys(document||{});for(var di=0;di<docKeys.length;di++){var dk=docKeys[di];if(/^\$cdc_|^\$chrome_asyncScriptInfo$/.test(dk)) {hl.push("doc_"+dk);break;}}}catch(e){}
  try{Object.keys(window).forEach(function(k){if(hl.indexOf("cdc_marker")===-1&&/^cdc_[a-zA-Z0-9]{10,}_[A-Za-z]+$/.test(k)&&window[k]&&typeof window[k]==="object")hl.push("cdc_marker")})}catch(e){}
  var ua=nav.userAgent||"";var isWv=/; wv\\)|WebView|FBAN|FBAV|Instagram|Line\\/|TikTok|BytedanceWebview/i.test(ua);
  var wvh=isWv?["webview_ua"]:[];
  var mm=function(q){try{return Boolean(window.matchMedia&&window.matchMedia(q).matches)}catch(e){return false}};
  var payload={
    visitId:vid,
    redirectSlug:slug||undefined,
    passiveOnly:false,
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
      headlessIndicators:hl,tamperedFunctions:[],notificationPermission:notifP,permissionsQueryState:permN,
      speechVoicesCount:voices,evalLength:eval.toString().length,iframeContentWindowMismatch:iframeMismatch,
      isWebView:isWv,webViewHints:wvh,cdpAttached:false
    },
    capabilities:{
      connectionType:(nav.connection&&nav.connection.type)||null,
      effectiveType:(nav.connection&&nav.connection.effectiveType)||null,
      downlink:(nav.connection&&typeof nav.connection.downlink==="number")?nav.connection.downlink:null,
      rtt:(nav.connection&&typeof nav.connection.rtt==="number")?nav.connection.rtt:null,
      saveData:(nav.connection&&typeof nav.connection.saveData==="boolean")?nav.connection.saveData:null,
      batteryCharging:null,batteryLevel:null,batteryChargingTime:null,mediaDevices:media,storageQuotaMb:null,mathHash:mathH
    },
    network:{webrtcIps:[],webrtcLocalCandidates:[],navigationTiming:null},
    behavior:{
      dwellMs:Math.round(performance.now()-t0),mouseMoves:0,clicks:0,scrollDepth:0,touchEvents:0,
      wasFocused:document.hasFocus(),visibilityState:document.visibilityState,
      historyLength:window.history.length,collectDurationMs:Math.round(performance.now()-t0)
    }
  };
  var collectFetch=fetch("/api/collect",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),keepalive:true});
  return withTo(collectFetch,8000,null);
}).then(function(res){
  if(!res||!res.ok)return null;return res.json();
}).then(function(data){
  var url=data&&typeof data.redirectUrl==="string"&&/^https?:\\/\\//i.test(data.redirectUrl)?data.redirectUrl:null;
  if(!url){showStuckFallback();return;}
  var confirmed=false,retryBound=false,stallTimer=0;
  function onHide(){
    if(confirmed)return;confirmed=true;if(stallTimer)clearTimeout(stallTimer);
    sendStatus(document.visibilityState==="hidden"&&retryBound?"closed_before_visible":"navigated");
  }
  window.addEventListener("pagehide",onHide,{once:true});
  var fb=document.getElementById("ptg-fb");
  if(fb){fb.href=url;fb.onclick=function(){sendStatus("clicked_fallback")};}
  try{sessionStorage.setItem("ptg_recent_gate",String(Date.now()))}catch(e){}
  redirectStartedAt=performance.now();
  // Record the exact redirect-start timing immediately (beacon survives navigation),
  // independent of whether a later pagehide/navigated confirmation arrives.
  sendStatus("redirecting");
  window.location.replace(url);
  stallTimer=setTimeout(function(){
    if(confirmed)return;
    sendStatus(document.visibilityState==="hidden"?"waiting_visible":"blocked_or_stalled");
    if(fb)fb.style.display="inline-block";
    if(!retryBound){
      retryBound=true;
      var retry=function(){if(!confirmed&&(document.visibilityState==="visible"||document.hasFocus())){document.removeEventListener("visibilitychange",retry);window.removeEventListener("focus",retry);redirectStartedAt=performance.now();sendStatus("redirecting");window.location.replace(url)}};
      document.addEventListener("visibilitychange",retry);window.addEventListener("focus",retry);
    }
  },1000);
}).catch(function(){showStuckFallback();});
function showStuckFallback(){
  var fb=document.getElementById("ptg-fb");
  if(!fb)return;
  var p=document.querySelector("body p");
  if(p)p.textContent="Taking longer than usual. Please continue below.";
  fb.href="/blog";
  fb.onclick=function(){sendStatus("clicked_fallback")};
  fb.style.display="inline-block";
}
})();
</script>
</body>
</html>`;
}
