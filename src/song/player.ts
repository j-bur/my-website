/**
 * The song's audio player. It lives outside React so the music keeps playing
 * when the visitor leaves the song page and goes back to the mesh.
 *
 * Each instrument is its own recording. All five start on the same audio-clock
 * tick, so they stay together, and switching one off only turns its volume down.
 */
import { create } from 'zustand';
import { INSTRUMENTS, type InstrumentId } from './instruments';
import { barRangeToSeconds, SONG_SECONDS, type BarRange, type Stretch } from './timeline';

type Status = 'idle' | 'loading' | 'ready' | 'error';

interface SongState {
  status: Status;
  playing: boolean;
  /** True once the visitor has pressed play; the mesh then shows the instruments. */
  started: boolean;
  loop: boolean;
  /** The bars chosen for looping; without them, looping repeats the whole song. */
  region: BarRange | null;
  muted: Record<InstrumentId, boolean>;
}

const NOTHING_MUTED: Record<InstrumentId, boolean> = {
  fiddle: false, guitar: false, cello: false, piano: false, percussion: false,
};

export const useSongStore = create<SongState>(() => ({
  status: 'idle',
  playing: false,
  started: false,
  loop: false,
  region: null,
  muted: NOTHING_MUTED,
}));

const { getState, setState } = useSongStore;

/** Short pause before the sound starts, so every part is scheduled in time. */
const START_DELAY = 0.05;

/** Loops can be changed under the running music, but not this close to their end (seconds). */
const LOOP_END_MARGIN = 0.1;

const WHOLE_SONG: Stretch = { start: 0, end: SONG_SECONDS };

/** With some parts off, the others can peak just above full scale; this keeps them under. */
const MASTER_LEVEL = 0.95;

let context: AudioContext | null = null;
let loading: Promise<void> | null = null;
const buffers = new Map<InstrumentId, AudioBuffer>();
const gains = new Map<InstrumentId, GainNode>();
let sources: AudioBufferSourceNode[] = [];
/** Audio-clock time at which the song's first beat was (or would have been) heard. */
let songStart = 0;
/** Where to resume from while stopped, in seconds. */
let restingPosition = 0;
/** Goes up on every play, pause or seek, so a slow load cannot start old requests. */
let request = 0;
/** The mesh keeps the short teaser going round even if the page's loop is off. */
let loopOnMesh = false;
/** The loop the running sources follow, or null if they play to the end. */
let activeLoop: Stretch | null = null;
/** Whether looping was on before bars were chosen, to go back to on reset. */
let loopBeforeRegion = false;

function getContext(): AudioContext {
  if (!context) {
    // Lets iPhones play the song even when the ring/silent switch is on silent.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    context = new AudioContext();
  }
  return context;
}

