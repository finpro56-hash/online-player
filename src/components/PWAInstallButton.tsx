import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg border border-[#3B82F6]/40 bg-[#1A1E29] px-3.5 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6] hover:bg-[#232838] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-[#252A38] bg-[#1A1E29] px-3.5 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Download className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-sm rounded-xl border border-[#252A38] bg-[#13161E] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <h2 id="ios-install-title" className="font-display text-lg font-semibold text-[#F3F5F9]">
                  Install on iPhone or iPad
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close iOS install instructions"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#949EAE] transition-colors hover:bg-[#1A1E29] hover:text-[#F3F5F9]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-[#CBD2DF]">
                <li className="flex items-center gap-2.5">
                  <span className="font-mono text-xs text-[#60A5FA]">01.</span>
                  <span>
                    Tap the <Share className="mx-0.5 inline h-4 w-4 text-[#60A5FA]" aria-hidden="true" /> <strong>Share</strong> button in Safari.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="font-mono text-xs text-[#60A5FA]">02.</span>
                  <span>Scroll down and select <strong>Add to Home Screen</strong>.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full rounded-lg bg-[#3B82F6] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2563EB] min-h-[44px]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
