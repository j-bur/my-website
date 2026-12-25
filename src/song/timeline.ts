/**
 * Pure helpers that turn time into places on the score and back.
 * The song is 4/4 at 120 beats per minute, so one beat lasts half a second.
 */
import type { SongNote } from './notes';

export const SECONDS_PER_BEAT = 0.5;
export const BEATS_PER_BAR = 4;
/** Ten bars of music and one silent bar for the last chord to ring. */
export const SONG_SECONDS = 22;

/** [beat from the start, x on the score], sorted by beat. */
export type ScoreColumn = readonly [beat: number, x: number];

/** Whole bars, counted from 1; both ends are included. */
export interface BarRange { first: number; last: number }

/** A stretch of the song in seconds. */
export interface Stretch { start: number; end: number }

export function barToSeconds(bar: number, beat = 1): number {
  return ((bar - 1) * BEATS_PER_BAR + (beat - 1)) * SECONDS_PER_BEAT;
}

export function barRangeToSeconds({ first, last }: BarRange): Stretch {
  return { start: barToSeconds(first), end: barToSeconds(last + 1) };
}

/** The bar at a place on the score. `bars` holds the x where each bar ends. */
export function xToBar(bars: readonly number[], x: number): number {
  const bar = bars.findIndex((end) => x < end);
  return bar < 0 ? bars.length : bar + 1;
}

/** Index of the barline closest to a place on the score. */
export function nearestBarline(barlines: readonly number[], x: number): number {
  let best = 0;
  barlines.forEach((at, i) => { if (Math.abs(at - x) < Math.abs(barlines[best] - x)) best = i; });
  return best;
}

function interpolate(columns: readonly ScoreColumn[], value: number, from: 0 | 1, to: 0 | 1): number {
  const first = columns[0];
  const last = columns[columns.length - 1];
  if (value <= first[from]) return first[to];
  if (value >= last[from]) return last[to];
  let lo = 0;
  let hi = columns.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (columns[mid][from] <= value) lo = mid;
    else hi = mid;
  }
  const a = columns[lo];
  const b = columns[hi];
  return a[to] + ((value - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
}

export function secondsToX(columns: readonly ScoreColumn[], seconds: number): number {
  return interpolate(columns, seconds / SECONDS_PER_BEAT, 0, 1);
}

export function xToSeconds(columns: readonly ScoreColumn[], x: number): number {
  return interpolate(columns, x, 1, 0) * SECONDS_PER_BEAT;
}

/** Notes that start after `from` and no later than `to` (both in seconds). */
export function notesBetween(notes: readonly SongNote[], from: number, to: number): SongNote[] {
  const a = from / SECONDS_PER_BEAT;
  const b = to / SECONDS_PER_BEAT;
  return notes.filter(([beat]) => beat > a && beat <= b);
}

/** Longest gap between two looks at the clock that still counts as steady playing, in seconds. */
const LONGEST_FRAME = 0.25;
/** Keeps a note that sits exactly on the end of a loop out, and one on its start in. */
const JUST_BEFORE = 0.01;

/**
 * The stretches of song heard since the last look at the clock: normally one, two when a
 * loop went round in between, and none after a jump or a long gap (a hidden tab, say).
 */
export function stretchesPlayed(from: number, to: number, loop: Stretch | null): Stretch[] {
  if (to >= from) return to - from <= LONGEST_FRAME ? [{ start: from, end: to }] : [];
  if (!loop || from > loop.end || to < loop.start) return [];
  if (loop.end - from + (to - loop.start) > LONGEST_FRAME) return [];
  return [
    { start: from, end: loop.end - JUST_BEFORE },
    { start: loop.start - JUST_BEFORE, end: to },
  ];
}
