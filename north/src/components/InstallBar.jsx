import { useState } from "react";
import { useInstall } from "../lib/install";
import "./InstallBar.css";

const DISMISS_KEY = "north:install-bar-dismissed";

function readDismissed() {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * A slim bar above the navbar offering North as an installed app: its own
 * window and dock/home-screen icon, no browser tabs or website link, and it
 * works offline. One click where the browser supports it, exact steps where
 * it doesn't. Hidden once installed or dismissed.
 */
function InstallBar() {
  const install = useInstall();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [showHelp, setShowHelp] = useState(false);
  const [status, setStatus] = useState("");

  if (install.installed || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Storage blocked: the bar just comes back next visit.
    }
  };

  const onInstall = async () => {
    if (install.canPrompt) {
      const accepted = await install.promptInstall();
      setStatus(accepted ? "Installing North…" : "");
      return;
    }
    setShowHelp((open) => !open);
  };

  return (
    <div className="install-bar" role="region" aria-label="Install North as an app">
      <div className="install-bar-inner">
        <img src="/icons/icon-192.png" alt="" width="22" height="22" className="install-bar-icon" />
        <p className="install-bar-text">
          <strong>Get the North app.</strong>{" "}
          <span>Opens in its own window with no website link, sits in your dock or home screen, and works offline.</span>
        </p>
        <div className="install-bar-actions">
          <button type="button" className="install-bar-button" onClick={onInstall} aria-expanded={install.canPrompt ? undefined : showHelp}>
            {install.canPrompt ? "Install app" : "How to install"}
          </button>
          <button type="button" className="install-bar-close" onClick={dismiss} aria-label="Hide the install bar">
            ×
          </button>
        </div>
      </div>
      {(showHelp || status) && (
        <p className="install-bar-help" role="status">
          {status || install.help}
        </p>
      )}
    </div>
  );
}

export default InstallBar;
