import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMediaFiles,
  computeAudioDriftCorrection,
  formatEmbeddedTrackLabel,
  getNextTrackSelectionAfterRemoval,
  inferLanguageFromFilename,
  isAudioFile,
  isSubtitleFile,
  isVideoFile,
} from './mediaTracks';

test('media file type predicates classify video, audio, and subtitle files accurately', () => {
  assert.equal(isVideoFile({ name: 'film.mkv', type: '' }), true);
  assert.equal(isVideoFile({ name: 'clip.mp4', type: 'video/mp4' }), true);
  assert.equal(isAudioFile({ name: 'hindi.mp3', type: 'audio/mpeg' }), true);
  assert.equal(isAudioFile({ name: 'commentary.m4a', type: '' }), true);
  assert.equal(isSubtitleFile({ name: 'subs.srt', type: '' }), true);
  assert.equal(isSubtitleFile({ name: 'subs.vtt', type: 'text/vtt' }), true);
  assert.equal(isVideoFile({ name: 'notes.txt', type: 'text/plain' }), false);
});

test('classifyMediaFiles separates mixed batch of video, audio, and subtitle files', () => {
  const result = classifyMediaFiles([
    { name: 'Inception.mp4', type: 'video/mp4' },
    { name: 'Inception.en.srt', type: '' },
    { name: 'Inception.es.vtt', type: 'text/vtt' },
    { name: 'Inception.DirectorsCut.mp3', type: 'audio/mpeg' },
    { name: 'readme.pdf', type: 'application/pdf' },
  ]);

  assert.deepEqual(
    result.videos.map((f) => f.name),
    ['Inception.mp4'],
  );
  assert.deepEqual(
    result.subtitles.map((f) => f.name),
    ['Inception.en.srt', 'Inception.es.vtt'],
  );
  assert.deepEqual(
    result.audios.map((f) => f.name),
    ['Inception.DirectorsCut.mp3'],
  );
});

test('inferLanguageFromFilename extracts language tag or defaults to en', () => {
  assert.equal(inferLanguageFromFilename('movie.es.srt'), 'es');
  assert.equal(inferLanguageFromFilename('movie_es.srt'), 'es');
  assert.equal(inferLanguageFromFilename('movie-fra.vtt'), 'fra');
  assert.equal(inferLanguageFromFilename('movie.srt'), 'en');
});

test('formatEmbeddedTrackLabel produces readable labels with optional language code', () => {
  assert.equal(formatEmbeddedTrackLabel('Director Commentary', 'en', 'Audio', 0), 'Director Commentary (EN)');
  assert.equal(formatEmbeddedTrackLabel('', 'ja', 'Audio', 1), 'Audio 2 (JA)');
  assert.equal(formatEmbeddedTrackLabel('', '', 'Subtitle', 0), 'Subtitle 1');
});

test('computeAudioDriftCorrection corrects drift only outside tolerance', () => {
  assert.equal(computeAudioDriftCorrection(5.1, 5.0), null);
  assert.equal(computeAudioDriftCorrection(5.4, 5.0), 5.0);
  assert.equal(computeAudioDriftCorrection(Number.NaN, 5.0), null);
});

test('getNextTrackSelectionAfterRemoval falls back only when active track is removed', () => {
  assert.equal(getNextTrackSelectionAfterRemoval('ext:1', 'ext:1', 'default'), 'default');
  assert.equal(getNextTrackSelectionAfterRemoval('ext:2', 'ext:1', 'default'), 'ext:2');
  assert.equal(getNextTrackSelectionAfterRemoval('sub:1', 'sub:1', 'off'), 'off');
});
