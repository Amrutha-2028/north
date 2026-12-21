import { useSyncExternalStore } from "react";

/*
  "Add to home screen" support. Chrome/Edge/Android fire beforeinstallprompt,
  which we keep so a button can trigger it later. iOS Safari has no prompt, so
  the UI shows Share → Add to Home Screen instructions instead.
*/

let deferredPrompt = null;
let installed = false;
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  installed =
    window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    emit();
  });

  window.addEventListener("appinstalled", () => {
    installed = true;
    deferredPrompt = null;
    emit();
  });
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

let snapshot = { canPrompt: false, installed: false };
const getSnapshot = () => {
  const canPrompt = Boolean(deferredPrompt);
  if (snapshot.canPrompt !== canPrompt || snapshot.installed !== installed) {
    snapshot = { canPrompt, installed };
  }
  return snapshot;
};

export function useInstall() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const promptInstall = async () => {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    emit();
    return choice?.outcome === "accepted";
  };

  const platform = detectPlatform();
  return { ...state, isIOS: platform === "ios", platform, help: INSTALL_HELP[platform], promptInstall };
}

/*
  Which install path this browser has. Chrome, Edge, Brave, Opera and Samsung
  Internet fire beforeinstallprompt (one click). The others need a manual step,
  so the install bar shows the exact menu path instead.
*/
export function detectPlatform(ua = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  const touchMac = typeof navigator !== "undefined" && navigator.maxTouchPoints > 1 && /macintosh/i.test(ua);
  if (/iphone|ipad|ipod/i.test(ua) || touchMac) return "ios";
  if (/android/i.test(ua)) return /firefox/i.test(ua) ? "android-firefox" : "android";
  if (/firefox/i.test(ua)) return "firefox";
  if (/edg\//i.test(ua)) return "edge";
  if (/chrome|chromium|crios/i.test(ua)) return "chrome";
  if (/safari/i.test(ua) && /macintosh/i.test(ua)) return "mac-safari";
  return "other";
}

export const INSTALL_HELP = {
  ios: "In Safari, tap Share, then Add to Home Screen.",
  android: "Open the browser menu (⋮) and tap Install app or Add to Home screen.",
  "android-firefox": "Open the menu (⋮) and tap Install.",
  chrome: "Click the install icon at the right of the address bar, or open ⋮ → Cast, save and share → Install page as app.",
  edge: "Click the app icon in the address bar, or open … → Apps → Install this site as an app.",
  "mac-safari": "In Safari, open File → Add to Dock.",
  firefox: "Firefox on desktop can't install web apps. Open North in Chrome, Edge or Safari to install it.",
  other: "Use your browser's Install or Add to Home Screen option.",
};
