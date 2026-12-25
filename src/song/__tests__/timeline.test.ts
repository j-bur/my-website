import { describe, expect, it } from 'vitest';
import { INSTRUMENTS } from '../instruments';
import { SONG_NOTES } from '../notes';
import { cleanScore, loadRawScore } from '../score';
import {
  barRangeToSeconds, barToSeconds, nearestBarline, notesBetween, secondsToX, SONG_SECONDS, stretchesPlayed, xToBar, xToSeconds,
} from '../timeline';

const score = cleanScore;
const scores = [['clean', cleanScore], ['raw', await loadRawScore()]] as const;

describe('timeline', () => {
  it('converts bars and beats to seconds', () => {
    expect(barToSeconds(1)).toBe(0);
    expect(barToSeconds(6, 3)).toBe(11);
    expect(barRangeToSeconds({ first: 3, last: 5 })).toEqual({ start: 4, end: 10 });
  });

  it('goes from time to the score and back', () => {
    for (const seconds of [0, 3.25, 11, 19.75]) {
      expect(xToSeconds(score.columns, secondsToX(score.columns, seconds))).toBeCloseTo(seconds, 5);
    }
  });

  it('stays on the score after the last bar', () => {
    expect(secondsToX(score.columns, SONG_SECONDS)).toBeLessThanOrEqual(score.width);
    expect(secondsToX(score.columns, -1)).toBe(score.columns[0][1]);
  });

  it('returns each note once as time moves on', () => {
    const notes = SONG_NOTES.fiddle;
    let found = 0;
    for (let t = 0; t < SONG_SECONDS; t += 0.016) found += notesBetween(notes, t === 0 ? -1 : t - 0.016, t).length;
    expect(found).toBe(notes.length);
  });

  it('finds bars and barlines on the score', () => {
    const bars = [100, 200, 300];
    expect([0, 99, 100, 250, 999].map((x) => xToBar(bars, x))).toEqual([1, 1, 2, 3, 3]);
    expect([-5, 40, 60, 160, 999].map((x) => nearestBarline([0, ...bars], x))).toEqual([0, 0, 1, 2, 3]);
  });

  it('returns each note once per round of a loop, and none after a jump', () => {
    const loop = barRangeToSeconds({ first: 7, last: 8 });
    const count = (from: number, to: number) =>
      stretchesPlayed(from, to, loop).reduce((sum, { start, end }) => sum + notesBetween(SONG_NOTES.cello, start, end).length, 0);
    const once = SONG_NOTES.cello.filter(([beat]) => beat >= 24 && beat < 32).length;
    let found = 0;
    let at = loop.start - 0.001;
    for (let step = 0; step < 1000; step++) { // two rounds of four seconds
      const next = at + 0.008 >= loop.end ? at + 0.008 - 4 : at + 0.008;
      found += count(at, next);
      at = next;
    }
    expect(found).toBe(once * 2);
    expect(stretchesPlayed(5, 9, loop)).toEqual([]);
    expect(stretchesPlayed(18, 13, loop)).toEqual([]);
    expect(stretchesPlayed(9, 5, null)).toEqual([]);
  });
});

describe('generated song data', () => {
  it.each(scores)('has columns that only move forward, with every bar in its place (%s)', (_, score) => {
    score.columns.forEach(([beat, x], i) => {
      if (i === 0) return;
      expect(beat).toBeGreaterThan(score.columns[i - 1][0]);
      expect(x).toBeGreaterThan(score.columns[i - 1][1]);
    });
    expect(score.bars).toHaveLength(10);
    score.bars.slice(0, 9).forEach((barline, i) => {
      const downbeat = secondsToX(score.columns, barToSeconds(i + 2));
      expect(downbeat).toBeGreaterThan(barline);
      expect(downbeat - barline).toBeLessThan(30);
    });
  });

  it('has a staff and in-range notes for every instrument', () => {
    for (const { id } of INSTRUMENTS) {
      for (const [, { rows }] of scores) expect(rows[id]).toBeDefined();
      expect(SONG_NOTES[id].length).toBeGreaterThan(0);
      for (const [beat, strength, voices] of SONG_NOTES[id]) {
        expect(beat).toBeGreaterThanOrEqual(0);
        expect(beat).toBeLessThan(40);
        expect(voices.length).toBeGreaterThan(0);
        for (const [height, beats] of voices) {
          expect(height).toBeGreaterThanOrEqual(0);
          expect(height).toBeLessThanOrEqual(1);
          expect(beats).toBeGreaterThanOrEqual(0);
          expect(beat + beats).toBeLessThan(44);
        }
        expect(strength).toBeGreaterThan(0);
        expect(strength).toBeLessThanOrEqual(1);
      }
    }
  });
});
