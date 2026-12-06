# AGENTS.md

Glide Keys: a browser chord looper. Chords are entered on a wheel, and every voice glides into the next chord.

## Commands
- `npm start`: serve at http://localhost:8000 (python3 http.server). Modules don't load from file://.
- `npm test`: `node --test` (Node 20+). Run it after any change to `src/chords.js`.
- `npm run deploy [-- host]`: build an arm64 image and ship it to the Pi (`pi5`) over SSH. New served files must be added to the `Dockerfile` COPY lines and the `.dockerignore` allow-list.

## Layout
- `src/chords.js`: chord model, naming, voicing, voice leading. **Pure functions only**: no DOM, no Web Audio, no globals. Pass settings in as arguments (e.g. `lead(c, prev, {voices, bass})`).
- `src/app.js`: everything else: audio engine, loop scheduler, wheel, canvas, controls.
- `index.html` / `styles.css`: markup and styles. Colours come from the CSS variables in `:root`.

## Ground rules
- No build step and no runtime dependencies. Ask before adding either.
- Input is the chord wheel plus the Space key (play/stop). Keyboard chord entry was removed on purpose; don't add it back.
- Any new harmony logic goes in `chords.js` with a test in `test/chords.test.js`.
- Docs live in `docs/`. If you change `targetPCs`/`lead()` behaviour, update `docs/voice-leading.md`; if you change the data flow, the module split, or how audio or scheduling works, update `docs/architecture.md`.

## Invariants (easy to break)
- **Pitch tracking:** never read `AudioParam.value` for a voice's current pitch. Use `curPitch(v, t)`, which is computed from the ramp record that `glideTo` keeps.
- **One plan:** the screen and playback both read from `getPlan()`, the steady-state voice-leading pass over the whole loop. Set `plan = null` whenever chords, voice count, bass or loop octave change.
- **Scheduling:** glides are scheduled ahead on the audio clock with `cancelAndHoldAtTime`. Keep the immediate-start fallback for browsers without it (Firefox).
- **Glide length:** `glideBeats()` caps a glide so it never runs into the neighbouring chord. The drawing and the playback must agree on this.
- **Saved data:** localStorage keys are `glidekeys` (settings) and `glidekeys-bars` (loop). If you change the saved shape, extend `migrate()` rather than breaking old loops.

## Checking UI changes
- Test at 390px wide as well as desktop.
- Wheel wedges must stay usable as touch targets.
- Test the drag gesture (root → quality) as well as taps.

## Commits
- Use Conventional Commits: `type(scope): summary`, imperative, lowercase, no trailing period.
- Types: feat, fix, refactor, perf, test, docs, style, chore.
- Scopes: `chords` (src/chords.js), `audio`, `loop`, `wheel`, `screen`, `ui`, `storage`.
- Breaking changes to saved-loop data: add `!` and a `BREAKING CHANGE:` footer. Prefer extending `migrate()` so nothing breaks.
- One logical change per commit; run `npm test` before committing changes to chords.js.