import React, { useState } from 'react';
import {
  Captions,
  Film,
  FolderOpen,
  Maximize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatBytes, formatTime, type VideoRecord } from '../utils/videoPersistence';

interface VideoStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoUrl: string | null;
  subtitleUrl: string | null;
  subtitleName: string | null;
  currentRecord: VideoRecord | null;
  hasDirectHandle: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  currentTime: number;
  duration: number;
  playbackRate: number;
  toastMessage: string | null;
  errorMessage: string | null;
  onPickVideo: () => void;
  onPickSubtitle: () => void;
  onDropItem: (dataTransfer: DataTransfer) => void;
  onTogglePlay: () => void;
  onSkip: (deltaSeconds: number) => void;
  onSeek: (timeSeconds: number) => void;
  onToggleMute: () => void;
  onVolumeChange: (nextVolume: number) => void;
  onSpeedChange: (nextRate: number) => void;
  onTogglePiP: () => void;
  onToggleFullscreen: () => void;
  onLoadedMetadata: () => void;
  onTimeUpdate: () => void;
  onPlayStateChange: (playing: boolean) => void;
  onEnded: () => void;
  onVideoError: () => void;
  pipSupported: boolean;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];

export const VideoStage: React.FC<VideoStageProps> = ({
  videoRef,
  videoUrl,
  subtitleUrl,
  subtitleName,
  currentRecord,
  hasDirectHandle,
  isPlaying,
  isMuted,
  volume,
  currentTime,
  duration,
  playbackRate,
  toastMessage,
  errorMessage,
  onPickVideo,
  onPickSubtitle,
  onDropItem,
  onTogglePlay,
  onSkip,
  onSeek,
  onToggleMute,
  onVolumeChange,
  onSpeedChange,
  onTogglePiP,
  onToggleFullscreen,
  onLoadedMetadata,
  onTimeUpdate,
  onPlayStateChange,
  onEnded,
  onVideoError,
  pipSupported,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    onDropItem(e.dataTransfer);
  };

  const seekMax = duration > 0 ? duration : 100;
  const seekPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <section aria-label="Video player" className="flex flex-col gap-3">
      {/* Theater Viewport */}
      <div
        data-testid="video-dropzone"
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative aspect-video w-full overflow-hidden rounded-xl border bg-black transition-colors ${
          isDragOver
            ? 'border-[#3B82F6] ring-2 ring-[#3B82F6]/40'
            : 'border-[#252A38]'
        }`}
      >
        <video
          ref={videoRef}
          src={videoUrl ?? undefined}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={onLoadedMetadata}
          onTimeUpdate={onTimeUpdate}
          onPlay={() => onPlayStateChange(true)}
          onPause={() => onPlayStateChange(false)}
          onEnded={onEnded}
          onError={onVideoError}
          className={`h-full w-full bg-black object-contain ${videoUrl ? 'block' : 'hidden'}`}
        >
          {subtitleUrl && (
            <track
              key={subtitleUrl}
              kind="subtitles"
              label={subtitleName || 'Subtitles'}
              srcLang="en"
              src={subtitleUrl}
              default
            />
          )}
        </video>

        {/* Empty State */}
        {!videoUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0D1017] p-6 text-center">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl border border-[#252A38] bg-[#13161E] text-[#60A5FA]">
              <Film className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="font-display max-w-md text-balance text-xl font-semibold tracking-tight text-[#F3F5F9] sm:text-2xl">
              Play any local video, right where you left off
            </h1>
            <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[#949EAE]">
              Files play directly on your device with zero uploads. File handles and timestamps stay saved locally.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onPickVideo}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#2563EB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <FolderOpen className="h-4 w-4" aria-hidden="true" />
                <span>Choose Video from Device</span>
              </button>
            </div>
            <p className="mt-4 text-xs text-[#707A8B]">
              Supports MP4, WebM, MOV, OGG, and browser-supported MKV · Drop a video file anywhere
            </p>
          </div>
        )}

        {/* Drag-over overlay when a video is already loaded */}
        {isDragOver && videoUrl && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#0B0D12]/80 backdrop-blur-xs">
            <div className="rounded-xl border border-[#3B82F6] bg-[#13161E] px-6 py-4 text-sm font-medium text-[#F3F5F9]">
              Drop video or subtitle (.vtt / .srt) to load
            </div>
          </div>
        )}

        {/* Resume / Status Toast */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-2.5 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-[#3B82F6]/60 bg-[#13161E]/95 px-3 py-1.5 text-[11px] font-medium text-[#F3F5F9] shadow-lg backdrop-blur-sm sm:top-4 sm:px-4 sm:py-2 sm:text-xs whitespace-nowrap"
          >
            {toastMessage}
          </div>
        )}

        {/* Error Overlay */}
        {errorMessage && (
          <div
            role="alert"
            className="absolute inset-x-4 bottom-4 z-30 flex items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-[#1A1215]/95 px-4 py-3 text-xs text-rose-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={onPickVideo}
              className="rounded-md bg-rose-500/20 px-3 py-1.5 font-medium text-rose-100 hover:bg-rose-500/30 whitespace-nowrap shrink-0"
            >
              Choose Another File
            </button>
          </div>
        )}
      </div>

      {/* Theater Control & Metadata Bar */}
      <div className="rounded-xl border border-[#252A38] bg-[#13161E] p-4">
        {/* Precision Seekbar */}
        <div className="mb-3 flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-[#CBD2DF] min-w-[44px]">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Seek video timeline"
            min={0}
            max={seekMax}
            step={0.1}
            value={Math.min(currentTime, seekMax)}
            disabled={!videoUrl}
            onChange={(e) => onSeek(Number(e.target.value))}
            style={{
              background: `linear-gradient(to right, #3B82F6 ${seekPercent}%, #252A38 ${seekPercent}%)`,
            }}
            className="cinema-range h-1.5 w-full rounded-full disabled:cursor-not-allowed disabled:opacity-40"
          />
          <span className="font-mono text-xs tabular-nums text-[#949EAE] min-w-[44px] text-right">
            {formatTime(duration)}
          </span>
        </div>

        {/* Metadata + Action Controls */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Now Playing Info (Zero-Pill Unboxed Metadata) */}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[#F3F5F9]" title={currentRecord?.name || 'No video loaded'}>
              {currentRecord ? currentRecord.name : 'No video loaded'}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#949EAE] tabular-nums">
              {currentRecord ? (
                <>
                  <span>{formatBytes(currentRecord.size)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{hasDirectHandle ? 'Direct Disk Link' : 'Fingerprint Match'}</span>
                  {subtitleName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[180px]" title={subtitleName}>
                        Subtitles: {subtitleName}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span>Select a file or pick from your Recent Library</span>
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSkip(-10)}
              disabled={!videoUrl}
              aria-label="Rewind 10 seconds"
              title="Rewind 10s (J or Left Arrow)"
              className="inline-flex items-center gap-1 rounded-lg border border-[#252A38] bg-[#1A1E29] px-2.5 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6]/60 disabled:cursor-not-allowed disabled:opacity-40 min-h-[44px] sm:min-h-[38px]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>-10s</span>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!videoUrl}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              title="Play / Pause (Space or K)"
              className="inline-flex items-center justify-center rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB] disabled:cursor-not-allowed disabled:opacity-40 min-h-[44px] min-w-[44px] sm:min-h-[38px]"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSkip(10)}
              disabled={!videoUrl}
              aria-label="Forward 10 seconds"
              title="Forward 10s (L or Right Arrow)"
              className="inline-flex items-center gap-1 rounded-lg border border-[#252A38] bg-[#1A1E29] px-2.5 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6]/60 disabled:cursor-not-allowed disabled:opacity-40 min-h-[44px] sm:min-h-[38px]"
            >
              <span>+10s</span>
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {/* Volume */}
            <div className="hidden md:flex items-center gap-2 rounded-lg border border-[#252A38] bg-[#1A1E29] px-2.5 py-1.5 min-h-[38px]">
              <button
                type="button"
                onClick={onToggleMute}
                disabled={!videoUrl}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="text-[#CBD2DF] hover:text-white disabled:opacity-40"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                disabled={!videoUrl}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                style={{
                  background: `linear-gradient(to right, #3B82F6 ${(isMuted ? 0 : volume) * 100}%, #252A38 ${(isMuted ? 0 : volume) * 100}%)`,
                }}
                className="cinema-range h-1 w-16 rounded-full disabled:opacity-40"
              />
            </div>

            {/* Playback Speed */}
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#252A38] bg-[#1A1E29] px-2.5 py-1.5 text-xs text-[#949EAE] min-h-[44px] sm:min-h-[38px]">
              <span className="sr-only">Playback speed</span>
              <select
                aria-label="Playback speed"
                value={String(playbackRate)}
                disabled={!videoUrl}
                onChange={(e) => onSpeedChange(Number(e.target.value))}
                className="bg-transparent font-mono text-xs text-[#F3F5F9] focus:outline-none disabled:opacity-40"
              >
                {SPEED_OPTIONS.map((rate) => (
                  <option key={rate} value={String(rate)} className="bg-[#13161E] text-[#F3F5F9]">
                    {rate}x
                  </option>
                ))}
              </select>
            </label>

            {/* Subtitles */}
            <button
              type="button"
              onClick={onPickSubtitle}
              disabled={!videoUrl}
              aria-label="Load subtitles (.vtt or .srt)"
              title="Load .vtt or .srt subtitle file"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#252A38] bg-[#1A1E29] px-3 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6]/60 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px]"
            >
              <Captions className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
              <span>Subtitles</span>
            </button>

            {/* PiP */}
            <button
              type="button"
              onClick={onTogglePiP}
              disabled={!videoUrl || !pipSupported}
              aria-label="Picture in Picture"
              title="Picture-in-Picture (P)"
              className="inline-flex items-center justify-center rounded-lg border border-[#252A38] bg-[#1A1E29] px-2.5 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6]/60 disabled:cursor-not-allowed disabled:opacity-40 min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px]"
            >
              <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={onToggleFullscreen}
              disabled={!videoUrl}
              aria-label="Toggle fullscreen"
              title="Fullscreen (F)"
              className="inline-flex items-center justify-center rounded-lg border border-[#252A38] bg-[#1A1E29] px-2.5 py-2 text-xs font-medium text-[#F3F5F9] transition-colors hover:border-[#3B82F6]/60 disabled:cursor-not-allowed disabled:opacity-40 min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px]"
            >
              <Maximize className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
