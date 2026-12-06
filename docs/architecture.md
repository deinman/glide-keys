# Architecture

Glide Keys is a static site: `index.html`, `styles.css` and two ES modules. There is no build step and no runtime dependency. The rules for changing it (invariants, commit style) are in [AGENTS.md](../AGENTS.md). This page explains how the pieces fit and why.

## The two modules

| File | Role |
|---|---|
| `src/chords.js` | Harmony: chord model, naming, voicing, voice leading, saved-data cleaning, share-link text. **Pure functions.** No DOM, no Web Audio, no globals; settings come in as arguments. This is what `npm test` covers. |
| `src/app.js` | Everything with side effects: state, audio, scheduling, the wheel, the canvas, controls. |

The split is deliberate: all the music theory can be tested in Node without a browser. If new logic can be written as a pure function, it belongs in `chords.js`.

## Data flow

```
wheel / slot taps ──▶ edit() ──▶ bars ──▶ getPlan() ──▶ scheduler (tick) ──▶ Web Audio
                                  │            │
                                  ▼            └────────▶ canvas (drawLoop)
                              localStorage
```

- **State** is a settings object `S` and a list of `bars`. Each bar is `{split, a, b}`: one chord, or two chords if split into halves. A slot may be empty, and an empty slot holds the chord before it.
- **`edit()`** is the single path for changing a chord. It snapshots for undo, applies the change, then calls `changed()`, which saves, clears the plan, and re-renders.
- **`getPlan()`** runs voice leading over the whole loop once and caches the result. The screen and the audio scheduler both read it, so what is drawn is what is played. Anything that changes the result must set `plan = null`. See [voice-leading.md](voice-leading.md) for how each chord is voiced.
- **Live mode** skips the loop and plan: each tap voice-leads from wherever the voices currently are and sounds the chord immediately.

## Audio

One `AudioContext`, created on first use because browsers require a user gesture. Signal path: each voice is a pair of detuned oscillators into a gain; voices go through a low-pass filter into a gate, then to master, with a convolution reverb on the side. There are `MAXV` upper voices plus one bass voice, and only the first `S.voices` are active.

A glide is a linear ramp on the oscillators' `detune` from the voice's current pitch to its target. Two details matter:

- **Pitch tracking.** `AudioParam.value` is unreliable mid-ramp, so each voice keeps its own ramp record (`from`, `to`, `t0`, `t1`). `curPitch(v, t)` computes the pitch from that record. The live canvas and `glideTo` both use it.
- **Scheduling ahead.** Playback glides are scheduled slightly in the future on the audio clock, using `cancelAndHoldAtTime` to cut any earlier ramp cleanly. Firefox lacks it, so `glideTo` falls back to starting immediately (`HOLD` flag).

## The loop scheduler

`tick()` runs from `setInterval` every 8 ms and looks ahead a small window (`LA()`) on the audio clock. For each upcoming slot it reads the plan and calls `soundNotes()` with the glide start time and length. `setInterval` only has to wake up regularly; the audio clock does the timing, so a late timer doesn't make the music late.

`glideBeats()` decides how long a glide is. It starts from the chord's own glide time (or the global one) and caps it at the gap to the neighbouring chord so a glide never runs into the next one. The "Land" setting chooses whether a glide ends on the chord's beat or starts on it. The canvas calls the same function, which keeps drawing and playback in agreement.

## The screen (canvas)

`frame()` runs every animation frame and draws one of two views:

- **Loop view** (`drawLoop`): a pitch grid, one line per voice from the plan, the bass line in a different colour, and a playhead with note-name tags while playing. It scrolls sideways once the loop is wider than the screen. Note positions come from the plan and `glideBeats`, not from the audio nodes.
- **Live view** (`drawLive`): a scrolling history of the real voice pitches, read with `curPitch`.

## The wheel

Three concentric rings are generated as SVG at startup (roots on the circle of fifths, qualities, then modifiers with `/` for slash bass), plus a centre button for "next slot". One set of pointer handlers covers both gestures: a tap on a wedge, or a drag from a root onto a quality (or from `/` onto a root). Both end up in `edit()`. Keyboard chord entry was removed on purpose; Space (play/stop) is the only key.

## Saved data and sharing

- **localStorage:** `glidekeys` holds settings and `glidekeys-bars` holds the loop. Everything read back goes through `loadSettings` / `loadBars` / `clean()`, which check field by field so a bad value falls back to a default instead of breaking the app. If the saved shape changes, extend `migrate()`.
- **Share links:** the loop and a few settings are encoded as text in the URL hash (`formatLoop` / `parseLoop` in `chords.js`). On load the app parses the hash, swaps the shared loop in (your own goes on the undo stack) and clears the hash so a reload doesn't reload the link. The grammar for writing these is in [agent-loop-urls.md](agent-loop-urls.md).

## Serving and deploying

`npm start` serves the folder with `python3 -m http.server`; modules don't load from `file://`. `npm run deploy` builds an arm64 Docker image and ships it to a Raspberry Pi. New served files must be added to the `Dockerfile` COPY lines and the `.dockerignore` allow-list, or they won't be in the image.
