import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProgressPercent,
  computeResumeTime,
  filterRecentVideos,
  formatBytes,
  formatTime,
  makeFileFingerprint,
  sortRecentVideos,
  srtToVtt,
  type VideoRecord,
} from './videoPersistence';

test('makeFileFingerprint creates deterministic unique file identity', () => {
  const id = makeFileFingerprint({
    name: 'Inception.2010.mkv',
    size: 4294967296,
    lastModified: 1700000000000,
  });
  assert.equal(id, 'Inception.2010.mkv::4294967296::1700000000000');
});

test('formatTime formats seconds, minutes, and hours cleanly', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(-5), '0:00');
  assert.equal(formatTime(Number.NaN), '0:00');
  assert.equal(formatTime(9), '0:09');
  assert.equal(formatTime(75), '1:15');
  assert.equal(formatTime(3661), '1:01:01');
});

test('formatBytes formats file sizes across units', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(1048576 * 12.5), '12.5 MB');
  assert.equal(formatBytes(1073741824 * 2), '2.0 GB');
});

test('srtToVtt converts SRT timestamps and strips BOM', () => {
  const srt = '\uFEFF1\r\n00:00:01,500 --> 00:00:04,250\r\nHello world!\r\n';
  const expected = 'WEBVTT\n\n1\n00:00:01.500 --> 00:00:04.250\nHello world!\n';
  assert.equal(srtToVtt(srt), expected);
});

test('computeResumeTime skips near-start and near-end positions', () => {
  assert.equal(computeResumeTime(1.5, 120), 0);
  assert.equal(computeResumeTime(2.0, 120), 0);
  assert.equal(computeResumeTime(45.2, 120), 45.2);
  assert.equal(computeResumeTime(117.5, 120), 0);
  assert.equal(computeResumeTime(30, 0), 30);
});

test('computeProgressPercent clamps between 0 and 100', () => {
  assert.equal(computeProgressPercent(0, 0), 0);
  assert.equal(computeProgressPercent(30, 120), 25);
  assert.equal(computeProgressPercent(150, 120), 100);
  assert.equal(computeProgressPercent(-10, 120), 0);
});

test('sortRecentVideos and filterRecentVideos sort by most recent and match case-insensitively', () => {
  const records: VideoRecord[] = [
    {
      id: 'a',
      name: 'Alpha_Clip.mp4',
      size: 100,
      lastModified: 1,
      currentTime: 10,
      duration: 100,
      playbackRate: 1,
      updatedAt: 1000,
      handle: null,
    },
    {
      id: 'b',
      name: 'Beta_Movie.mkv',
      size: 200,
      lastModified: 2,
      currentTime: 50,
      duration: 100,
      playbackRate: 1.25,
      updatedAt: 3000,
      handle: null,
    },
    {
      id: 'c',
      name: 'Gamma_Show.webm',
      size: 300,
      lastModified: 3,
      currentTime: 20,
      duration: 100,
      playbackRate: 1,
      updatedAt: 2000,
      handle: null,
    },
  ];

  assert.deepEqual(
    sortRecentVideos(records).map((r) => r.id),
    ['b', 'c', 'a'],
  );

  assert.deepEqual(
    filterRecentVideos(records, 'movie').map((r) => r.id),
    ['b'],
  );
});
