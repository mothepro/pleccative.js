// Google Tag Manager for the public demo site.
//
// It only runs on the public site: never on localhost or inside an embedding
// page, and not for visitors whose browser sends Global Privacy Control or Do
// Not Track. Google Analytics itself is set up inside the Tag Manager container.

export const GTM_ID = "GTM-P9PGFBCK";

const host = location.hostname;
const onLiveSite = host === "pleccative.js.org" || host.endsWith(".github.io");
const optedOut = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
let framed;
try {
  framed = window.top !== window.self;
} catch {
  framed = true;
}

export const enabled = Boolean(GTM_ID) && onLiveSite && !optedOut && !framed;

if (enabled) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_ID)}`;
  document.head.append(s);
}

/** Push a custom event to the data layer, such as track("select_example", { example: "powers" }). No-op when off. */
export function track(name, params = {}) {
  if (enabled) window.dataLayer.push({ event: name, ...params });
}
