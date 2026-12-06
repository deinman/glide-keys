# Voice leading

How `lead()` in `src/chords.js` turns a chord into notes. The aim is that each voice moves as little as possible from one chord to the next, so the chords glide instead of jumping. The code is the source of truth for the exact numbers; this page explains the approach so the numbers make sense. Behaviour is pinned by tests in `test/chords.test.js`.

## Two stages

1. **Which notes?** `targetPCs(n, chord, bass)` picks the pitch classes for `n` upper voices.
2. **Which voice plays what, and where?** `lead(chord, prev, {voices, bass})` assigns those pitch classes to voices and picks each one's octave.

`lead()` takes the previous chord's pitches (`prev`, one MIDI note per voice) and returns the new pitches. The bass is handled separately by `bassFor()`.

## Stage 1: choosing the notes

There are usually more chord tones than voices, so each tone has a priority and the top `n` are kept. Ties are broken in the order the tones were added.

- **Defining tones come first:** the 3rd, the 7th and the chosen modifiers (9, ♭9, ♯11 and so on). These say what kind of chord it is.
- **Dropped first:** the plain perfect fifth, and the root when a bass voice already plays it. Dropping them loses the least.
- **Altered fifths** (♭5, ♯5) are defining, so they rank high.
- **A 9th sinks** when an 11th or 13th is also present, since the higher extension says more.
- **Slash chords** (C/E):
  - With a bass voice, the bass plays the slash note. The upper voices don't double it, and the root comes back into the upper voices.
  - Without a bass voice, the slash note is a required upper tone and `lead()` also forces it to be the lowest note.
- **Fewer tones than voices:** extra voices double tones, preferring the root, then the plain fifth.

For the priorities themselves, read `targetPCs`.

## Stage 2: assigning voices

The search is brute force. For 6 voices there are at most 720 ways to hand the chosen pitch classes to the voices, and the code tries all of them.

For each assignment, voice `i` plays the note with its assigned pitch class that is closest to where it was (`nearest()`), clamped to a range around the chord's octave. Each candidate gets a cost:

- **Movement:** the total semitones moved by all voices. This is the main term.
- **Unison penalty:** two voices landing on the same note.
- **Crossing penalty:** two voices that swap their order relative to the previous chord.

The cheapest candidate wins. The penalties are small next to the movement term, so they break near-ties instead of overriding the main goal.

If there is no previous chord (or the voice count changed), `lead()` starts from an evenly spread set of notes around middle C.

## Bass

`bassFor(chord, prevBass)` plays the root (or the slash note), choosing the octave nearest the previous bass note inside a fixed band about two octaves below the chord's middle.

## Where the loop wraps

The first chord of a loop is led from the last one, so a repeating loop would sound different on its first pass than on later passes if the loop were voiced in a single sweep. `getPlan()` in `app.js` runs two passes over the loop and keeps the second, so every pass of the repeat sounds the same. The screen draws from the same plan.

## Changing this

If you change the priorities, the cost terms or the range, update this page and the tests together. Useful tests to keep:

- G7 with a bass keeps the 3rd and 7th (the root is the expendable tone).
- C/E with a bass voice does not double E in the upper voices.
- A slash chord with no bass voice has its slash note as the lowest voice, whatever the previous chord was.
- Cmaj7 → Am7 moves very little in total.
