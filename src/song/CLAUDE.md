# Song Page — Feature Instructions

A page at `/#/song` that plays a short piece of music, shows its sheet music with a moving line, lets the visitor switch instruments off, and explains the music theory. Once played, the song keeps going on the landing mesh, where each instrument is a node (see `src/landing/CLAUDE.md`, "Music overlay").

## Files

```
src/song/
  SongPage.tsx       # Route component: header, play, loop, reset and raw-score controls, score, analysis
  ScoreView.tsx      # Staves, instrument switches, moving line; click to play from a spot, drag to scrub
  LoopRuler.tsx      # Bar numbers above the staves; drag to choose bars to loop
  Switch.tsx         # Sliding on/off switch
  Analysis.tsx       # Music theory text; bar numbers are play buttons
  player.ts          # Web Audio player + Zustand store, outside React so music survives navigation
  timeline.ts        # Pure time <-> score position helpers
  instruments.ts     # Names, order and colours of the five parts (shared with the mesh)
  notes.ts           # GENERATED: every note's start, pitch and length, for the mesh
  score.ts           # Types and loading for the two scores
  score.json         # GENERATED: clean engraving as SVG paths, plus beat -> x positions (the default)
  score-raw.json     # GENERATED: same format, close to the Dorico project; fetched only when switched on
public/song/*.mp3    # One recording per instrument; their sum is the mastered mix
```

## Rules

- The five recordings must stay the same length and start together. Muting only changes volume.
- Both scores and `notes.ts` come from the Dorico score and MIDI export. Don't edit them by hand; a new version of the song needs all of them and the audio regenerated together. The clean score is a separate engraving with the same notes and rhythms: chord symbols and slashes for the guitar, one dynamic per phrase. The guitar's strums are recordings behind single trigger notes, so `notes.ts` gives each strum the strings of that chord's ordinary shape.
- Looping works like an audio editor: a chosen region repeats once the music enters it, and music started after the region plays to the end. Changing the loop must not interrupt music that is already inside it.
- Visuals that react to notes must use `stretchesPlayed()` with `songLoop()`, which handles any loop, jumps and hidden tabs.
- On touch screens, dragging the staves scrolls. Loops are drawn on the ruler and scrubbing uses the knob under the line.
- The audio clock (`songPosition()`) is the only source of time. Don't run separate timers for visuals.
- The site is public: use instrument names, never the names of the people who play them.
- `SONG_SECONDS` is 22: ten bars plus one silent bar, so the loop stays in time.
