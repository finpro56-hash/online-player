import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Space / K', action: 'Play or pause video' },
  { key: '← / J', action: 'Rewind 10 seconds' },
  { key: '→ / L', action: 'Forward 10 seconds' },
  { key: '↑ / ↓', action: 'Adjust volume by 10%' },
  { key: 'M', action: 'Mute or unmute audio' },
  { key: 'F', action: 'Toggle fullscreen' },
  { key: 'P', action: 'Toggle Picture-in-Picture' },
  { key: 'O', action: 'Open video from device' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#252A38] bg-[#13161E] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#252A38] pb-4">
          <h2 id="shortcuts-dialog-title" className="font-display text-lg font-semibold text-[#F3F5F9]">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#949EAE] transition-colors hover:bg-[#1A1E29] hover:text-[#F3F5F9]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <dl className="mt-4 divide-y divide-[#252A38]/70">
          {SHORTCUTS.map((item) => (
            <div key={item.key} className="flex items-center justify-between py-2.5 text-sm">
              <dt className="text-[#CBD2DF]">{item.action}</dt>
              <dd className="font-mono text-xs text-[#60A5FA]">{item.key}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
};
