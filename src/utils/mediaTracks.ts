export interface ExternalAudioTrack {
  id: string;
  label: string;
  url: string;
  size: number;
}

export interface ExternalSubtitleTrack {
  id: string;
  label: string;
  url: string;
  lang: string;
}

export interface EmbeddedAudioTrackInfo {
  id: string;
  label: string;
  language: string;
  enabled: boolean;
}

export interface EmbeddedSubtitleTrackInfo {
  index: number;
  id: string;
  label: string;
  language: string;
}

const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'webm',
  'mkv',
  'mov',
  'm4v',
  'ogv',
  'avi',
  'ts',
  'mts',
  '3gp',
]);

const SUBTITLE_EXTENSIONS = new Set(['vtt', 'srt']);

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'm4a',
  'aac',
  'wav',
  'ogg',
  'oga',
  'opus',
  'flac',
  'weba',
]);

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

export function isVideoFile(file: Pick<File, 'name' | 'type'>): boolean {
  const ext = getFileExtension(file.name);
  if (VIDEO_EXTENSIONS.has(ext)) return true;
  return file.type.startsWith('video/');
}

export function isSubtitleFile(file: Pick<File, 'name' | 'type'>): boolean {
  const ext = getFileExtension(file.name);
  if (SUBTITLE_EXTENSIONS.has(ext)) return true;
  return file.type === 'text/vtt';
}

export function isAudioFile(file: Pick<File, 'name' | 'type'>): boolean {
  const ext = getFileExtension(file.name);
  if (AUDIO_EXTENSIONS.has(ext)) return true;
  return file.type.startsWith('audio/');
}

export interface ClassifiedMediaFiles<T extends Pick<File, 'name' | 'type'> = File> {
  videos: T[];
  audios: T[];
  subtitles: T[];
}

export function classifyMediaFiles<T extends Pick<File, 'name' | 'type'>>(
  files: T[],
): ClassifiedMediaFiles<T> {
  const videos: T[] = [];
  const audios: T[] = [];
  const subtitles: T[] = [];

  for (const file of files) {
    if (isSubtitleFile(file)) {
      subtitles.push(file);
    } else if (isAudioFile(file)) {
      audios.push(file);
    } else if (isVideoFile(file)) {
      videos.push(file);
    }
  }

  return { videos, audios, subtitles };
}

export function inferLanguageFromFilename(filename: string): string {
  const match = filename.match(/[._-]([a-z]{2,3})\.(srt|vtt)$/i);
  return match ? match[1].toLowerCase() : 'en';
}

export function formatEmbeddedTrackLabel(
  label: string | undefined,
  language: string | undefined,
  fallbackPrefix: string,
  index: number,
): string {
  const cleanLabel = label?.trim();
  const cleanLang = language?.trim().toUpperCase();
  const hasLangToken = cleanLang
    ? new RegExp(`\\b${cleanLang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cleanLabel || '')
    : false;
  if (cleanLabel && cleanLang && !hasLangToken) {
    return `${cleanLabel} (${cleanLang})`;
  }
  if (cleanLabel) return cleanLabel;
  if (cleanLang) return `${fallbackPrefix} ${index + 1} (${cleanLang})`;
  return `${fallbackPrefix} ${index + 1}`;
}

export function computeAudioDriftCorrection(
  audioTime: number,
  videoTime: number,
  toleranceSeconds = 0.25,
): number | null {
  if (!Number.isFinite(audioTime) || !Number.isFinite(videoTime)) return null;
  if (Math.abs(audioTime - videoTime) > toleranceSeconds) {
    return videoTime;
  }
  return null;
}

export function getNextTrackSelectionAfterRemoval(
  currentActiveId: string,
  removedId: string,
  fallbackId: string,
): string {
  return currentActiveId === removedId ? fallbackId : currentActiveId;
}
