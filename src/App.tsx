import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen, Play } from 'lucide-react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RecentLibrary } from './components/RecentLibrary';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VideoStage } from './components/VideoStage';
import {
  clearVideoRecords,
  computeResumeTime,
  deleteVideoRecord,
  formatTime,
  getAllVideoRecords,
  getVideoRecord,
  makeFileFingerprint,
  saveVideoRecord,
  srtToVtt,
  type VideoRecord,
} from './utils/videoPersistence';

interface LaunchQueueParams {
  files?: FileSystemFileHandle[];
}

interface WindowWithLaunchQueue extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<FileSystemFileHandle[]>;
  launchQueue?: {
    setConsumer: (consumer: (params: LaunchQueueParams) => void | Promise<void>) => void;
  };
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fallbackFileInputRef = useRef<HTMLInputElement | null>(null);
  const subtitleInputRef = useRef<HTMLInputElement | null>(null);

  const objectUrlRef = useRef<string | null>(null);
  const subtitleUrlRef = useRef<string | null>(null);
  const pendingResumeTimeRef = useRef<number>(0);
  const isReadyToTrackRef = useRef<boolean>(false);
  const lastSavedStampRef = useRef<number>(0);
  const activeRecordRef = useRef<VideoRecord | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [recentItems, setRecentItems] = useState<VideoRecord[]>([]);
  const [currentRecord, setCurrentRecord] = useState<VideoRecord | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [subtitleName, setSubtitleName] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const pipSupported =
    typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  }, []);

  const refreshRecentItems = useCallback(async () => {
    try {
      const items = await getAllVideoRecords();
      setRecentItems(items);
    } catch (err) {
      console.error('Failed to read IndexedDB history:', err);
    }
  }, []);

  const clearSubtitleResources = useCallback(() => {
    if (subtitleUrlRef.current) {
      URL.revokeObjectURL(subtitleUrlRef.current);
      subtitleUrlRef.current = null;
    }
    setSubtitleUrl(null);
    setSubtitleName(null);
  }, []);

  const loadSubtitleFile = useCallback(
    async (file: File) => {
      const rawText = await file.text();
      const vttText = file.name.toLowerCase().endsWith('.srt')
        ? srtToVtt(rawText)
        : rawText;

      clearSubtitleResources();
      const blob = new Blob([vttText], { type: 'text/vtt' });
      const nextSubUrl = URL.createObjectURL(blob);
      subtitleUrlRef.current = nextSubUrl;
      setSubtitleUrl(nextSubUrl);
      setSubtitleName(file.name);
      showToast(`Loaded subtitles: ${file.name}`);
    },
    [clearSubtitleResources, showToast],
  );

  const loadFile = useCallback(
    async (file: File, fileHandle: FileSystemFileHandle | null = null) => {
      setErrorMessage(null);
      const id = makeFileFingerprint(file);
      let existing: VideoRecord | null = null;
      try {
        existing = await getVideoRecord(id);
      } catch (err) {
        console.warn('Could not read prior record:', err);
      }

      const resolvedHandle = fileHandle || existing?.handle || null;
      const savedTime = existing?.currentTime ?? 0;
      const savedRate = existing?.playbackRate ?? 1;

      isReadyToTrackRef.current = false;
      pendingResumeTimeRef.current = savedTime;

      const nextRecord: VideoRecord = {
        id,
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        currentTime: savedTime,
        duration: existing?.duration ?? 0,
        playbackRate: savedRate,
        updatedAt: Date.now(),
        handle: resolvedHandle,
      };

      let persistedRecord = nextRecord;
      try {
        persistedRecord = await saveVideoRecord(nextRecord);
      } catch (err) {
        console.warn('Could not save record to IndexedDB:', err);
      }

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const nextObjectUrl = URL.createObjectURL(file);
      objectUrlRef.current = nextObjectUrl;

      clearSubtitleResources();
      activeRecordRef.current = persistedRecord;
      setCurrentRecord(persistedRecord);
      setVideoUrl(nextObjectUrl);
      setCurrentTime(savedTime);
      setDuration(existing?.duration ?? 0);
      setPlaybackRate(savedRate);
      setIsPlaying(false);

      await refreshRecentItems();
    },
    [clearSubtitleResources, refreshRecentItems],
  );

  const loadFromFileHandle = useCallback(
    async (fileHandle: FileSystemFileHandle) => {
      try {
        const handleWithPerms = fileHandle as FileSystemFileHandle & {
          queryPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
          requestPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
        };

        if (handleWithPerms.queryPermission && handleWithPerms.requestPermission) {
          let perm = await handleWithPerms.queryPermission({ mode: 'read' });
          if (perm !== 'granted') {
            perm = await handleWithPerms.requestPermission({ mode: 'read' });
          }
          if (perm !== 'granted') {
            showToast('Read permission is required to resume this file.');
            return;
          }
        }

        const file = await fileHandle.getFile();
        await loadFile(file, fileHandle);
      } catch (err) {
        console.error(err);
        setErrorMessage('Could not reopen this file. It may have been moved, renamed, or deleted.');
      }
    },
    [loadFile, showToast],
  );

  const pickVideoFile = useCallback(async () => {
    const win = window as WindowWithLaunchQueue;
    if (typeof win.showOpenFilePicker === 'function') {
      try {
        const [fileHandle] = await win.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'Video Files',
              accept: {
                'video/*': ['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.ogv', '.avi'],
              },
            },
          ],
        });
        if (fileHandle) {
          await loadFromFileHandle(fileHandle);
        }
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        console.warn('showOpenFilePicker unavailable or blocked in frame, using file input:', err);
      }
    }

    if (fallbackFileInputRef.current) {
      fallbackFileInputRef.current.value = '';
      fallbackFileInputRef.current.click();
    }
  }, [loadFromFileHandle]);

  const persistProgress = useCallback(
    async (force = false, overrideTime?: number) => {
      const video = videoRef.current;
      const record = activeRecordRef.current;
      if (!video || !record || !isReadyToTrackRef.current) return;

      const now = Date.now();
      if (!force && now - lastSavedStampRef.current < 1200) return;

      lastSavedStampRef.current = now;
      const nextTime = overrideTime !== undefined ? overrideTime : video.currentTime || 0;
      const nextDuration =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : record.duration;

      const updated: VideoRecord = {
        ...record,
        currentTime: nextTime,
        duration: nextDuration,
        playbackRate: video.playbackRate || 1,
        updatedAt: now,
      };

      activeRecordRef.current = updated;
      setCurrentRecord(updated);

      try {
        await saveVideoRecord(updated);
        await refreshRecentItems();
      } catch (err) {
        console.error('Failed to persist playback progress:', err);
      }
    },
    [refreshRecentItems],
  );

  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const dur = Number.isFinite(video.duration) ? video.duration : 0;
    setDuration(dur);

    const resumeAt = computeResumeTime(pendingResumeTimeRef.current, dur);
    if (resumeAt > 0) {
      video.currentTime = resumeAt;
      setCurrentTime(resumeAt);
      showToast(`Resumed from ${formatTime(resumeAt)}`);
    } else {
      setCurrentTime(video.currentTime || 0);
    }

    const rate = activeRecordRef.current?.playbackRate ?? 1;
    video.playbackRate = rate;
    setPlaybackRate(rate);

    isReadyToTrackRef.current = true;
    void persistProgress(true);
    void video.play().catch(() => {
      // Browser autoplay policy may require manual play click if triggered outside direct gesture
    });
  }, [persistProgress, showToast]);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime || 0);
    void persistProgress(false);
  }, [persistProgress]);

  const handlePlayStateChange = useCallback(
    (playing: boolean) => {
      setIsPlaying(playing);
      if (!playing) {
        void persistProgress(true);
      }
    },
    [persistProgress],
  );

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    void persistProgress(true, 0);
  }, [persistProgress]);

  const handleVideoError = useCallback(() => {
    setErrorMessage(
      'This video container or audio/video codec is not supported natively by your browser.',
    );
  }, []);

  const handleDropItem = useCallback(
    async (dataTransfer: DataTransfer) => {
      const items = dataTransfer.items;
      if (items && items[0]) {
        const firstItem = items[0] as DataTransferItem & {
          getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
        };
        if (typeof firstItem.getAsFileSystemHandle === 'function') {
          try {
            const handle = await firstItem.getAsFileSystemHandle();
            if (handle && handle.kind === 'file') {
              const fileHandle = handle as FileSystemFileHandle;
              const file = await fileHandle.getFile();
              if (file.name.toLowerCase().endsWith('.vtt') || file.name.toLowerCase().endsWith('.srt')) {
                await loadSubtitleFile(file);
              } else {
                await loadFile(file, fileHandle);
              }
              return;
            }
          } catch (err) {
            console.warn('Drag handle fallback:', err);
          }
        }
      }

      const file = dataTransfer.files?.[0];
      if (!file) return;
      if (file.name.toLowerCase().endsWith('.vtt') || file.name.toLowerCase().endsWith('.srt')) {
        await loadSubtitleFile(file);
      } else {
        await loadFile(file, null);
      }
    },
    [loadFile, loadSubtitleFile],
  );

  const handleTogglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    if (video.paused) {
      void video.play().catch((err) => console.warn('Play blocked:', err));
    } else {
      video.pause();
    }
  }, [videoUrl]);

  const handleSkip = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !videoUrl) return;
      const maxDur = Number.isFinite(video.duration) ? video.duration : Infinity;
      const next = Math.max(0, Math.min(maxDur, video.currentTime + delta));
      video.currentTime = next;
      setCurrentTime(next);
      void persistProgress(true, next);
    },
    [persistProgress, videoUrl],
  );

  const handleSeek = useCallback(
    (nextTime: number) => {
      const video = videoRef.current;
      if (!video || !videoUrl) return;
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      void persistProgress(true, nextTime);
    },
    [persistProgress, videoUrl],
  );

  const handleToggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  const handleVolumeChange = useCallback((nextVolume: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Math.min(1, nextVolume));
    video.volume = clamped;
    video.muted = clamped === 0;
    setVolume(clamped);
    setIsMuted(clamped === 0);
  }, []);

  const handleSpeedChange = useCallback(
    (nextRate: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.playbackRate = nextRate;
      setPlaybackRate(nextRate);
      void persistProgress(true);
    },
    [persistProgress],
  );

  const handleTogglePiP = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !pipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch (err) {
      console.warn('PiP failed:', err);
    }
  }, [pipSupported]);

  const handleToggleFullscreen = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!document.fullscreenElement) {
      void video.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }, []);

  const handleSelectRecord = useCallback(
    async (record: VideoRecord) => {
      if (record.handle) {
        await loadFromFileHandle(record.handle);
      } else {
        showToast(`Re-select "${record.name}" to resume at ${formatTime(record.currentTime)}`);
        await pickVideoFile();
      }
    },
    [loadFromFileHandle, pickVideoFile, showToast],
  );

  const handleDeleteRecord = useCallback(
    async (id: string) => {
      await deleteVideoRecord(id);
      await refreshRecentItems();
    },
    [refreshRecentItems],
  );

  const handleClearAll = useCallback(async () => {
    await clearVideoRecords();
    await refreshRecentItems();
  }, [refreshRecentItems]);

  // Initial load + OS launchQueue file handler + page hide persistence
  useEffect(() => {
    void refreshRecentItems();

    const win = window as WindowWithLaunchQueue;
    if (win.launchQueue) {
      win.launchQueue.setConsumer(async (launchParams) => {
        if (launchParams.files && launchParams.files.length > 0) {
          await loadFromFileHandle(launchParams.files[0]);
        }
      });
    }

    const handleBeforeUnload = () => {
      void persistProgress(true);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void persistProgress(true);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (subtitleUrlRef.current) URL.revokeObjectURL(subtitleUrlRef.current);
    };
  }, [loadFromFileHandle, persistProgress, refreshRecentItems]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)
      ) {
        return;
      }

      if (e.key.toLowerCase() === 'o' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        void pickVideoFile();
        return;
      }

      if (!videoUrl) return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          handleTogglePlay();
          break;
        case 'arrowleft':
        case 'j':
          e.preventDefault();
          handleSkip(-10);
          break;
        case 'arrowright':
        case 'l':
          e.preventDefault();
          handleSkip(10);
          break;
        case 'arrowup':
          e.preventDefault();
          handleVolumeChange(volume + 0.1);
          break;
        case 'arrowdown':
          e.preventDefault();
          handleVolumeChange(volume - 0.1);
          break;
        case 'm':
          e.preventDefault();
          handleToggleMute();
          break;
        case 'f':
          e.preventDefault();
          handleToggleFullscreen();
          break;
        case 'p':
          e.preventDefault();
          void handleTogglePiP();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleSkip,
    handleToggleFullscreen,
    handleToggleMute,
    handleTogglePiP,
    handleTogglePlay,
    handleVolumeChange,
    pickVideoFile,
    videoUrl,
    volume,
  ]);

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F3F5F9]">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#252A38] bg-[#0B0D12]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:h-16 sm:gap-8 lg:px-6">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="/"
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#3B82F6] text-white">
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#F3F5F9]">
              UniPlay
            </span>
          </a>

          {/* Zone 2: Concise Single-Line Links */}
          <nav aria-label="Workspace navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-[#949EAE]">
            <a
              href="#player-workspace"
              className="transition-colors hover:text-[#F3F5F9] whitespace-nowrap shrink-0"
            >
              Player
            </a>
            <a
              href="#recent-library"
              className="transition-colors hover:text-[#F3F5F9] whitespace-nowrap shrink-0"
            >
              Library
            </a>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="transition-colors hover:text-[#F3F5F9] whitespace-nowrap shrink-0"
            >
              Shortcuts
            </button>
          </nav>

          {/* Zone 3: Primary Action + PWA Install */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={pickVideoFile}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
              <span>Open Video</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hidden Accessible File Inputs */}
      <input
        ref={fallbackFileInputRef}
        type="file"
        aria-label="Select video file from device"
        accept="video/*,.mkv,.mov,.avi,.m4v,.webm,.mp4"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void loadFile(file, null);
          }
        }}
        className="sr-only"
      />
      <input
        ref={subtitleInputRef}
        type="file"
        aria-label="Select subtitle file (.vtt or .srt)"
        accept=".vtt,.srt"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void loadSubtitleFile(file);
          }
        }}
        className="sr-only"
      />

      {/* Main Theater + Recent Library Workspace */}
      <main
        id="player-workspace"
        className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-5 lg:grid-cols-[1fr_340px] lg:px-6 lg:py-6"
      >
        <VideoStage
          videoRef={videoRef}
          videoUrl={videoUrl}
          subtitleUrl={subtitleUrl}
          subtitleName={subtitleName}
          currentRecord={currentRecord}
          hasDirectHandle={Boolean(currentRecord?.handle)}
          isPlaying={isPlaying}
          isMuted={isMuted}
          volume={volume}
          currentTime={currentTime}
          duration={duration}
          playbackRate={playbackRate}
          toastMessage={toastMessage}
          errorMessage={errorMessage}
          onPickVideo={pickVideoFile}
          onPickSubtitle={() => {
            if (subtitleInputRef.current) {
              subtitleInputRef.current.value = '';
              subtitleInputRef.current.click();
            }
          }}
          onDropItem={handleDropItem}
          onTogglePlay={handleTogglePlay}
          onSkip={handleSkip}
          onSeek={handleSeek}
          onToggleMute={handleToggleMute}
          onVolumeChange={handleVolumeChange}
          onSpeedChange={handleSpeedChange}
          onTogglePiP={handleTogglePiP}
          onToggleFullscreen={handleToggleFullscreen}
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onPlayStateChange={handlePlayStateChange}
          onEnded={handleEnded}
          onVideoError={handleVideoError}
          pipSupported={pipSupported}
        />

        <RecentLibrary
          items={recentItems}
          activeVideoId={currentRecord?.id ?? null}
          onSelectRecord={handleSelectRecord}
          onDeleteRecord={handleDeleteRecord}
          onClearAll={handleClearAll}
        />
      </main>

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <OfflineIndicator />
    </div>
  );
}
