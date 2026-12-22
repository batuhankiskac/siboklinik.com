// Consent'ten bağımsız anonim sayaç istemcisi. Çerez veya tanımlayıcı yok;
// gclid/gbraid/wbraid değerleri asla okunmaz ya da gönderilmez.
import {
  classifySource,
  type ContactSource,
  type PayloadEventName,
} from "./contact-stats";

const ENDPOINT = "/api/olcum";
const SRC_KEY = "olcum_src";
const LANDING_KEY = "olcum_landing";

interface SourceInfo {
  source: ContactSource;
  campaign?: string;
  // Page where the visit started.
  entry?: string;
}

let memorySource: SourceInfo | null = null;
let memoryLanded = false;
let lastViewPath = "";

function readStore(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStore(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // sessionStorage kullanılamıyorsa bellekte tutulur.
  }
}

function getSource(): SourceInfo {
  if (memorySource) return memorySource;
  const stored = readStore(SRC_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as SourceInfo;
      if (parsed && typeof parsed.source === "string") {
        memorySource = parsed;
        return parsed;
      }
    } catch {
      // Bozuk kayıt yeniden sınıflandırılır.
    }
  }
  const info: SourceInfo = classifySource(
    window.location.search,
    document.referrer,
    window.location.hostname,
  );
  info.entry = window.location.pathname;
  memorySource = info;
  writeStore(SRC_KEY, JSON.stringify(info));
  return info;
}

export function sendContactEvent(event: PayloadEventName, path = window.location.pathname) {
  try {
    const { source, campaign, entry } = getSource();
    const clicked = event === "phone" || event === "whatsapp";
    const body = JSON.stringify({
      event,
      source,
      ...(campaign ? { campaign } : {}),
      ...(clicked && entry ? { entry } : {}),
      path,
    });
    if (
      typeof navigator.sendBeacon === "function" &&
      navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "text/plain" }))
    ) {
      return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      body,
      keepalive: true,
      headers: { "Content-Type": "text/plain" },
    }).catch(() => {});
  } catch {
    // Sayaç hiçbir zaman sayfayı bozmamalı.
  }
}

// Oturumda en fazla bir kez landing gönderir.
export function trackLandingOnce() {
  if (memoryLanded || readStore(LANDING_KEY)) return;
  memoryLanded = true;
  writeStore(LANDING_KEY, "1");
  sendContactEvent("landing");
}

// One count for every page that is shown, also after a client-side navigation.
export function trackPageView(path = window.location.pathname) {
  // A page the browser loads in advance may never be shown.
  if ((document as Document & { prerendering?: boolean }).prerendering) {
    document.addEventListener("prerenderingchange", () => trackPageView(path), { once: true });
    return;
  }
  if (path === lastViewPath) return;
  lastViewPath = path;
  sendContactEvent("view", path);
}
