import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Play } from 'lucide-react';
import type { Conversion } from 'mediabunny';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RecentLibrary } from './components/RecentLibrary';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VideoStage } from './components/VideoStage';
import {
  ConversionCanceledError,
  extractContainerAudioTrack,
  inspectContainerAudioTracks,
  type ContainerAudioTrackInfo,
} from './utils/containerAudio';
import {
  classifyMediaFiles,
  computeAudioDriftCorrection,
  formatEmbeddedTrackLabel,
  getNextTrackSelectionAfterRemoval,
  inferLanguageFromFilename,
  type EmbeddedAudioTrackInfo,
  type EmbeddedSubtitleTrackInfo,
  type ExternalAudioTrack,
  type ExternalSubtitleTrack,
} from './utils/mediaTracks';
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

interface NativeAudioTrack {
  id: string;
  label: string;
  language: string;
  enabled: boolean;
}

interface NativeAudioTrackList {
  length: number;
  [index: number]: NativeAudioTrack;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackFileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const subtitleInputRef = useRef<HTMLInputElement | null>(null);

  const objectUrlRef = useRef<string | null>(null);
  const activeFileRef = useRef<File | null>(null);
  const loadSequenceRef = useRef<number>(0);
  const extractionSeqRef = useRef<number>(0);
  const activeConversionRef = useRef<Conversion | null>(null);
  const extractedAudioCacheRef = useRef<Record<string, string>>({});
  const externalAudiosRef = useRef<ExternalAudioTrack[]>([]);
  const externalSubtitlesRef = useRef<ExternalSubtitleTrack[]>([]);
  const pendingResumeTimeRef = useRef<number>(0);
  const isReadyToTrackRef = useRef<boolean>(false);
  const lastSavedStampRef = useRef<number>(0);
  const activeRecordRef = useRef<VideoRecord | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [recentItems, setRecentItems] = useState<VideoRecord[]>([]);
  const [currentRecord, setCurrentRecord] = useState<VideoRecord | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  // Multi-Audio State
  const [embeddedAudioTracks, setEmbeddedAudioTracks] = useState<EmbeddedAudioTrackInfo[]>([]);
  const [containerAudioTracks, setContainerAudioTracks] = useState<ContainerAudioTrackInfo[]>([]);
  const [extractedAudioUrls, setExtractedAudioUrls] = useState<Record<string, string>>({});
  const [extractingAudioId, setExtractingAudioId] = useState<string | null>(null);
  const [extractProgress, setExtractProgress] = useState<number>(0);
  const [externalAudioTracks, setExternalAudioTracks] = useState<ExternalAudioTrack[]>([]);
  const [activeAudioId, setActiveAudioId] = useState<string>('default');

  // Multi-Subtitle State
  const [embeddedSubtitles, setEmbeddedSubtitles] = useState<EmbeddedSubtitleTrackInfo[]>([]);
  const [externalSubtitles, setExternalSubtitles] = useState<ExternalSubtitleTrack[]>([]);
  const [activeSubtitleId, setActiveSubtitleId] = useState<string>('off');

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

  const activeSyncAudioUrl = useMemo(() => {
    if (activeAudioId.startsWith('ext-aud:')) {
      return externalAudioTracks.find((t) => t.id === activeAudioId)?.url ?? null;
    }
    if (activeAudioId.startsWith('container:')) {
      return extractedAudioUrls[activeAudioId] ?? null;
    }
    return null;
  }, [activeAudioId, externalAudioTracks, extractedAudioUrls]);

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

