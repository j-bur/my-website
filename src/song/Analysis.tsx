type Seek = (bar: number, beat?: number) => void;

/** A bar number in the text that plays the song from that spot. */
function Bar({ seek, at, beat, children }: { seek: Seek; at: number; beat?: number; children?: string }) {
  return (
    <button type="button" className="bar-link" title={`Play from bar ${at}`} onClick={() => seek(at, beat)}>
      {children ?? `bar ${at}`}
    </button>
  );
}

/** Music theory notes shown under the player. Every bar reference is a play button. */
export function Analysis({ seek }: { seek: (bar: number, beat?: number) => void }) {
  return (
    <section className="analysis">
      <h2>About this song</h2>

      <p>
        This is a teaser for a larger song I&rsquo;m going to write for my wonderful family. It will represent our
        D&amp;D game that I&rsquo;ve been running for almost three years now. The finished song will be a longer
        piece that will follow the campaign&rsquo;s five chapters. Each instrument stands for one person in our
        group. I made the song in Dorico with Art Conductor, and the sounds come from virtual instruments offered
        by EastWest. The wooden knocks in the percussion are a twelve-foot redwood branch being hit with a stick.
        Claude Opus 5.6 built custom tools to assist in my ability to use EastWest&rsquo;s instruments in Dorico.
      </p>
      <p>The writing below is Claude Opus 5.6&rsquo;s analysis of this song.</p>

      <ul>
        <li>Three notes, D&ndash;E&ndash;F, start both the fiddle&rsquo;s tune and the bass line underneath it.</li>
        <li>The bass climbs one step at a time until it reaches the chord that most wants an answer.</li>
        <li>The answer is a surprise, and from there the music circles between two chords.</li>
        <li>It gets home, but it never quite shuts the door behind it.</li>
      </ul>

      <h3>Home</h3>
      <p>
        The piece is in <strong>D minor</strong>. D is the note that feels like home, and the F above it gives that
        home its darker, minor color. Each bar has four beats and lasts two seconds.
      </p>
      <p>
        The fiddle, cello and piano use only the seven notes of D minor, with one exception: C&#9839;, which
        appears in <Bar seek={seek} at={6} beat={3}>the second half of bar 6</Bar> and nowhere else. The guitar
        adds other colors. It strums full chords, so the E major at{' '}
        <Bar seek={seek} at={1} beat={4}>the end of bar 1</Bar> brings in a G&#9839;, and the E minor in{' '}
        <Bar seek={seek} at={2} /> a B&#9838;. Notes from outside the key are called <em>chromatic</em>. Together,
        G&#9839; and C&#9839; give the so-called Hungarian minor scale its flavor, and they suit this fiddle well.
      </p>

      <h3>Three notes that grow</h3>
      <p>
        The fiddle opens with a <strong>motive</strong>, a short idea that a piece keeps coming back to:
        D&ndash;E&ndash;F, quick, quick, long. It fills the first beat of <Bar seek={seek} at={1} />, returns on{' '}
        <Bar seek={seek} at={1} beat={4}>beat 4</Bar>, returns again halfway through{' '}
        <Bar seek={seek} at={2} beat={3}>bar 2</Bar>, and starts <Bar seek={seek} at={5} />.
      </p>
      <p>
        Underneath, the cello plays the same three notes: D for all of bar 1, E for bar 2, F for bar 3. Stretching
        an idea into longer notes is called <strong>augmentation</strong>. What the fiddle says in half a second
        takes the cello six, so the tune and the ground it stands on are one idea at two speeds.
      </p>
      <p>
        In <Bar seek={seek} at={8} /> and <Bar seek={seek} at={10} /> the same notes come back higher and
        reshuffled: D, then F&ndash;E&ndash;F. That F is the highest note the fiddle plays. In bar 10 the fiddle,
        piano and cello all play <Bar seek={seek} at={10} beat={2}>F&ndash;E&ndash;F&ndash;C</Bar> together, and
        for a moment three separate voices say the same thing.
      </p>

      <h3>The note that stays put</h3>
      <p>
        The fiddle often plays two strings at once, which is called a <strong>double stop</strong>. One of those
        strings is usually holding the same high A: it sounds in 63 of the fiddle&rsquo;s 98 strokes. A note that
        stays while everything moves around it is a <strong>drone</strong>, and because this one never changes, the
        bass keeps changing what it means. Over D it is the fifth note up, open and steady. Over E it hangs,
        unsettled. Over F it is warm. Over G it floats. Over A it is the root, the note the chord is named after.
        Over B&#9837; it is the major seventh, sweet with a slight ache. Two thirds of the double stops are fourths
        or fifths, the bare, open distances that give folk fiddling its ring.
      </p>

      <h3>Bar by bar</h3>
      <p>
        Roman numerals show which step of the key a chord is built on, so i is home and V is the fifth step.
        Capitals are major chords and small letters are minor.
      </p>
      <table className="chord-table">
        <thead>
          <tr>
            <th scope="col">Bar</th>
            <th scope="col">Chords</th>
            <th scope="col">What happens</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><Bar seek={seek} at={1}>1</Bar></td>
            <td>D minor (i), E major at the end</td>
            <td>The fiddle states the motive over a low D.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={2}>2</Bar></td>
            <td>E minor with a held A (ii)</td>
            <td>A passing chord. Its job is to carry the bass from D up to F.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={3}>3</Bar></td>
            <td>D minor over F (i)</td>
            <td>Home again, but with F at the bottom. The fiddle leans on E, which rubs against it.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={4}>4</Bar></td>
            <td>D minor 7 over F, turning toward G</td>
            <td>The fiddle takes a breath, with only four strokes. The cello starts to move.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={5}>5</Bar></td>
            <td>D minor over G (iv), then A minor, E major</td>
            <td>The opening tune returns over a new bass. The last chord points at A.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={6}>6</Bar></td>
            <td>D and A minor colors over A, then A major (V)</td>
            <td>The climb arrives, and C&#9839; appears.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={7}>7</Bar></td>
            <td>B&#9837; major 7 (&#9837;VI)</td>
            <td>The surprise landing.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={8}>8</Bar></td>
            <td>D minor (i), then A minor over C (v)</td>
            <td>Home for a moment. The cello sinks to its lowest string.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={9}>9</Bar></td>
            <td>B&#9837; major 7 (&#9837;VI)</td>
            <td>The surprise chord again.</td>
          </tr>
          <tr>
            <td><Bar seek={seek} at={10}>10</Bar></td>
            <td>D minor, A minor, D minor (i&ndash;v&ndash;i)</td>
            <td>Three instruments join on one line, then a last short hit.</td>
          </tr>
        </tbody>
      </table>

      <h3>The climb, and the lift at bar 6</h3>
      <p>
        Follow only the lowest line and you hear a staircase: D, E, F, then G late in{' '}
        <Bar seek={seek} at={4} beat={3}>bar 4</Bar>, then A in <Bar seek={seek} at={6} />. The tune, though,
        starts over at <Bar seek={seek} at={5} />, as if a new verse were beginning, but the bass is in the middle
        of its climb. D&ndash;E&ndash;F used to be the first three steps of home. Over G they are the fifth, sixth
        and seventh, so the return sounds familiar and unsettled at once.
      </p>
      <p>
        The chord at the top of the stairs is the <strong>dominant</strong>, built on the fifth note of the key. It
        pulls toward home harder than any other chord, and C&#9839; is the reason. It sits a half step below D, the
        smallest distance on a piano, and leans upward so strongly that it is called the{' '}
        <strong>leading tone</strong>.
      </p>
      <p>
        Bar 6 makes you wait for it. The bass reaches A at once, but for two beats the cello keeps a D above it,
        held over from the bar before. Only on <Bar seek={seek} at={6} beat={3}>beat 3</Bar> does that D sink to
        C&#9839;. A note that stays too long and then settles by step is a <strong>suspension</strong>, and it
        makes the chord feel earned.
      </p>
      <p>Everything else lifts at the same time:</p>
      <ul>
        <li>The fiddle springs from the lowest note in its part to a high E, an octave and a half above.</li>
        <li>The guitar turns from A minor to A major, brightening from C to C&#9839;.</li>
        <li>
          The cello breaks into sixteenth notes, four to a beat. It plays eleven strokes in the first five bars, and
          sixteen in <Bar seek={seek} at={7} /> alone.
        </li>
      </ul>

      <h3>The surprise</h3>
      <p>
        A dominant promises home. <Bar seek={seek} at={7}>Bar 7</Bar> gives you B&#9837; major instead, a{' '}
        <strong>deceptive resolution</strong>. It works because the two chords are close relatives: D minor is
        D&ndash;F&ndash;A, B&#9837; major is B&#9837;&ndash;D&ndash;F, and they share two notes out of three.
        Moving each part smoothly from chord to chord is called <strong>voice leading</strong>, and here the
        C&#9839;s in the fiddle, the cello and the piano&rsquo;s right hand all rise to D, just as promised. Only
        the floor has moved.
      </p>
      <p>
        The piano leaves an A ringing on top, and on <Bar seek={seek} at={7} beat={2}>beat 2</Bar> the fiddle
        touches a high E, the raised fourth above B&#9837;. That bright, floating color is called <em>Lydian</em>.
      </p>

      <h3>Rhythm and color</h3>
      <p>
        The percussion has three layers: wood, metal and small drums. The small drums open bars 1, 2 and 5 with
        sixteenths grouped 3 + 3 + 2, a pattern called the <strong>tresillo</strong> that always seems to tip
        forward. In <Bar seek={seek} at={4} beat={3}>the second half of bar 4</Bar> the cello joins in, along with
        knocks on the body of the guitar, a flamenco touch called <em>golpe</em>. From bar 6 on, the small drums
        switch to short, long, short. Accents that land between the beats like this are{' '}
        <strong>syncopation</strong>. A low metal clang arrives in <Bar seek={seek} at={5} /> and marks the first
        beat of every bar from there to the end.
      </p>
      <p>
        <strong>Orchestration</strong> is the choice of who plays what. The fiddle sings on top. The piano works at
        both ends, deepening the bass while its right hand adds a slower tune. The guitar fills the middle with
        strummed chords. The cello changes jobs: it begins as the floor and becomes the engine. In{' '}
        <Bar seek={seek} at={7} /> and <Bar seek={seek} at={9} /> the cello and fiddle dig into two strings twice,
        then lighten to one string twice, pulsing together like one large instrument.
      </p>

      <h3>An ending that leaves the door open</h3>
      <p>
        The <strong>form</strong>, or overall shape, is six bars of climbing and four of circling.{' '}
        <Bar seek={seek} at={7}>Bars 7&ndash;10</Bar> go from B&#9837; major to D minor, then do it again. The
        usual way to finish is a <strong>cadence</strong>, music&rsquo;s full stop, with the dominant falling home.
        Here, going from B&#9837; major to D minor changes only one note, as B&#9837; slips down to A, so each
        return feels less like arriving than like turning to face home. Where a strong A major might have been,
        bars 8 and 10 have A minor, its gentler cousin, with no leading tone to pull.
      </p>
      <p>
        The bass answers its own climb by coming back down: D and C in bar 8, B&#9837; in bar 9, and, after a touch
        of D, A in bar 10. Then <Bar seek={seek} at={10} beat={4}>the last beat</Bar> drops to the lowest D in the
        piece while the top line steps from C up to D. Rising home by that wider step is a <em>modal</em> ending,
        common in folk music.
      </p>
      <p>
        The final hit comes just after beat 4, in the gap before the next downbeat, and the fiddle plays it more
        softly than the strokes before. Your foot is ready for one more beat, and gets silence. The music has
        reached D minor, but it is still leaning forward, because there is more of the story to tell.
      </p>
    </section>
  );
}