async function loadInstrument(id: InstrumentId, ctx: AudioContext): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}song/${id}.mp3`);
  if (!response.ok) throw new Error(`Could not load ${id}: ${response.status}`);
  buffers.set(id, await ctx.decodeAudioData(await response.arrayBuffer()));
}

/** Fetch and decode the five parts. Safe to call more than once. */
export function loadSong(): Promise<void> {
  if (loading) return loading;
  setState({ status: 'loading' });
  loading = (async () => {
    const ctx = getContext();
    await Promise.all(INSTRUMENTS.map(({ id }) => loadInstrument(id, ctx)));
    const master = ctx.createGain();
    master.gain.value = MASTER_LEVEL;
    master.connect(ctx.destination);
    for (const { id } of INSTRUMENTS) {
      const gain = ctx.createGain();
      gain.gain.value = getState().muted[id] ? 0 : 1;
      gain.connect(master);
      gains.set(id, gain);
    }
    setState({ status: 'ready' });
  })();
  loading.catch(() => {
    loading = null; // the next press of play tries again
    setState({ status: 'error', playing: false });
  });
  return loading;
}

function stopSources(): void {
  for (const source of sources) {
    source.onended = null;
    source.stop();
    source.disconnect();
  }
  sources = [];
}

/** Position in the song at a time on the audio clock, going round the active loop. */
function positionAt(time: number): number {
  const elapsed = time - songStart;
  if (!activeLoop || elapsed < activeLoop.end) return elapsed;
  const { start, end } = activeLoop;
  return start + ((elapsed - start) % (end - start));
}

/** The loop that applies to music playing at this position. */
function loopFrom(position: number): Stretch | null {
  const { loop, region } = getState();
  if (loop && region) {
    const stretch = barRangeToSeconds(region);
    // Past the chosen bars, the music plays on to the end, as in an audio editor.
    if (position < stretch.end) return stretch;
    return loopOnMesh ? WHOLE_SONG : null;
  }
  return loop || loopOnMesh ? WHOLE_SONG : null;
}

function setSourceLoop(source: AudioBufferSourceNode): void {
  if (activeLoop) {
    source.loopStart = activeLoop.start;
    source.loopEnd = activeLoop.end;
  }
  source.loop = activeLoop !== null;
}

/** Give the running sources another loop without interrupting them. */
function changeLoop(next: Stretch | null): void {
  if (!context || sources.length === 0) return;
  songStart = context.currentTime - positionAt(context.currentTime);
  activeLoop = next;
  sources.forEach(setSourceLoop);
}

function startSources(from: number): void {
  const ctx = getContext();
  stopSources();
  const when = ctx.currentTime + START_DELAY;
  songStart = when - from;
  activeLoop = loopFrom(from);
  for (const { id } of INSTRUMENTS) {
    const source = ctx.createBufferSource();
    source.buffer = buffers.get(id)!;
    setSourceLoop(source);
    source.connect(gains.get(id)!);
    source.start(when, from);
    sources.push(source);
  }
  sources[0].onended = () => {
    stopSources();
    restingPosition = 0;
    setState({ playing: false });
  };
}

/** Where the song is now, in seconds, matched to what is coming out of the speakers. */
export function songPosition(): number {
  if (!context || sources.length === 0) return restingPosition;
  const latency = context.outputLatency || 0;
  return Math.min(Math.max(positionAt(context.currentTime - latency), 0), SONG_SECONDS);
}

/** The stretch being repeated right now, if any. */
export function songLoop(): Stretch | null {
  return sources.length > 0 ? activeLoop : null;
}

export async function playSong(from = restingPosition): Promise<void> {
  const mine = ++request;
  const ctx = getContext();
  void ctx.resume(); // must happen inside the click, before anything is awaited
  setState({ playing: true, started: true });
  try {
    await loadSong();
  } catch {
    return; // status is already 'error'
  }
  await ctx.resume();
  if (mine !== request) return;
  startSources(from >= SONG_SECONDS ? 0 : Math.max(from, 0));
}

export function pauseSong(): void {
  request++;
  restingPosition = songPosition();
  stopSources();
  setState({ playing: false });
}

export function toggleSong(): void {
  if (getState().playing) pauseSong();
  else void playSong();
}

/** Move to a place in the song; keeps playing if it was playing. */
export function seekSong(seconds: number): void {
  if (getState().playing) void playSong(seconds);
  else restingPosition = seconds;
}

export function toggleInstrument(id: InstrumentId): void {
  const muted = { ...getState().muted, [id]: !getState().muted[id] };
  setState({ muted });
  const gain = gains.get(id);
  if (gain && context) gain.gain.setTargetAtTime(muted[id] ? 0 : 1, context.currentTime, 0.03);
}

/** Follow the loop button and the chosen bars; music outside those bars moves to their start. */
function applyLoop(): void {
  const { loop, region } = getState();
  if (!context || sources.length === 0) return;
  const position = positionAt(context.currentTime);
  if (loop && region) {
    const { start, end } = barRangeToSeconds(region);
    if (position < start || position > end - LOOP_END_MARGIN) {
      void playSong(start);
      return;
    }
  }
  changeLoop(loopFrom(position));
}

export function toggleLoop(): void {
  setState({ loop: !getState().loop });
  applyLoop();
}

/** Choose bars to repeat. This also turns looping on. */
export function setLoopRegion(region: BarRange): void {
  if (!getState().region) loopBeforeRegion = getState().loop;
  setState({ region, loop: true });
  if (!getState().playing) restingPosition = barRangeToSeconds(region).start;
  applyLoop();
}

export function resetLoopRegion(): void {
  setState({ region: null, loop: loopBeforeRegion });
  applyLoop();
}

export function setLoopOnMesh(on: boolean): void {
  loopOnMesh = on;
  // Chosen bars keep repeating on the mesh; only the whole song is affected.
  if (!context || (activeLoop && activeLoop !== WHOLE_SONG)) return;
  changeLoop(loopFrom(positionAt(context.currentTime)));
}
