import { useState } from 'react';
import { Download, ExternalLink, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-control text-xs font-semibold text-slate-900 hover:text-slate-950 transition-all whitespace-nowrap shrink-0"
        title="Install AETHER as a native-style app on this device"
      >
        <Download className="w-3.5 h-3.5 text-sky-700" />
        <span className="hidden md:inline">Install App</span>
      </button>
    );
  }

  if (isIOS || isInIframe) {
    const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full glass-control text-xs font-medium text-slate-800 hover:text-slate-950 transition-all whitespace-nowrap shrink-0"
          title="Install AETHER on iPhone, Mac, Windows, or Android"
        >
          <Smartphone className="w-3.5 h-3.5 text-sky-700" />
          <span className="hidden lg:inline">Install</span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-md p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-md glass-modal rounded-[28px] p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-950">
                    Install AETHER on Any Device
                  </h3>
                  <p className="text-xs text-slate-700 mt-1">
                    Run AETHER full-screen with native microphone access on iPhone, iPad, Mac, Windows, or Android.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1.5 rounded-full hover:bg-white/50 text-slate-700"
                  aria-label="Close install guide"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe && (
                <div className="rounded-2xl bg-sky-500/12 border border-sky-500/30 p-3.5 space-y-2.5 text-xs text-slate-900">
                  <div className="font-semibold text-sky-950">
                    Step 1 — Open Standalone Window (Unlocks Mic & Install)
                  </div>
                  <p className="text-slate-800 leading-relaxed">
                    Embedded previews can block microphone permission and app installation. Open AETHER directly in its own browser tab first:
                  </p>
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Full Standalone App</span>
                  </a>
                </div>
              )}

              <div className="space-y-2.5 text-xs text-slate-800">
                <div className="rounded-2xl bg-white/55 border border-white/75 p-3.5 space-y-1">
                  <div className="font-semibold text-slate-950 flex items-center gap-1.5">
                    <Share className="w-3.5 h-3.5 text-sky-700" />
                    iPhone & iPad (Safari)
                  </div>
                  <p>
                    Tap the <strong>Share</strong> icon in Safari, scroll down, and tap{' '}
                    <strong>Add to Home Screen</strong>.
                  </p>
                </div>

                <div className="rounded-2xl bg-white/55 border border-white/75 p-3.5 space-y-1">
                  <div className="font-semibold text-slate-950 flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-sky-700" />
                    Mac, Windows & Android (Chrome / Edge)
                  </div>
                  <p>
                    Click the <strong>Install App</strong> icon in the address bar or use the{' '}
                    <strong>Install App</strong> button in AETHER Settings.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-5 left-5 z-50 glass-modal rounded-full px-4 py-2 flex items-center gap-2 text-xs font-medium text-amber-950 border-amber-500/40"
      role="status"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-700" />
      <span>Offline Mode — Cached workspace shell active</span>
    </div>
  );
}
