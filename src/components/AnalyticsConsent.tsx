"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import ContactClickTracker from "@/components/ContactClickTracker";
import { gtag, loadGtm } from "@/lib/analytics";
import {
  CONSENT_DEFAULT_SCRIPT,
  CONSENT_STORAGE_KEY,
  consentPayload,
  OPEN_CONSENT_EVENT,
} from "@/lib/consent";
import styles from "./AnalyticsConsent.module.css";

type ConsentState = "accepted" | "rejected" | null;

const TITLE_ID = "analytics-consent-title";
const DESCRIPTION_ID = "analytics-consent-description";

function updateConsent(value: Exclude<ConsentState, null>) {
  gtag(
    "consent",
    "update",
    consentPayload(value === "accepted" ? "granted" : "denied"),
  );
}

// localStorage erişilemediğinde (ör. Safari gizli mod) tercih bellekte tutulur.
let memoryConsent: ConsentState = null;
const listeners = new Set<() => void>();

function readConsent(): ConsentState {
  try {
    const saved = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (saved === "accepted" || saved === "rejected") return saved;
  } catch {}
  return memoryConsent;
}

function writeConsent(value: Exclude<ConsentState, null>) {
  memoryConsent = value;
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, value);
  } catch {}
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  // Başka sekmede verilen tercih bu sekmedeki GTM'e de iletilir. Consent update,
  // listener'dan önce yazılmalıdır: listener bileşeni hemen yeniden çizer ve
  // kabul edilmiş tercih gtm.js'i yükler.
  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === CONSENT_STORAGE_KEY &&
      (event.newValue === "accepted" || event.newValue === "rejected")
    ) {
      updateConsent(event.newValue);
    }
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export default function AnalyticsConsent() {
  const consent = useSyncExternalStore<ConsentState | "unknown">(
    subscribe,
    readConsent,
    () => "unknown",
  );
  // true: alt bilgideki "Çerez tercihleri" ile açılmış modal panel.
  // false: ilk ziyarette görünen, odak almayan banner.
  const [showPreferences, setShowPreferences] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const closePanel = useCallback(() => setShowPreferences(false), []);

  useEffect(() => {
    const open = () => {
      // Panel zaten açıksa odak geri dönüş öğesi değiştirilmez.
      if (panelRef.current) return;
      const active = document.activeElement;
      returnFocusRef.current = active instanceof HTMLElement ? active : null;
      setShowPreferences(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  // Going back leaves the page the dialog was opened on.
  useEffect(() => {
    const close = () => {
      returnFocusRef.current = null;
      setShowPreferences(false);
    };
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, []);

  // Panel açılınca odak içindeki ilk düğmeye (Kapat) taşınır ve sayfanın geri
  // kalanı etkisizleşir; kapanınca odak paneli açan öğeye döner.
  useEffect(() => {
    const panel = panelRef.current;
    if (!showPreferences || !panel) return;
    const inertSiblings = Array.from(panel.parentElement?.children ?? []).filter(
      (sibling): sibling is HTMLElement =>
        sibling !== panel && sibling instanceof HTMLElement && !sibling.inert,
    );
    inertSiblings.forEach((sibling) => {
      sibling.inert = true;
    });
    panel.querySelector<HTMLElement>("button")?.focus();
    return () => {
      inertSiblings.forEach((sibling) => {
        sibling.inert = false;
      });
      const target = returnFocusRef.current;
      returnFocusRef.current = null;
      if (target?.isConnected) target.focus();
    };
  }, [showPreferences]);

  // Modal panelde Escape ile kapanır ve Tab odağı panel içinde döngüye girer.
  useEffect(() => {
    if (!showPreferences) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closePanel();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]"),
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const outside = !panel.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showPreferences, closePanel]);

  // The layout's inline script does not run when React creates the layout in the
  // browser (404 of a detail page). It defines window.gtag; without it the same
  // script is added here, before GTM can load.
  useEffect(() => {
    if ("gtag" in window) return;
    const script = document.createElement("script");
    script.textContent = CONSENT_DEFAULT_SCRIPT;
    document.head.appendChild(script);
  }, []);

  // Kabul edilmiş tercih (bu sayfada veya başka sekmede) GTM'i yükler.
  useEffect(() => {
    if (consent === "accepted") loadGtm();
  }, [consent]);

  const choose = (value: Exclude<ConsentState, null>) => {
    updateConsent(value);
    writeConsent(value);
    closePanel();
  };

  const isDialog = showPreferences;
  const visible = consent !== "unknown" && (consent === null || isDialog);

  const body = (
    <>
      <div className={styles.header}>
        <h2 id={TITLE_ID} className={styles.title}>
          Çerez tercihleri
        </h2>
        {isDialog && (
          <button type="button" className={styles.close} onClick={closePanel}>
            Kapat
          </button>
        )}
      </div>
      <p id={DESCRIPTION_ID}>
        Site deneyimini ve reklam dönüşümlerini ölçmek için isteğe bağlı analiz
        çerezleri kullanıyoruz. Ayrıntılar ve haklarınız için{" "}
        {/* The dialog must not stay open over the policy page, and a later choice
            there must not move the focus back to the footer. */}
        <Link
          href="/gizlilik"
          prefetch={false}
          onClick={() => {
            returnFocusRef.current = null;
            setShowPreferences(false);
          }}
        >
          Gizlilik ve Çerez Politikası
        </Link>{" "}
        sayfasını inceleyebilirsiniz.
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => choose("rejected")}
        >
          Reddet
        </button>
        <button
          type="button"
          className={styles.primary}
          onClick={() => choose("accepted")}
        >
          Kabul Et
        </button>
      </div>
    </>
  );

  return (
    <>
      <ContactClickTracker />
      {visible &&
        (isDialog ? (
          <div
            ref={panelRef}
            className={styles.banner}
            role="dialog"
            aria-modal="true"
            aria-labelledby={TITLE_ID}
            aria-describedby={DESCRIPTION_ID}
          >
            {body}
          </div>
        ) : (
          <aside
            className={styles.banner}
            aria-labelledby={TITLE_ID}
            aria-describedby={DESCRIPTION_ID}
          >
            {body}
          </aside>
        ))}
    </>
  );
}