  const revokeAllExternalTracks = useCallback(() => {
    extractionSeqRef.current += 1;
    if (activeConversionRef.current) {
      void activeConversionRef.current.cancel();
      activeConversionRef.current = null;
    }
    for (const url of Object.values(extractedAudioCacheRef.current)) {
      URL.revokeObjectURL(url);
    }
    extractedAudioCacheRef.current = {};
    for (const track of externalAudiosRef.current) {
      URL.revokeObjectURL(track.url);
    }
    for (const sub of externalSubtitlesRef.current) {
      URL.revokeObjectURL(sub.url);
    }
    externalAudiosRef.current = [];
    externalSubtitlesRef.current = [];
    setContainerAudioTracks([]);
    setExtractedAudioUrls({});
    setExtractingAudioId(null);
    setExtractProgress(0);
    setExternalAudioTracks([]);
    setExternalSubtitles([]);
    setEmbeddedAudioTracks([]);
    setEmbeddedSubtitles([]);
    setActiveAudioId('default');
    setActiveSubtitleId('off');
  }, []);

  const addSubtitleFiles = useCallback(
    async (files: File[], autoActivateFirst = true) => {
      if (!files.length) return;
      const created: ExternalSubtitleTrack[] = [];

      for (const file of files) {
        const rawText = await file.text();
        const vttText = file.name.toLowerCase().endsWith('.srt')
          ? srtToVtt(rawText)
          : rawText;
        const blob = new Blob([vttText], { type: 'text/vtt' });
        const url = URL.createObjectURL(blob);
        created.push({
          id: `ext-sub:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
          label: file.name,
          url,
          lang: inferLanguageFromFilename(file.name),
        });
      }

      const nextList = [...externalSubtitlesRef.current, ...created];
      externalSubtitlesRef.current = nextList;
      setExternalSubtitles(nextList);

      if (autoActivateFirst && created[0]) {
        setActiveSubtitleId(created[0].id);
      }

      showToast(
        created.length === 1
          ? `Added subtitle: ${created[0].label}`
          : `Added ${created.length} subtitle tracks`,
      );
    },
    [showToast],
  );

  const addAudioFiles = useCallback(
    (files: File[], autoActivateFirst = false) => {
      if (!files.length) return;
      const created: ExternalAudioTrack[] = files.map((file) => ({
        id: `ext-aud:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        label: file.name,
        url: URL.createObjectURL(file),
        size: file.size,
      }));

      const nextList = [...externalAudiosRef.current, ...created];
      externalAudiosRef.current = nextList;
      setExternalAudioTracks(nextList);

      if (autoActivateFirst && created[0]) {
        setActiveAudioId(created[0].id);
      }

      showToast(
        created.length === 1
          ? `Added audio track: ${created[0].label}`
          : `Added ${created.length} audio tracks`,
      );
    },
    [showToast],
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

      const loadSeq = ++loadSequenceRef.current;
      activeFileRef.current = file;

      const nextObjectUrl = URL.createObjectURL(file);
      objectUrlRef.current = nextObjectUrl;

      revokeAllExternalTracks();
      activeRecordRef.current = persistedRecord;
      setCurrentRecord(persistedRecord);
      setVideoUrl(nextObjectUrl);
      setCurrentTime(savedTime);
      setDuration(existing?.duration ?? 0);
      setPlaybackRate(savedRate);
      setIsPlaying(false);

      void inspectContainerAudioTracks(file).then((tracks) => {
        if (loadSequenceRef.current !== loadSeq) return;
        setContainerAudioTracks(tracks);
        if (tracks.length > 0) {
          const nativeDefault = tracks.find((t) => t.isNativeDefault) ?? tracks[0];
          setActiveAudioId((prev) => {
            if (prev.startsWith('ext-aud:') || prev.startsWith('embedded:')) {
              return prev;
            }
            return `container:${nativeDefault.trackNumber}`;
          });
        }
      });

      await refreshRecentItems();
    },
    [refreshRecentItems, revokeAllExternalTracks],
  );

  const processSelectedBatch = useCallback(
    async (
      entries: Array<{ file: File; handle?: FileSystemFileHandle | null }>,
    ) => {
      if (!entries.length) return;
      const classified = classifyMediaFiles(entries.map((e) => e.file));

      if (classified.videos.length > 0) {
        const primaryVideoFile = classified.videos[0];
        const matchedEntry = entries.find((e) => e.file === primaryVideoFile);
        await loadFile(primaryVideoFile, matchedEntry?.handle ?? null);

        if (classified.audios.length > 0) {
          addAudioFiles(classified.audios, false);
        }
        if (classified.subtitles.length > 0) {
          await addSubtitleFiles(classified.subtitles, true);
        }
        return;
      }

      if (!objectUrlRef.current) {
        showToast('Please select a video file first.');
        return;
      }

      if (classified.audios.length > 0) {
        addAudioFiles(classified.audios, true);
      }
      if (classified.subtitles.length > 0) {
        await addSubtitleFiles(classified.subtitles, true);
      }
    },
    [addAudioFiles, addSubtitleFiles, loadFile, showToast],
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
        const handles = await win.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: 'Video, Audio & Subtitle Files',
              accept: {
                'video/*': ['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.ogv', '.avi'],
                'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.flac'],
                'text/vtt': ['.vtt', '.srt'],
              },
            },
          ],
        });
        if (handles.length > 0) {
          const resolved: Array<{ file: File; handle: FileSystemFileHandle }> = [];
          for (const handle of handles) {
            const file = await handle.getFile();
            resolved.push({ file, handle });
          }
          await processSelectedBatch(resolved);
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
  }, [processSelectedBatch]);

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

  // Sync embedded audio & embedded subtitle track lists from the video element
  const inspectEmbeddedTracks = useCallback(() => {
    const video = videoRef.current as (HTMLVideoElement & {
      audioTracks?: NativeAudioTrackList;
    }) | null;
    if (!video) return;

    if (video.audioTracks && video.audioTracks.length > 0) {
      const list: EmbeddedAudioTrackInfo[] = [];
      let enabledId: string | null = null;
      for (let i = 0; i < video.audioTracks.length; i++) {
        const t = video.audioTracks[i];
        const id = t.id || String(i);
        if (t.enabled && !enabledId) enabledId = `embedded:${id}`;
        list.push({
          id,
          label: formatEmbeddedTrackLabel(t.label, t.language, 'Audio', i),
          language: t.language || '',
          enabled: t.enabled,
        });
      }
      setEmbeddedAudioTracks(list);
      if (enabledId) {
        setActiveAudioId((prev) => (prev.startsWith('ext-aud:') ? prev : enabledId!));
      }
    } else {
      setEmbeddedAudioTracks([]);
    }

    // Embedded textTracks = those NOT attached by our React <track data-track-id> elements
    const externalTrackObjects = new Set<TextTrack>();
    video.querySelectorAll('track[data-track-id]').forEach((el) => {
      const trackEl = el as HTMLTrackElement;
      if (trackEl.track) externalTrackObjects.add(trackEl.track);
    });

    const embeddedSubs: EmbeddedSubtitleTrackInfo[] = [];
    for (let i = 0; i < video.textTracks.length; i++) {
      const t = video.textTracks[i];
      if (!externalTrackObjects.has(t)) {
        embeddedSubs.push({
          index: i,
          id: t.id || String(i),
          label: formatEmbeddedTrackLabel(t.label, t.language, 'Subtitle', embeddedSubs.length),
          language: t.language || '',
        });
      }
    }
    setEmbeddedSubtitles(embeddedSubs);
  }, []);

  // Sync TextTrack modes whenever activeSubtitleId, externalSubtitles, or addtrack fires
  const syncTextTrackModes = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const externalMap = new Map<TextTrack, string>();
    video.querySelectorAll('track[data-track-id]').forEach((el) => {
      const trackEl = el as HTMLTrackElement;
      const trackId = trackEl.getAttribute('data-track-id');
      if (trackEl.track && trackId) {
        externalMap.set(trackEl.track, trackId);
      }
    });

    for (let i = 0; i < video.textTracks.length; i++) {
      const t = video.textTracks[i];
      const extId = externalMap.get(t);
      if (extId) {
        t.mode = activeSubtitleId === extId ? 'showing' : 'disabled';
      } else {
        t.mode = activeSubtitleId === `embedded:${i}` ? 'showing' : 'disabled';
      }
    }
  }, [activeSubtitleId]);

  useEffect(() => {
    syncTextTrackModes();
    const video = videoRef.current;
    if (!video) return;

    const handleTrackChange = () => {
      inspectEmbeddedTracks();
      syncTextTrackModes();
    };

    video.textTracks.addEventListener('addtrack', handleTrackChange);
    video.textTracks.addEventListener('removetrack', handleTrackChange);
    return () => {
      video.textTracks.removeEventListener('addtrack', handleTrackChange);
      video.textTracks.removeEventListener('removetrack', handleTrackChange);
    };
  }, [externalSubtitles, inspectEmbeddedTracks, syncTextTrackModes, videoUrl]);

  // Sync Audio track routing (embedded vs extracted container track vs external <audio> element)
  useEffect(() => {
    const video = videoRef.current as (HTMLVideoElement & {
      audioTracks?: NativeAudioTrackList;
    }) | null;
    const audio = audioRef.current;
    if (!video) return;

    const usingSyncAudio = Boolean(activeSyncAudioUrl);

    if (video.audioTracks && video.audioTracks.length > 0 && !usingSyncAudio) {
      const targetId = activeAudioId.startsWith('embedded:')
        ? activeAudioId.slice('embedded:'.length)
        : null;
      for (let i = 0; i < video.audioTracks.length; i++) {
        const t = video.audioTracks[i];
        const tid = t.id || String(i);
        t.enabled = targetId ? tid === targetId : i === 0;
      }
    }

    if (usingSyncAudio) {
      video.muted = true;
      if (audio) {
        audio.volume = volume;
        audio.muted = isMuted;
        audio.playbackRate = video.playbackRate || playbackRate;
        const syncAndMaybePlay = () => {
          audio.currentTime = video.currentTime || 0;
          if (!video.paused) {
            void audio.play().catch(() => {});
          }
        };
        if (audio.readyState >= 1 && (!audio.currentSrc || audio.currentSrc === activeSyncAudioUrl)) {
          syncAndMaybePlay();
        } else {
          audio.addEventListener('loadedmetadata', syncAndMaybePlay, { once: true });
          return () => audio.removeEventListener('loadedmetadata', syncAndMaybePlay);
        }
      }
    } else {
      video.muted = isMuted;
      video.volume = volume;
      if (audio) {
        audio.pause();
      }
    }
  }, [activeAudioId, activeSyncAudioUrl, isMuted, playbackRate, volume, videoUrl]);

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

    inspectEmbeddedTracks();

    isReadyToTrackRef.current = true;
    void persistProgress(true);
    void video.play().catch(() => {
      // Browser autoplay policy may require manual play click if triggered outside direct gesture
    });
  }, [inspectEmbeddedTracks, persistProgress, showToast]);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setCurrentTime(video.currentTime || 0);

    const audio = audioRef.current;
    if (audio && activeSyncAudioUrl) {
      const corrected = computeAudioDriftCorrection(audio.currentTime, video.currentTime);
      if (corrected !== null) {
        audio.currentTime = corrected;
      }
    }

    void persistProgress(false);
  }, [activeSyncAudioUrl, persistProgress]);

  const handleSeeked = useCallback(() => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (video && audio && activeSyncAudioUrl) {
      audio.currentTime = video.currentTime || 0;
    }
  }, [activeSyncAudioUrl]);

  const handlePlayStateChange = useCallback(
    (playing: boolean) => {
      setIsPlaying(playing);
      const video = videoRef.current;
      const audio = audioRef.current;
      if (audio && activeSyncAudioUrl && video) {
        audio.currentTime = video.currentTime || 0;
        audio.playbackRate = video.playbackRate || 1;
        if (playing) {
          void audio.play().catch(() => {});
        } else {
          audio.pause();
        }
      }
      if (!playing) {
        void persistProgress(true);
      }
    },
    [activeSyncAudioUrl, persistProgress],
  );

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    void persistProgress(true, 0);
  }, [persistProgress]);

  const handleVideoError = useCallback(() => {
    const mediaError = videoRef.current?.error;
    if (mediaError?.code === MediaError.MEDIA_ERR_DECODE) {
      setErrorMessage(
        'Playback decoding failed. The file may be corrupted or use an unsupported codec.',
      );
      return;
    }
    if (mediaError?.code === MediaError.MEDIA_ERR_NETWORK) {
      setErrorMessage('Could not read the video stream from disk. Please try re-selecting the file.');
      return;
    }
    setErrorMessage(
      'This video container or audio/video codec is not supported natively by your browser.',
    );
  }, []);

  const handleDropItem = useCallback(
    async (dataTransfer: DataTransfer) => {
      const entries: Array<{ file: File; handle?: FileSystemFileHandle | null }> = [];
      const items = dataTransfer.items;

      if (items && items.length > 0) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i] as DataTransferItem & {
            getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
          };
          if (typeof item.getAsFileSystemHandle === 'function') {
            try {
              const handle = await item.getAsFileSystemHandle();
              if (handle && handle.kind === 'file') {
                const fileHandle = handle as FileSystemFileHandle;
                const file = await fileHandle.getFile();
                entries.push({ file, handle: fileHandle });
                continue;
              }
            } catch (err) {
              console.warn('Drag handle fallback:', err);
            }
          }
          const fallbackFile = item.getAsFile?.();
          if (fallbackFile) {
            entries.push({ file: fallbackFile, handle: null });
          }
        }
      } else if (dataTransfer.files) {
        for (let i = 0; i < dataTransfer.files.length; i++) {
          entries.push({ file: dataTransfer.files[i], handle: null });
        }
      }

      await processSelectedBatch(entries);
    },
    [processSelectedBatch],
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
      if (audioRef.current && activeSyncAudioUrl) {
        audioRef.current.currentTime = next;
      }
      setCurrentTime(next);
      void persistProgress(true, next);
    },
    [activeSyncAudioUrl, persistProgress, videoUrl],
  );

  const handleSeek = useCallback(
    (nextTime: number) => {
      const video = videoRef.current;
      if (!video || !videoUrl) return;
      video.currentTime = nextTime;
      if (audioRef.current && activeSyncAudioUrl) {
        audioRef.current.currentTime = nextTime;
      }
      setCurrentTime(nextTime);
      void persistProgress(true, nextTime);
    },
    [activeSyncAudioUrl, persistProgress, videoUrl],
  );

  const handleToggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const video = videoRef.current;
    const audio = audioRef.current;
    const usingSyncAudio = Boolean(activeSyncAudioUrl);

    if (video) {
      video.muted = usingSyncAudio ? true : nextMuted;
    }
    if (audio) {
      audio.muted = nextMuted;
    }
  }, [activeSyncAudioUrl, isMuted]);

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      const clamped = Math.max(0, Math.min(1, nextVolume));
      const nextMuted = clamped === 0;
      setVolume(clamped);
      setIsMuted(nextMuted);

      const video = videoRef.current;
      const audio = audioRef.current;
      const usingSyncAudio = Boolean(activeSyncAudioUrl);

      if (video) {
        video.volume = clamped;
        video.muted = usingSyncAudio ? true : nextMuted;
      }
      if (audio) {
        audio.volume = clamped;
        audio.muted = nextMuted;
      }
    },
    [activeSyncAudioUrl],
  );

  const handleSpeedChange = useCallback(
    (nextRate: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.playbackRate = nextRate;
      if (audioRef.current) {
        audioRef.current.playbackRate = nextRate;
      }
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

  const handleSelectAudioTrack = useCallback(
    async (id: string) => {
      if (id === 'default') {
        extractionSeqRef.current += 1;
        if (activeConversionRef.current) {
          void activeConversionRef.current.cancel();
          activeConversionRef.current = null;
        }
        setExtractingAudioId(null);
        setActiveAudioId(id);
        showToast('Switched to Original Video Audio');
        return;
      }

      if (id.startsWith('embedded:')) {
        extractionSeqRef.current += 1;
        if (activeConversionRef.current) {
          void activeConversionRef.current.cancel();
          activeConversionRef.current = null;
        }
        setExtractingAudioId(null);
        setActiveAudioId(id);
        const track = embeddedAudioTracks.find((t) => `embedded:${t.id}` === id);
        if (track) showToast(`Audio: ${track.label}`);
        return;
      }

      if (id.startsWith('container:')) {
        const track = containerAudioTracks.find((t) => `container:${t.trackNumber}` === id);
        if (!track) return;

        if (activeConversionRef.current) {
          void activeConversionRef.current.cancel();
          activeConversionRef.current = null;
        }
        const seq = ++extractionSeqRef.current;

        if (track.isNativeDefault) {
          setExtractingAudioId(null);
          setActiveAudioId(id);
          showToast(`Audio: ${track.label}`);
          return;
        }

        if (extractedAudioCacheRef.current[id]) {
          setExtractingAudioId(null);
          setActiveAudioId(id);
          showToast(`Audio: ${track.label}`);
          return;
        }

        const file = activeFileRef.current;
        if (!file) return;

        setExtractingAudioId(id);
        setExtractProgress(0);
        showToast(`Preparing ${track.label} audio...`);

        try {
          const blob = await extractContainerAudioTrack({
            file,
            trackNumber: track.trackNumber,
            codec: track.codec,
            trackLabel: track.label,
            onProgress: (p) => {
              if (extractionSeqRef.current === seq) {
                setExtractProgress(p);
              }
            },
            onCreatedConversion: (conversion) => {
              if (extractionSeqRef.current === seq) {
                activeConversionRef.current = conversion;
              } else {
                void conversion.cancel();
              }
            },
          });

          if (extractionSeqRef.current !== seq) return;

          const url = URL.createObjectURL(blob);
          const nextCache = { ...extractedAudioCacheRef.current, [id]: url };
          extractedAudioCacheRef.current = nextCache;
          setExtractedAudioUrls(nextCache);
          setActiveAudioId(id);
          showToast(`Audio: ${track.label}`);
        } catch (err) {
          if (!(err instanceof ConversionCanceledError) && extractionSeqRef.current === seq) {
            const msg = err instanceof Error ? err.message : `Could not extract ${track.label} audio.`;
            showToast(msg);
          }
        } finally {
          if (extractionSeqRef.current === seq) {
            activeConversionRef.current = null;
            setExtractingAudioId(null);
            setExtractProgress(0);
          }
        }
        return;
      }

      setExtractingAudioId(null);
      setActiveAudioId(id);
      const track = externalAudioTracks.find((t) => t.id === id);
      if (track) showToast(`Audio: ${track.label}`);
    },
    [containerAudioTracks, embeddedAudioTracks, externalAudioTracks, showToast],
  );

  const handleRemoveExternalAudio = useCallback((id: string) => {
    const target = externalAudiosRef.current.find((t) => t.id === id);
    if (target) {
      URL.revokeObjectURL(target.url);
    }
    const nextList = externalAudiosRef.current.filter((t) => t.id !== id);
    externalAudiosRef.current = nextList;
    setExternalAudioTracks(nextList);
    setActiveAudioId((prev) => getNextTrackSelectionAfterRemoval(prev, id, 'default'));
  }, []);

  const handleSelectSubtitleTrack = useCallback(
    (id: string) => {
      setActiveSubtitleId(id);
      if (id === 'off') {
        showToast('Subtitles turned off');
      } else if (id.startsWith('embedded:')) {
        const idx = Number(id.slice('embedded:'.length));
        const track = embeddedSubtitles.find((t) => t.index === idx);
        if (track) showToast(`Subtitles: ${track.label}`);
      } else {
        const track = externalSubtitles.find((t) => t.id === id);
        if (track) showToast(`Subtitles: ${track.label}`);
      }
    },
    [embeddedSubtitles, externalSubtitles, showToast],
  );

  const handleRemoveExternalSubtitle = useCallback((id: string) => {
    const target = externalSubtitlesRef.current.find((t) => t.id === id);
    if (target) {
      URL.revokeObjectURL(target.url);
    }
    const nextList = externalSubtitlesRef.current.filter((t) => t.id !== id);
    externalSubtitlesRef.current = nextList;
    setExternalSubtitles(nextList);
    setActiveSubtitleId((prev) => getNextTrackSelectionAfterRemoval(prev, id, 'off'));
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

  // Revoke previous video blob URL only after a new videoUrl replaces it or on unmount
  useEffect(() => {
    const activeUrl = videoUrl;
    return () => {
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [videoUrl]);

  // Initial load + OS launchQueue file handler
  useEffect(() => {
    void refreshRecentItems();

    const win = window as WindowWithLaunchQueue;
    if (win.launchQueue) {
      win.launchQueue.setConsumer(async (launchParams) => {
        if (launchParams.files && launchParams.files.length > 0) {
          const resolved: Array<{ file: File; handle: FileSystemFileHandle }> = [];
          for (const handle of launchParams.files) {
            const file = await handle.getFile();
            resolved.push({ file, handle });
          }
          await processSelectedBatch(resolved);
        }
      });
    }
  }, [processSelectedBatch, refreshRecentItems]);

  // Save playback position when leaving or hiding the page
  useEffect(() => {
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
    };
  }, [persistProgress]);

  // Clean up external audio/subtitle blob URLs on unmount only
  useEffect(() => {
    return () => {
      revokeAllExternalTracks();
    };
  }, [revokeAllExternalTracks]);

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

      {/* Hidden Synchronized External / Extracted Audio Element */}
      <audio
        ref={audioRef}
        src={activeSyncAudioUrl ?? undefined}
        preload="auto"
        className="hidden"
      />

      {/* Hidden Accessible File Inputs (Support Multi-Select) */}
      <input
        ref={fallbackFileInputRef}
        type="file"
        multiple
        aria-label="Select video, audio, or subtitle files from device"
        accept="video/*,audio/*,.mkv,.mov,.avi,.m4v,.webm,.mp4,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.vtt,.srt"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            void processSelectedBatch(files.map((file) => ({ file, handle: null })));
          }
        }}
        className="sr-only"
      />
      <input
        ref={audioInputRef}
        type="file"
        multiple
        aria-label="Select external audio track files"
        accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            addAudioFiles(files, true);
          }
        }}
        className="sr-only"
      />
      <input
        ref={subtitleInputRef}
        type="file"
        multiple
        aria-label="Select subtitle files (.vtt or .srt)"
        accept=".vtt,.srt"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            void addSubtitleFiles(files, true);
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
          embeddedAudioTracks={embeddedAudioTracks}
          containerAudioTracks={containerAudioTracks}
          externalAudioTracks={externalAudioTracks}
          activeAudioId={activeAudioId}
          extractingAudioId={extractingAudioId}
          extractProgress={extractProgress}
          embeddedSubtitles={embeddedSubtitles}
          externalSubtitles={externalSubtitles}
          activeSubtitleId={activeSubtitleId}
          onPickVideo={pickVideoFile}
          onAddAudioFiles={() => {
            if (audioInputRef.current) {
              audioInputRef.current.value = '';
              audioInputRef.current.click();
            }
          }}
          onSelectAudioTrack={(id) => {
            void handleSelectAudioTrack(id);
          }}
          onRemoveExternalAudio={handleRemoveExternalAudio}
          onAddSubtitleFiles={() => {
            if (subtitleInputRef.current) {
              subtitleInputRef.current.value = '';
              subtitleInputRef.current.click();
            }
          }}
          onSelectSubtitleTrack={handleSelectSubtitleTrack}
          onRemoveExternalSubtitle={handleRemoveExternalSubtitle}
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
          onSeeked={handleSeeked}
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
