import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Plus, Trash2 } from 'lucide-react';

export interface TrackMenuItem {
  id: string;
  label: string;
  meta?: string;
  removable?: boolean;
  loading?: boolean;
}

interface TrackMenuProps {
  buttonLabel: string;
  ariaLabel: string;
  title: string;
  icon: React.ReactNode;
  items: TrackMenuItem[];
  activeId: string;
  disabled: boolean;
  loading?: boolean;
  addLabel: string;
  onSelect: (id: string) => void;
  onRemove?: (id: string) => void;
  onAdd: () => void;
  testId?: string;
}

export const TrackMenu: React.FC<TrackMenuProps> = ({
  buttonLabel,
  ariaLabel,
  title,
  icon,
  items,
  activeId,
  disabled,
  loading = false,
  addLabel,
  onSelect,
  onRemove,
  onAdd,
  testId,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid={testId}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={loading || undefined}
        title={title}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px] ${
          open
            ? 'border-[#3B82F6] bg-[#22283A] text-[#F3F5F9]'
            : 'border-[#252A38] bg-[#1A1E29] text-[#F3F5F9] hover:border-[#3B82F6]/60'
        }`}
      >
        {icon}
        <span>{buttonLabel}</span>
      </button>

      {open && !disabled && (
        <div
          role="menu"
          aria-label={ariaLabel}
          className="absolute right-0 bottom-full z-40 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-[#252A38] bg-[#13161E] p-2 shadow-2xl"
        >
          <div className="cinema-scroll max-h-60 space-y-1 overflow-y-auto">
            {items.map((item) => {
              const isSelected = item.id === activeId;
              return (
                <div
                  key={item.id}
                  className={`flex items-stretch gap-1 rounded-lg transition-colors ${
                    isSelected ? 'bg-[#1D2436]' : 'hover:bg-[#1A1E29]'
                  }`}
                >
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      onSelect(item.id);
                      setOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#3B82F6]"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center ${
                        item.loading || isSelected ? 'text-[#60A5FA]' : 'text-transparent'
                      }`}
                    >
                      {item.loading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-[#F3F5F9]">
                        {item.label}
                      </span>
                      {item.meta && (
                        <span className="block truncate text-[11px] text-[#949EAE]">
                          {item.meta}
                        </span>
                      )}
                    </span>
                  </button>
                  {item.removable && onRemove && (
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      aria-label={`Remove ${item.label}`}
                      className="flex w-9 shrink-0 items-center justify-center rounded-r-lg text-[#707A8B] transition-colors hover:bg-[#242938] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-2 border-t border-[#252A38] pt-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onAdd();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#252A38] bg-[#1A1E29] px-3 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6]/60 hover:bg-[#22283A] min-h-[38px]"
            >
              <Plus className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
              <span>{addLabel}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
