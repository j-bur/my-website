import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Analysis } from './Analysis';
import { ScoreView } from './ScoreView';
import { loadSong, playSong, resetLoopRegion, toggleLoop, toggleSong, useSongStore } from './player';
import { cleanScore, loadRawScore, type Score } from './score';
import { Switch } from './Switch';
import { barToSeconds } from './timeline';
import './song.css';

const TITLE = 'The Not-Hotrods Song';

export function SongPage() {
  const status = useSongStore((s) => s.status);
  const playing = useSongStore((s) => s.playing);
  const loop = useSongStore((s) => s.loop);
  const region = useSongStore((s) => s.region);
  const [rawScore, setRawScore] = useState<Score | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  // Fetch the audio early so Play answers at once. A failure shows next to the button.
  useEffect(() => {
    loadSong().catch(() => undefined);
  }, []);

  useEffect(() => {
    const previous = document.title;
    document.title = TITLE;
    return () => { document.title = previous; };
  }, []);

  // Space plays and pauses, unless a button or link already has the keyboard.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.code !== 'Space' || e.repeat || target.closest('button, a')) return;
      e.preventDefault();
      toggleSong();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const playFromBar = useCallback((bar: number, beat = 1) => {
    void playSong(barToSeconds(bar, beat));
  }, []);

  const toggleRaw = () => {
    setShowRaw(!showRaw);
    if (!rawScore) loadRawScore().then(setRawScore, () => setShowRaw(false));
  };

  const waiting = playing && status === 'loading';

  return (
    <div className="song-page">
      <header className="song-header">
        <Link to="/" className="song-back" data-playing={playing}>
          <span aria-hidden="true">←</span> Back
        </Link>
        <h1>{TITLE}</h1>
        <p className="song-subtitle">Teaser</p>
      </header>

      <div className="song-controls">
        <button type="button" className="song-play" onClick={toggleSong}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4v16l13-8z" />}
          </svg>
          {waiting ? 'Loading' : playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="song-loop" aria-pressed={loop} onClick={toggleLoop}>
          Loop
        </button>
        {region && (
          <button type="button" className="song-reset" onClick={resetLoopRegion}>Reset</button>
        )}
        <Switch on={showRaw} onToggle={toggleRaw} className="song-raw">
          <span>Raw <span className="song-wide-only">score</span></span>
        </Switch>
        <p className="song-error" role="status">
          {status === 'error' && 'The music didn’t load. Check your connection, then press Play again.'}
        </p>
      </div>

      <ScoreView score={showRaw && rawScore ? rawScore : cleanScore} />
      <Analysis seek={playFromBar} />
    </div>
  );
}
