import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  FlacOutputFormat,
  Input,
  Mp3OutputFormat,
  Mp4OutputFormat,
  OggOutputFormat,
  Output,
  WavOutputFormat,
  WebMOutputFormat,
  type AudioCodec,
  type OutputFormat,
} from 'mediabunny';

export interface ContainerAudioTrackInfo {
  trackNumber: number;
  id: number;
  label: string;
  meta: string;
  languageCode: string;
  languageName: string;
  codec: AudioCodec | null;
  numberOfChannels: number;
  sampleRate: number;
  isDefault: boolean;
  isNativeDefault: boolean;
}

export type ExtractionContainerKey = 'mp4' | 'webm' | 'ogg' | 'mp3' | 'flac' | 'wav';

const BIBLIOGRAPHIC_TO_TERMINOLOGY_LANG: Record<string, string> = {
  alb: 'sqi',
  arm: 'hye',
  baq: 'eus',
  bur: 'mya',
  chi: 'zho',
  cze: 'ces',
  dut: 'nld',
  fre: 'fra',
  geo: 'kat',
  ger: 'deu',
  gre: 'ell',
  ice: 'isl',
  mac: 'mkd',
  mao: 'mri',
  may: 'msa',
  per: 'fas',
  rum: 'ron',
  slo: 'slk',
  tib: 'bod',
  wel: 'cym',
};

const FALLBACK_LANGUAGE_NAMES: Record<string, string> = {
  eng: 'English',
  en: 'English',
  hin: 'Hindi',
  hi: 'Hindi',
  spa: 'Spanish',
  es: 'Spanish',
  fra: 'French',
  fr: 'French',
  deu: 'German',
  de: 'German',
  ita: 'Italian',
  it: 'Italian',
  por: 'Portuguese',
  pt: 'Portuguese',
  rus: 'Russian',
  ru: 'Russian',
  jpn: 'Japanese',
  ja: 'Japanese',
  kor: 'Korean',
  ko: 'Korean',
  zho: 'Chinese',
  zh: 'Chinese',
  ara: 'Arabic',
  ar: 'Arabic',
  tam: 'Tamil',
  ta: 'Tamil',
  tel: 'Telugu',
  te: 'Telugu',
  mar: 'Marathi',
  mr: 'Marathi',
  ben: 'Bengali',
  bn: 'Bengali',
  pan: 'Punjabi',
  pa: 'Punjabi',
  guj: 'Gujarati',
  gu: 'Gujarati',
  kan: 'Kannada',
  kn: 'Kannada',
  mal: 'Malayalam',
  ml: 'Malayalam',
  urd: 'Urdu',
  ur: 'Urdu',
  tur: 'Turkish',
  tr: 'Turkish',
  ind: 'Indonesian',
  id: 'Indonesian',
  vie: 'Vietnamese',
  vi: 'Vietnamese',
  tha: 'Thai',
  th: 'Thai',
  pol: 'Polish',
  pl: 'Polish',
  nld: 'Dutch',
  nl: 'Dutch',
  ukr: 'Ukrainian',
  uk: 'Ukrainian',
};

let cachedDisplayNames: Intl.DisplayNames | null | undefined;

function getDisplayNames(): Intl.DisplayNames | null {
  if (cachedDisplayNames !== undefined) return cachedDisplayNames;
  try {
    cachedDisplayNames = new Intl.DisplayNames(['en'], { type: 'language' });
  } catch {
    cachedDisplayNames = null;
  }
  return cachedDisplayNames;
}

export function normalizeLanguageCode(code: string | null | undefined): string {
  if (!code) return '';
  const trimmed = code.trim().toLowerCase();
  if (!trimmed || trimmed === 'und' || trimmed === 'unk' || trimmed === 'zxx') {
    return '';
  }
  return BIBLIOGRAPHIC_TO_TERMINOLOGY_LANG[trimmed] ?? trimmed;
}

