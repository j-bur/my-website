import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { playSong, setLoopRegion, useSongStore } from './player';
import type { Score } from './score';
import { BEATS_PER_BAR, barToSeconds, nearestBarline, secondsToX, xToBar, xToSeconds, type BarRange } from './timeline';

/** A press has to move this many pixels before it counts as a drag. */
const DRAG_THRESHOLD = 5;
/** Bar 1 starts a little before its first note, after the clef and key. */
const FIRST_BAR_MARGIN = 10;

type Edge = 'first' | 'last';

interface Drag {
  /** The end of the loop being moved, or undefined when drawing a new one. */
  edge?: Edge;
  startX: number;
  startBar: number;
  range: BarRange | null;
}

interface LoopRulerProps {
  score: Score;
  scale: number;
  /** Turn a position on the screen into a position on the score. */
  toScoreX: (clientX: number) => number;
  /** Called while dragging, so the score can scroll when the pointer nears its edge. */
  onDrag: (clientX: number) => void;
}

/** Bar numbers above the staves. Drag across them to loop those bars; click to play from there. */
export function LoopRuler({ score, scale, toScoreX, onDrag }: LoopRulerProps) {
  const region = useSongStore((s) => s.region);
  const loop = useSongStore((s) => s.loop);
  const [draft, setDraft] = useState<BarRange | null>(null);
  const drag = useRef<Drag | null>(null);

  const { bars, columns } = score;
  const barlines = [columns[0][1] - FIRST_BAR_MARGIN, ...bars];
  const shown = draft ?? region;

  const moveEdge = (range: BarRange, edge: Edge, barline: number): BarRange =>
    edge === 'first'
      ? { ...range, first: Math.min(barline + 1, range.last) }
      : { ...range, last: Math.max(barline, range.first) };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    drag.current = {
      edge: (e.target as HTMLElement).dataset.edge as Edge | undefined,
      startX: e.clientX,
      startBar: xToBar(bars, toScoreX(e.clientX)),
      range: null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || (!d.range && Math.abs(e.clientX - d.startX) < DRAG_THRESHOLD)) return;
    onDrag(e.clientX);
    const x = toScoreX(e.clientX);
    if (d.edge && region) {
      d.range = moveEdge(region, d.edge, nearestBarline(barlines, x));
    } else {
      const bar = xToBar(bars, x);
      d.range = { first: Math.min(d.startBar, bar), last: Math.max(d.startBar, bar) };
    }
    setDraft(d.range);
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setDraft(null);
    if (!d) return;
    if (d.range) setLoopRegion(d.range);
    else if (!d.edge) void playSong(xToSeconds(columns, toScoreX(d.startX)));
  };

  const onPointerCancel = () => {
    drag.current = null;
    setDraft(null);
  };

  const onEdgeKey = (e: KeyboardEvent, edge: Edge) => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step || !region) return;
    e.preventDefault();
    const barline = (edge === 'first' ? region.first - 1 : region.last) + step;
    if (barline >= 0 && barline <= bars.length) setLoopRegion(moveEdge(region, edge, barline));
  };

  const beatTicks = bars.flatMap((_, bar) =>
    Array.from({ length: BEATS_PER_BAR - 1 }, (_, i) => secondsToX(columns, barToSeconds(bar + 1, i + 2))));

  return (
    <>
      <div
        className="loop-ruler"
        title="Drag to loop bars, click to play from here"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        {bars.map((_, i) => (
          <span key={i} className="ruler-bar" style={{ left: barlines[i] * scale }}>{i + 1}</span>
        ))}
        {beatTicks.map((x) => <span key={x} className="ruler-beat" style={{ left: x * scale }} />)}
        {shown && (['first', 'last'] as const).map((edge) => (
          <span
            key={edge}
            className="loop-edge"
            data-edge={edge}
            data-on={loop || draft !== null}
            role="slider"
            tabIndex={0}
            aria-label={edge === 'first' ? 'Loop starts at bar' : 'Loop ends after bar'}
            aria-valuemin={1}
            aria-valuemax={bars.length}
            aria-valuenow={shown[edge]}
            style={{ left: barlines[edge === 'first' ? shown.first - 1 : shown.last] * scale }}
            onKeyDown={(e) => onEdgeKey(e, edge)}
          />
        ))}
      </div>
      {shown && (
        <div
          className="loop-region"
          data-on={loop || draft !== null}
          style={{ left: barlines[shown.first - 1] * scale, width: (barlines[shown.last] - barlines[shown.first - 1]) * scale }}
        />
      )}
    </>
  );
}
