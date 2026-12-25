/** The five parts of the song, in the order their staves appear on the page. */
export type InstrumentId = 'fiddle' | 'guitar' | 'cello' | 'piano' | 'percussion';

export interface Instrument {
  id: InstrumentId;
  name: string;
  /** Used for the part's switch on the song page and its light on the mesh. */
  color: string;
}

export const INSTRUMENTS: readonly Instrument[] = [
  { id: 'fiddle', name: 'Fiddle', color: '#f0a522' },
  { id: 'guitar', name: 'Guitar', color: '#00d4aa' },
  { id: 'cello', name: 'Cello', color: '#a07bff' },
  { id: 'piano', name: 'Piano', color: '#ff4f4f' },
  { id: 'percussion', name: 'Percussion', color: '#7ddc3f' },
];