export function formatLanguageName(code: string | null | undefined): string {
  const normalized = normalizeLanguageCode(code);
  if (!normalized) return '';

  const fallback = FALLBACK_LANGUAGE_NAMES[normalized];
  const displayNames = getDisplayNames();
  if (displayNames) {
    try {
      const resolved = displayNames.of(normalized);
      if (resolved && resolved.toLowerCase() !== normalized) {
        return resolved;
      }
    } catch {
      // Fallback handled below
    }
  }

  return fallback ?? normalized.toUpperCase();
}

export function formatChannelLayout(channels: number): string {
  if (!Number.isFinite(channels) || channels <= 0) return '';
  if (channels === 1) return 'Mono';
  if (channels === 2) return 'Stereo';
  if (channels === 6) return '5.1';
  if (channels === 8) return '7.1';
  return `${channels}ch`;
}

export function buildContainerAudioLabel(opts: {
  name: string | null | undefined;
  languageCode: string | null | undefined;
  codec: AudioCodec | string | null | undefined;
  numberOfChannels: number;
  trackNumber: number;
  isDefault?: boolean;
}): { label: string; meta: string; languageName: string } {
  const cleanName = opts.name?.trim() || '';
  const languageName = formatLanguageName(opts.languageCode);

  let label = '';
  if (languageName && cleanName) {
    const alreadyMentionsLanguage = cleanName.toLowerCase().includes(languageName.toLowerCase());
    label = alreadyMentionsLanguage ? cleanName : `${languageName} — ${cleanName}`;
  } else if (languageName) {
    label = languageName;
  } else if (cleanName) {
    label = cleanName;
  } else {
    label = `Audio Track ${opts.trackNumber}`;
  }

  const metaParts: string[] = [];
  if (opts.codec) {
    metaParts.push(opts.codec.toUpperCase());
  }
  const channels = formatChannelLayout(opts.numberOfChannels);
  if (channels) {
    metaParts.push(channels);
  }
  metaParts.push(`Track ${opts.trackNumber}`);

  return {
    label,
    meta: metaParts.join(' · '),
    languageName,
  };
}

export function pickDefaultNativeTrackNumber(
  tracks: ReadonlyArray<{ number: number; isDefault: boolean }>,
): number {
  if (tracks.length === 0) return 1;
  const anyDefault = tracks.some((t) => t.isDefault);
  const allDefault = tracks.every((t) => t.isDefault);
  if (anyDefault && !allDefault) {
    const firstDefault = tracks.find((t) => t.isDefault);
    if (firstDefault) return firstDefault.number;
  }
  return tracks[0].number;
}

export function getPreferredExtractionFormatKeys(
  codec: AudioCodec | string | null | undefined,
): ExtractionContainerKey[] {
  switch (codec) {
    case 'aac':
      return ['mp4', 'webm'];
    case 'mp3':
      return ['mp3', 'mp4', 'webm'];
    case 'opus':
      return ['webm', 'ogg', 'mp4'];
    case 'vorbis':
      return ['webm', 'ogg', 'mp4'];
    case 'flac':
      return ['flac', 'mp4', 'webm'];
    default:
      if (codec && (codec.startsWith('pcm-') || codec === 'ulaw' || codec === 'alaw')) {
        return ['wav', 'mp4', 'webm'];
      }
      return ['mp4', 'webm'];
  }
}

function createOutputFormat(key: ExtractionContainerKey): OutputFormat {
  switch (key) {
    case 'mp4':
      return new Mp4OutputFormat({ fastStart: 'in-memory' });
    case 'webm':
      return new WebMOutputFormat();
    case 'ogg':
      return new OggOutputFormat();
    case 'mp3':
      return new Mp3OutputFormat();
    case 'flac':
      return new FlacOutputFormat();
    case 'wav':
      return new WavOutputFormat();
  }
}

