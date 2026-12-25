import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { INSTRUMENTS } from './instruments';
import { LoopRuler } from './LoopRuler';
import { pauseSong, playSong, seekSong, songLoop, songPosition, toggleInstrument, useSongStore } from './player';
import type { Score } from './score';
import { Switch } from './Switch';
import { BEATS_PER_BAR, SECONDS_PER_BEAT, secondsToX, xToSeconds } from './timeline';

/** Height of the switch above each staff, in pixels. */
const NAME_HEIGHT = 34;
/** Space the header, controls and ruler need above the score. */
const PAGE_TOP = 230;
/** Empty space left of the staves, in pixels. Matches the padding in song.css. */
const SHEET_PADDING = 16;
/** The moving line rests this far across the view while the score scrolls under it. */
const FOLLOW_AT = 0.35;
/** After the visitor scrolls the score by hand, wait this long before following again. */
const FOLLOW_PAUSE_MS = 2500;
/** A press has to move this many pixels before it counts as a drag. */
const DRAG_THRESHOLD = 5;
/** Dragging this close to the side of the view scrolls it. */
const EDGE_SCROLL_ZONE = 40;

/** Fit all five instruments on the screen where possible, but keep notes readable. */
function fitScale(score: Score): number {
  const rowsHeight = INSTRUMENTS.reduce((sum, { id }) => sum + score.rows[id].height, 0);
  const room = window.innerHeight - PAGE_TOP - INSTRUMENTS.length * NAME_HEIGHT;
  return Math.min(Math.max(room / rowsHeight, 0.85), 1.25);
}

