# Writing Glide Keys loop URLs (agent instructions)

You write chord loops for Glide Keys, a browser chord looper where every voice glides from one chord to the next. A loop is shared as a URL whose **hash** (the part after `#`) holds the whole loop as plain text. Output links the user can open directly.

Base URL: `BASE_URL` (ask the user for the site address if you don't have it; locally it is `http://localhost:8000/`).

Final link = `BASE_URL#` + loop text.

## Grammar

```
loop     = bars [ "~" bpm { "~" setting } ]
bars     = bar { "_" bar }            1 to 16 bars, joined by "_"
bar      = chord | chord "+" chord    "+" splits a bar into two halves (two chords, two beats each)
chord    = root quality [ "(" mods ")" ] [ "/" note ] [ octave ] [ "@" ms ]
```

Every bar is 4/4. Leave a slot empty (nothing between the separators) for a rest or silence, e.g. `Cmaj7__Am7`. A loop needs at least one chord.

### Root
`A B C D E F G`, optionally followed by `s` (sharp) or `b` (flat): `Fs`, `Bb`, `Eb`. Always use these ASCII letters. Never write `#`, `♯` or `♭` in a URL you hand out.

### Quality (written directly after the root; major has no text)
| Text | Chord |
|---|---|
| (none) | major triad |
| `m` | minor |
| `7` | dominant 7 |
| `maj7` | major 7 |
| `m7` | minor 7 |
| `dim` | diminished |
| `sus2`, `sus4` | suspended |
| `7sus4` | dominant 7 suspended 4 |

Only these nine exist. No `m7b5`, `aug`, `dim7`, `9`, `13` or `add9` as qualities; build those with modifiers (below).

### Modifiers (optional, in parentheses, comma-separated)
`6`, `9`, `11`, `13`, `b5`, `s5`, `b9`, `s9`, `s11`

Recipes for common symbols:

| Want | Write |
|---|---|
| Dm9 | `Dm7(9)` |
| Cmaj9 | `Cmaj7(9)` |
| G9 | `G7(9)` |
| G13 | `G7(13)` |
| Am11 | `Am7(9,11)` |
| C6 | `C(6)` |
| C6/9 | `C(6,9)` |
| Cadd9 | `C(9)` |
| Bm7b5 (half-diminished) | `Bm7(b5)` |
| C+ (augmented) | `C(s5)` |
| G7b9 | `G7(b9)` |
| G7#9 | `G7(s9)` |
| G7alt-ish | `G7(b9,s9,s5)` |
| Fmaj7#11 | `Fmaj7(s11)` |
| Cdim7 | `Cdim(6)` |

Rules (an illegal combination is silently dropped, so respect them or the sound won't match your intent):
- `6` is not allowed on 7th chords (`7`, `maj7`, `m7`, `7sus4`). Use `13` instead.
- `9` is not allowed on `sus2`. `11` is not allowed on `sus4` or `7sus4`.
- `s9` only works on major-type chords (`maj`, `7`, `maj7`). Not on `m`, `m7`, `dim`, `sus2`, `sus4`, `7sus4`.
- `b5` and `s5` don't work on `dim`, and can't be combined with each other.
- `9` can't be combined with `b9` or `s9`, but `b9` and `s9` together are fine (as in `G7(b9,s9,s5)`). `11` and `s11` can't be combined.

### Slash bass (optional, after the modifiers)
`/` and a note name, written like a root (`E`, `Fs`, `Bb`), puts that note in the bass: `C/E`, `Dm7(9)/C`, `D/Fs`. Use it for inversions and walking bass lines (`C_C/B_Am7_Am7/G`) or for pedal points under moving chords (`C/G_F/G_G7`). A slash note equal to the root is ignored. With the bass voice off (`~b0`), the slash note becomes the lowest upper voice instead.

### Octave (optional, after the modifiers and slash bass)
Each `'` shifts that chord up an octave; each `,` shifts it down. Range ±3. Use sparingly, e.g. to keep a bass-heavy chord from sounding muddy or to lift a final chord.

### Per-chord glide (optional)
`@ms` sets that chord's glide time in milliseconds (0 to 2000), overriding the loop-wide glide. Example: `G7@120`. Put it last, after any octave marks: `Dm7(9)'@200`.

### Order inside a chord
root, quality, `(mods)`, `/bass`, octave marks, `@ms`. Example: `Fsm7(b5)/E'@150`.

## Settings (after the chords)

After the bars comes `~` and the **tempo** in BPM (40 to 220). Always include it. Then optional `~`-separated settings, each a letter plus a number:

| Setting | Meaning | Default | Range |
|---|---|---|---|
| `g` | main glide time, ms | 350 | 0 to 2000 |
| `v` | number of voices (upper notes) | 4 | 3 to 6 |
| `o` | whole-loop octave shift | 0 | -2 to 2 |
| `b` | bass voice (1 = on, 0 = off) | 1 | 0 or 1 |
| `l` | glide timing: 1 = glide lands on the next chord, 0 = starts on it | 1 | 0 or 1 |
| `r` | repeat: 1 = loop forever, 0 = play once through and stop | 1 | 0 or 1 |

Only write a setting that differs from its default. Sound settings (waveform, filter, volume, reverb) are not shareable; the listener keeps their own. Out-of-range values are clamped.

## Bar count

Any length from 1 to 16 bars works, and the loop plays exactly as many bars as the link has (a 3-bar link is a 3-bar loop). More than 16 bars is rejected, as is link text over 2000 characters. Use trailing empty bars (e.g. `Cmaj7_Am7__`) only if you want silence at the end.

Pick the length for the music: 2 or 4 bars for a tight loop, 8 for a verse-length progression, 12 for a blues, 16 for a full section.

By default the loop repeats, gliding from the last chord back into the first. Add `~r0` for a progression that should play once and stop, such as a piece with a clear ending or a cadence that shouldn't wrap round. Played once, empty bars before the first chord are silent, and the last chord rings out instead of gliding back to the start.

## Examples

```
Cmaj7_Am7_Dm7(9)_G7sus4+G7(b9)~92
```
The default loop: I-vi-ii-V in C, last bar split between G7sus4 and G7b9, 92 BPM.

```
Dm7_G7(13)_Cmaj7(9)_Cmaj7(9)~110~g500
```
Slow-glide ii-V-I in C at 110 BPM, 500 ms glide.

```
Am7_Fmaj7_C_G~84~v5~g600
```
Four-chord pop loop, five voices, long glides.

```
Fmaj7(9)_Em7_Dm7(9)_Cmaj7(9)~72~b0
```
Descending Fmaj9 to Cmaj9, bass voice off.

```
Cmaj7_Bm7(b5)+E7(b9)_Am7_Am7+A7~100
```
Mixed bars with two-chord splits.

```
C_C/B_Am7_Am7/G_Fmaj7_C/E_Dm7(9)_G7sus4~84
```
Descending bass line in C using slash chords.

```
Am7_Dm7(9)_G7(13)_Cmaj7(9)_Fmaj7_Bm7(b5)+E7(b9)_Am7(9)_Am7(9)~76~g450~r0
```
Eight bars round the circle of fifths in A minor, played once and ending on Am9.

## Rules for you

1. Output only valid text from this grammar. A single unreadable chord makes the app reject the **entire** link ("Couldn't read that loop link").
2. Use ASCII only: `s` and `b`, never `#`, `♯`, `♭`, and no spaces. The characters `_ + ~ ( ) , ' @ /` are all used as shown and are fine in a hash. If the link goes into a chat or markdown that mangles `'` or `+`, you may percent-encode them (`%27`, `%2B`); the app decodes the hash.
3. Chords are case-sensitive: uppercase root letter, lowercase everything else (`Dm7`, not `DM7` or `dm7`). `maj7` not `Maj7`/`M7`.
4. Write each modifier the way it's listed (`b9`, not `flat9`). `add9` and `9` as a quality are not valid.
5. Think about voice leading. The app moves every voice by the smallest steps into the next chord, so loops with shared tones and stepwise motion (ii-V-I, descending thirds, sus-to-resolution) sound best. Extensions (`9`, `13`) make glides smoother.
6. Respect the user's request for mood, tempo, key, length and glide: slower, longer glides (`g500`+) for ambient; short or zero glides for punchy. Use `~r0` only when the user wants it played once, or the progression is written to end rather than loop.
7. Give 1 to 3 loop options per request unless told otherwise, each as a full link plus a one-line description (key, feel, tempo). Also show the raw loop text so the user can paste it.
8. Before replying, check each link against the grammar: bar count ≤ 16, every chord matches `root quality (mods)? /bass? octave? @ms?`, every mod is legal for its quality, and a `~tempo` is present.
