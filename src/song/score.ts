/** The two engravings of the song. Both are generated; see CLAUDE.md in this folder. */
import type { InstrumentId } from './instruments';
import type { ScoreColumn } from './timeline';
import cleanJson from './score.json?raw';

export interface Score {
  width: number;
  columns: ScoreColumn[];
  /** Where each bar ends, on the same scale as `width`. */
  bars: number[];
  rows: Record<InstrumentId, { top: number; height: number; svg: string }>;
  /** Shared outlines of the music symbols, referenced by the rows. */
  defs: string;
}

/** Engraved for reading: standard notation, chord symbols for the guitar. */
export const cleanScore = JSON.parse(cleanJson) as Score;

/** The composer's working score, close to how it looks in Dorico. Fetched only when asked for. */
export async function loadRawScore(): Promise<Score> {
  return JSON.parse((await import('./score-raw.json?raw')).default) as Score;
}