export async function inspectContainerAudioTracks(file: File): Promise<ContainerAudioTrackInfo[]> {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  try {
    const canRead = await input.canRead();
    if (!canRead) return [];

    const audioTracks = await input.getAudioTracks();
    if (!audioTracks.length) return [];

    const rawDetails = await Promise.all(
      audioTracks.map(async (track) => {
        const [name, languageCode, codec, disposition] = await Promise.all([
          track.getName(),
          track.getLanguageCode(),
          track.getCodec(),
          track.getDisposition(),
        ]);
        return {
          track,
          name,
          languageCode,
          codec,
          isDefault: Boolean(disposition.default),
        };
      }),
    );

    const nativeDefaultNumber = pickDefaultNativeTrackNumber(
      rawDetails.map((item) => ({
        number: item.track.number,
        isDefault: item.isDefault,
      })),
    );

    return rawDetails.map(({ track, name, languageCode, codec, isDefault }) => {
      const normalizedLang = normalizeLanguageCode(languageCode);
      const { label, meta, languageName } = buildContainerAudioLabel({
        name,
        languageCode: normalizedLang,
        codec,
        numberOfChannels: track.numberOfChannels,
        trackNumber: track.number,
        isDefault,
      });

      return {
        trackNumber: track.number,
        id: track.id,
        label,
        meta,
        languageCode: normalizedLang,
        languageName,
        codec,
        numberOfChannels: track.numberOfChannels,
        sampleRate: track.sampleRate,
        isDefault,
        isNativeDefault: track.number === nativeDefaultNumber,
      };
    });
  } catch (err) {
    console.warn('Container audio inspection skipped:', err);
    return [];
  } finally {
    input.dispose();
  }
}

export interface ExtractContainerAudioOptions {
  file: File;
  trackNumber: number;
  codec: AudioCodec | null;
  trackLabel: string;
  onProgress?: (progress: number) => void;
  onCreatedConversion?: (conversion: Conversion) => void;
}

export async function extractContainerAudioTrack({
  file,
  trackNumber,
  codec,
  trackLabel,
  onProgress,
  onCreatedConversion,
}: ExtractContainerAudioOptions): Promise<Blob> {
  const candidateKeys = getPreferredExtractionFormatKeys(codec);
  let lastDiscardReason: string | null = null;
  let lastError: unknown = null;

  for (const key of candidateKeys) {
    const input = new Input({
      formats: ALL_FORMATS,
      source: new BlobSource(file),
    });

    try {
      const outputFormat = createOutputFormat(key);
      const target = new BufferTarget();

      const conversion = await Conversion.init({
        input,
        output: new (await import('mediabunny')).Output({
          format: outputFormat,
          target,
        }),
        video: { discard: true },
        audio: (track) => (track.number === trackNumber ? {} : { discard: true }),
        showWarnings: false,
      });

      if (!conversion.isValid) {
        const targetDiscard = conversion.discardedTracks.find(
          (entry) => entry.track.isAudioTrack() && entry.track.number === trackNumber,
        );
        lastDiscardReason =
          targetDiscard?.reason ?? conversion.discardedTracks[0]?.reason ?? null;
        await conversion.cancel();
        continue;
      }

      onCreatedConversion?.(conversion);
      if (onProgress) {
        conversion.onProgress = (progress) => {
          onProgress(progress);
        };
      }

      await conversion.execute();

      if (!target.buffer || target.buffer.byteLength === 0) {
        lastError = new Error('Extracted audio stream was empty.');
        continue;
      }

      return new Blob([target.buffer], { type: outputFormat.mimeType });
    } catch (err) {
      if (err instanceof ConversionCanceledError) {
        throw err;
      }
      lastError = err;
    } finally {
      input.dispose();
    }
  }

  if (lastDiscardReason === 'undecodable_source_codec') {
    throw new Error(
      `Audio track "${trackLabel}" uses ${codec ? codec.toUpperCase() : 'a codec'} that your browser cannot decode.`,
    );
  }
  if (lastDiscardReason === 'no_encodable_target_codec') {
    throw new Error(
      `Your browser cannot re-encode "${trackLabel}" (${codec ? codec.toUpperCase() : 'audio'}) into a playable format.`,
    );
  }
  if (lastError instanceof Error) {
    throw lastError;
  }
  throw new Error(`Could not extract embedded audio track "${trackLabel}".`);
}

export { ConversionCanceledError };