export function ScoreView({ score }: { score: Score }) {
  const muted = useSongStore((s) => s.muted);
  const [, setWindowHeight] = useState(window.innerHeight);
  const scale = fitScale(score);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  /** The score stays where the visitor put it until this time. */
  const followAgainAt = useRef(0);
  /** A mouse press on the staves or a press on the knob, which may turn into a drag. */
  const press = useRef<{ x: number; dragging: boolean; wasPlaying: boolean } | null>(null);
  const skipClick = useRef(false);

  useEffect(() => {
    const onResize = () => setWindowHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Move the line every frame without re-rendering React.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const line = lineRef.current;
    const knob = knobRef.current;
    if (!scroller || !line || !knob) return;

    let frame = 0;
    let lastSeconds = -1;
    const onHandScroll = () => { followAgainAt.current = performance.now() + FOLLOW_PAUSE_MS; };

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const seconds = songPosition();
      if (seconds === lastSeconds) return;
      const x = secondsToX(score.columns, seconds) * scale;
      line.style.transform = `translateX(${x}px)`;

      const beat = Math.floor(seconds / SECONDS_PER_BEAT);
      if (beat !== Math.floor(lastSeconds / SECONDS_PER_BEAT)) {
        knob.setAttribute('aria-valuenow', String(beat));
        knob.setAttribute('aria-valuetext', `Bar ${Math.floor(beat / BEATS_PER_BAR) + 1}, beat ${(beat % BEATS_PER_BAR) + 1}`);
      }

      if (performance.now() > followAgainAt.current) {
        // A loop that fits in the view stays still; otherwise the score scrolls under the line.
        const loop = songLoop();
        const loopStart = loop ? secondsToX(score.columns, loop.start) * scale : 0;
        const loopEnd = loop ? secondsToX(score.columns, loop.end) * scale : Infinity;
        const loopFits = loopEnd - loopStart < scroller.clientWidth * 0.85 && x >= loopStart;
        const target = Math.max(loopFits ? (loopStart + loopEnd - scroller.clientWidth) / 2 : x - scroller.clientWidth * FOLLOW_AT, 0);
        const jump = target - scroller.scrollLeft;
        // Glide in normal play; go straight there after a jump in the song.
        scroller.scrollLeft = Math.abs(seconds - lastSeconds) > 0.5 && !loopFits
          ? target
          : scroller.scrollLeft + jump * (Math.abs(jump) < 2 ? 1 : 0.15);
      }
      lastSeconds = seconds;
    };
    frame = requestAnimationFrame(tick);

    scroller.addEventListener('wheel', onHandScroll, { passive: true });
    scroller.addEventListener('touchmove', onHandScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener('wheel', onHandScroll);
      scroller.removeEventListener('touchmove', onHandScroll);
    };
  }, [scale, score]);

  const toScoreX = useCallback((clientX: number) =>
    (clientX - (sheetRef.current?.getBoundingClientRect().left ?? 0) - SHEET_PADDING) / scale, [scale]);

  const toSeconds = (clientX: number) => xToSeconds(score.columns, toScoreX(clientX));

  /** Hold the view still during a drag, and scroll it when the pointer reaches a side. */
  const onDrag = useCallback((clientX: number) => {
    followAgainAt.current = performance.now() + FOLLOW_PAUSE_MS;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const { left, right } = scroller.getBoundingClientRect();
    if (clientX > right - EDGE_SCROLL_ZONE) scroller.scrollLeft += 14;
    else if (clientX < left + EDGE_SCROLL_ZONE) scroller.scrollLeft -= 14;
  }, []);

  const startPress = (e: PointerEvent) => {
    skipClick.current = false;
    if (e.button !== 0) return;
    press.current = { x: e.clientX, dragging: false, wasPlaying: useSongStore.getState().playing };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const movePress = (e: PointerEvent) => {
    const p = press.current;
    if (!p || (!p.dragging && Math.abs(e.clientX - p.x) < DRAG_THRESHOLD)) return;
    if (!p.dragging) {
      p.dragging = true;
      pauseSong();
    }
    onDrag(e.clientX);
    seekSong(toSeconds(e.clientX));
  };

  /** Returns true if the press was a drag. */
  const endPress = (playAfterwards: boolean): boolean => {
    const p = press.current;
    press.current = null;
    if (!p?.dragging) return false;
    followAgainAt.current = 0;
    if (playAfterwards || p.wasPlaying) void playSong();
    return true;
  };

  // On a touch screen, dragging the staves scrolls them, so only a mouse scrubs there.
  const onStavesDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && !(e.target as Element).closest('button')) startPress(e);
  };

  const onStavesClick = (e: MouseEvent) => {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    if (!(e.target as Element).closest('button')) void playSong(toSeconds(e.clientX));
  };

  const onKnobKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    const beat = Math.round(songPosition() / SECONDS_PER_BEAT) + step;
    seekSong(Math.min(Math.max(beat, 0), score.bars.length * BEATS_PER_BAR - 1) * SECONDS_PER_BEAT);
  };

  return (
    <div className="score" ref={scrollerRef} tabIndex={0} role="region" aria-label="Sheet music">
      <svg width="0" height="0" className="score-symbols" aria-hidden="true">
        <defs dangerouslySetInnerHTML={{ __html: score.defs }} />
      </svg>
      <div className="score-sheet" ref={sheetRef} style={{ width: score.width * scale }}>
        <LoopRuler score={score} scale={scale} toScoreX={toScoreX} onDrag={onDrag} />
        <div
          className="score-staves"
          onClick={onStavesClick}
          onPointerDown={onStavesDown}
          onPointerMove={movePress}
          onPointerUp={() => { skipClick.current = endPress(true); }}
          onPointerCancel={() => { endPress(false); }}
        >
          {INSTRUMENTS.map(({ id, name, color }) => {
            const row = score.rows[id];
            return (
              <div key={id} className="score-row" data-muted={muted[id]} style={{ '--part': color } as CSSProperties}>
                <Switch on={!muted[id]} onToggle={() => toggleInstrument(id)} className="part-name">{name}</Switch>
                <svg
                  className="score-staff"
                  width={score.width * scale}
                  height={row.height * scale}
                  viewBox={`0 ${row.top} ${score.width} ${row.height}`}
                  aria-hidden="true"
                  dangerouslySetInnerHTML={{ __html: row.svg }}
                />
              </div>
            );
          })}
        </div>
        <div className="score-line" ref={lineRef}>
          <span
            ref={knobRef}
            className="score-knob"
            role="slider"
            tabIndex={0}
            aria-label="Place in the song"
            aria-valuemin={0}
            aria-valuemax={score.bars.length * BEATS_PER_BAR - 1}
            aria-valuenow={0}
            onPointerDown={startPress}
            onPointerMove={movePress}
            onPointerUp={() => { endPress(false); }}
            onPointerCancel={() => { endPress(false); }}
            onKeyDown={onKnobKey}
          />
        </div>
      </div>
    </div>
  );
}
