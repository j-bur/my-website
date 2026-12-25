import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Just enough of Web Audio to follow what the player asks for. */
const sources: { loop: boolean; loopStart: number; loopEnd: number; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }[] = [];
let now = 0;
class FakeAudioContext {
  get currentTime() { return now; }
  outputLatency = 0;
  destination = {};
  resume = vi.fn(async () => undefined);
  decodeAudioData = vi.fn(async () => ({ duration: 22 }));
  createGain = () => ({ gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn() });
  createBufferSource = () => {
    const source = { loop: false, loopStart: 0, loopEnd: 0, buffer: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null };
    sources.push(source);
    return source;
  };
}

async function openPage() {
  vi.resetModules();
  const { SongPage } = await import('../SongPage');
  const player = await import('../player');
  render(<MemoryRouter><SongPage /></MemoryRouter>);
  return player;
}

/** Drag along the ruler from the middle of one bar to the middle of another. */
async function dragOverBars(first: number, last: number) {
  const { cleanScore } = await import('../score');
  const ruler = document.querySelector('.loop-ruler')!;
  const width = parseFloat((document.querySelector('.score-sheet') as HTMLElement).style.width);
  const middle = (bar: number) => {
    const start = bar === 1 ? cleanScore.columns[0][1] : cleanScore.bars[bar - 2];
    return 16 + ((start + cleanScore.bars[bar - 1]) / 2) * (width / cleanScore.width);
  };
  fireEvent.pointerDown(ruler, { button: 0, clientX: middle(first) });
  fireEvent.pointerMove(ruler, { clientX: middle(last) });
  fireEvent.pointerUp(ruler, { clientX: middle(last) });
}

describe('SongPage', () => {
  beforeEach(() => {
    sources.length = 0;
    now = 0;
    // jsdom has no pointer capture
    HTMLElement.prototype.setPointerCapture = vi.fn();
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('starts all five parts at the same moment and stops them together', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(sources).toHaveLength(5));
    const starts = sources.map((s) => s.start.mock.calls[0]);
    expect(new Set(starts.map(String)).size).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    for (const s of sources) expect(s.stop).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('switches one instrument off and on again', async () => {
    const { useSongStore } = await openPage();
    const cello = screen.getByRole('switch', { name: 'Cello' });
    fireEvent.click(cello);
    expect(cello).toHaveAttribute('aria-checked', 'false');
    expect(useSongStore.getState().muted).toMatchObject({ cello: true, fiddle: false });
    fireEvent.click(cello);
    expect(cello).toHaveAttribute('aria-checked', 'true');
  });

  it('plays from a bar named in the analysis', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'the second half of bar 6' }));
    await waitFor(() => expect(sources).toHaveLength(5));
    expect(sources[0].start.mock.calls[0][1]).toBe(11);
  });

  it('repeats only while asked to', async () => {
    const { setLoopOnMesh } = await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(sources).toHaveLength(5));
    expect(sources.every((s) => !s.loop)).toBe(true);
    setLoopOnMesh(true);
    expect(sources.every((s) => s.loop)).toBe(true);
    setLoopOnMesh(false);
    fireEvent.click(screen.getByRole('button', { name: 'Loop' }));
    expect(sources.every((s) => s.loop)).toBe(true);
  });

  it('loops whole bars drawn on the ruler, and forgets them on reset', async () => {
    const { useSongStore } = await openPage();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
    await dragOverBars(5, 3); // backwards works too
    expect(useSongStore.getState()).toMatchObject({ region: { first: 3, last: 5 }, loop: true, playing: false });
    expect(screen.getByRole('button', { name: 'Loop' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(sources).toHaveLength(5));
    expect(sources[0].start.mock.calls[0][1]).toBe(4);
    expect(sources[0]).toMatchObject({ loop: true, loopStart: 4, loopEnd: 10 });

    fireEvent.click(screen.getByRole('button', { name: 'Loop' }));
    expect(sources[0].loop).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(useSongStore.getState()).toMatchObject({ region: null, loop: false });
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  it('keeps its place when the loop changes under playing music', async () => {
    const { playSong, setLoopRegion, songPosition, toggleLoop } = await openPage();
    await playSong(4);
    await waitFor(() => expect(sources).toHaveLength(5));
    now = 1.05; // one second in, after the short scheduling delay
    expect(songPosition()).toBeCloseTo(5);
    setLoopRegion({ first: 3, last: 3 }); // 4 to 6 seconds
    expect(sources).toHaveLength(5);
    now = 2.55;
    expect(songPosition()).toBeCloseTo(4.5); // went round once
    toggleLoop();
    now = 4.55;
    expect(songPosition()).toBeCloseTo(6.5); // and now plays on
    setLoopRegion({ first: 1, last: 2 }); // elsewhere, so the music moves there
    await waitFor(() => expect(sources).toHaveLength(10));
    expect(sources[5].start.mock.calls[0][1]).toBe(0);
  });

  it('plays from the spot clicked on the staves, playing or not', async () => {
    await openPage();
    fireEvent.click(document.querySelector('.score-staves')!, { clientX: 100000 });
    await waitFor(() => expect(sources).toHaveLength(5));
    expect(sources[0].start.mock.calls[0][1]).toBe(20);
    fireEvent.click(document.querySelector('.score-staves')!, { clientX: 0 });
    await waitFor(() => expect(sources).toHaveLength(10));
    expect(sources[5].start.mock.calls[0][1]).toBe(0);
  });

  it('shows the raw score on request', async () => {
    await openPage();
    const raw = screen.getByRole('switch', { name: 'Raw score' });
    const width = () => (document.querySelector('.score-staff') as SVGElement).getAttribute('viewBox');
    const clean = width();
    fireEvent.click(raw);
    await waitFor(() => expect(width()).not.toBe(clean), { timeout: 4000 }); // a separate, larger file
    fireEvent.click(raw);
    expect(width()).toBe(clean);
  });

  it('says so when the music cannot be loaded, and tries again on the next press', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
    await openPage();
    await screen.findByText(/The music didn’t load/);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(sources).toHaveLength(5));
  });
});
