import React, { useMemo, useState } from 'react';
import { History, Search, Trash2 } from 'lucide-react';
import {
  computeProgressPercent,
  filterRecentVideos,
  formatTime,
  type VideoRecord,
} from '../utils/videoPersistence';

interface RecentLibraryProps {
  items: VideoRecord[];
  activeVideoId: string | null;
  onSelectRecord: (record: VideoRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
}

export const RecentLibrary: React.FC<RecentLibraryProps> = ({
  items,
  activeVideoId,
  onSelectRecord,
  onDeleteRecord,
  onClearAll,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(
    () => filterRecentVideos(items, searchQuery),
    [items, searchQuery],
  );

  return (
    <aside
      id="recent-library"
      aria-label="Recent Videos"
      className="flex flex-col rounded-xl border border-[#252A38] bg-[#13161E] p-4 lg:max-h-[calc(100vh-112px)]"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="font-display text-base font-semibold text-[#F3F5F9]">Recent Videos</h2>
          <span className="font-mono text-xs tabular-nums text-[#949EAE]">{items.length}</span>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-medium text-[#949EAE] transition-colors hover:text-[#F3F5F9] whitespace-nowrap shrink-0 min-h-[36px] px-2"
          >
            Clear all
          </button>
        )}
      </div>

      {items.length > 0 && (
        <div className="relative mt-3">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#707A8B]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter recent videos..."
            aria-label="Filter recent videos"
            className="w-full rounded-lg border border-[#252A38] bg-[#0B0D12] py-2 pr-3 pl-9 text-xs text-[#F3F5F9] placeholder-[#707A8B] focus:border-[#3B82F6] focus:outline-none min-h-[40px]"
          />
        </div>
      )}

      <div className="cinema-scroll mt-3 flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <History className="mb-3 h-7 w-7 text-[#4A5365]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#CBD2DF]">No playback history yet</p>
            <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-[#707A8B]">
              Videos you play are remembered here with their exact resume timestamp.
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#707A8B]">
            No videos matching "{searchQuery}"
          </p>
        ) : (
          <ul className="space-y-2" data-testid="recent-videos-list">
            {filteredItems.map((item) => {
              const pct = computeProgressPercent(item.currentTime, item.duration);
              const isActive = item.id === activeVideoId;

              return (
                <li
                  key={item.id}
                  className={`group flex items-stretch gap-1 rounded-lg border transition-colors ${
                    isActive
                      ? 'border-[#3B82F6]/60 bg-[#1A1E29]'
                      : 'border-[#252A38] bg-[#161923] hover:border-[#3B82F6]/40 hover:bg-[#1A1E29]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectRecord(item)}
                    className="min-w-0 flex-1 p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#3B82F6]"
                  >
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-[#F3F5F9]">
                      {item.name}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#949EAE]">
                      <span>
                        {formatTime(item.currentTime)} / {formatTime(item.duration)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        {item.handle ? 'Instant Resume' : 'Re-select File'}
                      </span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#252A38]">
                      <div
                        className="h-full rounded-full bg-[#3B82F6] transition-all duration-150"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRecord(item.id)}
                    aria-label={`Remove ${item.name} from history`}
                    title="Remove from history"
                    className="flex w-10 shrink-0 items-center justify-center rounded-r-lg text-[#707A8B] transition-colors hover:bg-[#222736] hover:text-rose-400 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#3B82F6]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
};
