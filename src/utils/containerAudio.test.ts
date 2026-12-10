import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContainerAudioLabel,
  formatChannelLayout,
  formatLanguageName,
  getPreferredExtractionFormatKeys,
  normalizeLanguageCode,
  pickDefaultNativeTrackNumber,
} from './containerAudio';

test('normalizeLanguageCode normalizes bibliographic ISO 639-2 codes and ignores unknown tags', () => {
  assert.equal(normalizeLanguageCode('eng'), 'eng');
  assert.equal(normalizeLanguageCode('HIN'), 'hin');
  assert.equal(normalizeLanguageCode('fre'), 'fra');
  assert.equal(normalizeLanguageCode('ger'), 'deu');
  assert.equal(normalizeLanguageCode('und'), '');
  assert.equal(normalizeLanguageCode(''), '');
  assert.equal(normalizeLanguageCode(null), '');
});

test('formatLanguageName resolves human-readable language labels for 2- and 3-letter codes', () => {
  assert.equal(formatLanguageName('eng'), 'English');
  assert.equal(formatLanguageName('hin'), 'Hindi');
  assert.equal(formatLanguageName('spa'), 'Spanish');
  assert.equal(formatLanguageName('fre'), 'French');
  assert.equal(formatLanguageName('ja'), 'Japanese');
  assert.equal(formatLanguageName('und'), '');
});

test('buildContainerAudioLabel avoids redundant language duplication and formats channel metadata', () => {
  const hindiTrack = buildContainerAudioLabel({
    name: null,
    languageCode: 'hin',
    codec: 'aac',
    numberOfChannels: 2,
    trackNumber: 2,
  });
  assert.equal(hindiTrack.label, 'Hindi');
  assert.equal(hindiTrack.meta, 'AAC · Stereo · Track 2');

  const commentaryTrack = buildContainerAudioLabel({
    name: 'Director Commentary',
    languageCode: 'eng',
    codec: 'opus',
    numberOfChannels: 6,
    trackNumber: 3,
  });
  assert.equal(commentaryTrack.label, 'English — Director Commentary');
  assert.equal(commentaryTrack.meta, 'OPUS · 5.1 · Track 3');

  const duplicateNameTrack = buildContainerAudioLabel({
    name: 'Hindi Stereo',
    languageCode: 'hin',
    codec: 'aac',
    numberOfChannels: 2,
    trackNumber: 2,
  });
  assert.equal(duplicateNameTrack.label, 'Hindi Stereo');
  assert.equal(formatChannelLayout(8), '7.1');
});

test('pickDefaultNativeTrackNumber detects the native default stream accurately', () => {
  assert.equal(
    pickDefaultNativeTrackNumber([
      { number: 1, isDefault: true },
      { number: 2, isDefault: true },
    ]),
    1,
  );
  assert.equal(
    pickDefaultNativeTrackNumber([
      { number: 1, isDefault: false },
      { number: 2, isDefault: true },
    ]),
    2,
  );
  assert.equal(
    pickDefaultNativeTrackNumber([
      { number: 1, isDefault: false },
      { number: 2, isDefault: false },
    ]),
    1,
  );
});

test('getPreferredExtractionFormatKeys prioritizes stream-copy friendly output containers', () => {
  assert.deepEqual(getPreferredExtractionFormatKeys('aac'), ['mp4', 'webm']);
  assert.deepEqual(getPreferredExtractionFormatKeys('opus'), ['webm', 'ogg', 'mp4']);
  assert.deepEqual(getPreferredExtractionFormatKeys('mp3'), ['mp3', 'mp4', 'webm']);
  assert.deepEqual(getPreferredExtractionFormatKeys('pcm-s16'), ['wav', 'mp4', 'webm']);
  assert.deepEqual(getPreferredExtractionFormatKeys('ac3'), ['mp4', 'webm']);
});
