# Glide Keys

A browser chord looper: set up a loop one bar (or half bar) at a time on a chord wheel, and every voice glides into the next chord.

No build step, no dependencies. Plain HTML, CSS and JavaScript modules.

## Run it

JavaScript modules don't load from `file://`, so serve the folder:

```sh
npm start              # same as: python3 -m http.server 8000
```

Then open http://localhost:8000. Any static file server works (`npx serve`, nginx, Caddy, etc.).

## Test it

```sh
npm test               # node --test, needs Node 20+
```

The tests cover `src/chords.js`: chord naming, modifier rules, which tones the voices keep, and voice leading.

## Layout

```
index.html        page structure
styles.css        all styles (light/dark via light-dark())
src/chords.js     chord model, naming, voicing, voice leading: pure functions, no DOM or audio
src/app.js        Web Audio engine, loop scheduler, chord wheel, screen drawing, controls
test/             node:test tests for chords.js
```

## How it works

**Chords** are `{root, rootName, q, mods, oct, glide}`:
- `q` is a quality (`maj`, `m`, `7`, `maj7`, `m7`, `dim`, `sus2`, `sus4`, `7sus4`).
- `mods` are stackable modifiers (`6 9 11 13 ♭5 ♯5 ♭9 ♯9 ♯11`).
- `glide` is a per-chord glide time in ms; `null` means use the main glide time.
- `disabled()` and `EXCL` in `chords.js` define which modifiers apply to which qualities and which ones conflict.

**Voicing.** `targetPCs()` picks the pitch classes for the upper voices, keeping the 3rd, 7th and chosen modifiers ahead of the root and plain fifth. `lead()` tries every assignment of tones to voices (at most 720 for 6 voices). It keeps the assignment with the least total movement, plus small penalties for unisons and crossed voices.

**Loop plan.** `getPlan()` in `app.js` voice-leads the whole loop twice and keeps the second pass, so the loop is in its steady state. The screen draws exactly what plays.

**Audio.** Each voice is two detuned oscillators that run continuously. Glides are `linearRampToValueAtTime` on `detune` (cents), which is linear in semitones.
- The engine keeps its own record of each ramp (`curPitch`) rather than reading `AudioParam.value`, which is unreliable mid-ramp.
- Future glides are scheduled with `cancelAndHoldAtTime`, about 120 ms ahead of the audio clock.
- Firefox lacks `cancelAndHoldAtTime`. There the scheduler polls every 8 ms and starts each glide immediately, which adds a few milliseconds of jitter.

**Storage.** Settings and the loop are saved in `localStorage` (`glidekeys`, `glidekeys-bars`).

**Sharing.** Share puts the loop in the URL hash as chord symbols, e.g. `#Cmaj7_Am7_Dm7(9)_G7sus4+G7(b9)~92`: bars joined by `_`, split-bar halves by `+`, `s`/`b` for sharp/flat, `'`/`,` for a chord's octave, `@ms` for its glide. After `~` come the tempo and any non-default `g` (glide), `v` (voices), `o` (loop octave), `b` (bass), `l` (glide lands on the chord). Sound settings aren't shared. Opening a link replaces the loop (Undo brings yours back) and clears the hash. The format is `formatLoop`/`parseLoop` in `src/chords.js`.

## Deploy to the Pi

The site runs in Docker as one small nginx container (static files only, no data volume). `npm run deploy` builds an arm64 image on the Mac, sends it to the Pi over SSH (`docker save | docker load`, no registry), copies `docker-compose.yml` to `~/docker/glide-keys`, and restarts with `docker compose up -d --wait`.

One-time setup on the Pi: Docker with the Compose plugin, SSH key login as a user in the `docker` group, and the host reachable as `pi5` (Tailscale MagicDNS). Optionally create `~/docker/glide-keys/.env`, which the deploy never touches:

```sh
GLIDEKEYS_BIND=100.x.y.z   # Tailscale or LAN IP to reach it from other devices (default 127.0.0.1)
GLIDEKEYS_PORT=8000
COMPOSE_PROFILES=tunnel    # optional public hostname through Cloudflare Tunnel;
TUNNEL_TOKEN=...           #   point the tunnel at http://app:8080
```

| Task | Command |
| --- | --- |
| Deploy | `npm run deploy` (or `npm run deploy -- otherhost`) |
| Run the container locally | `docker compose up --build`, then http://localhost:8000 |
| Logs | `ssh pi5 'cd docker/glide-keys && docker compose logs -f app'` |
| Status | `ssh pi5 'cd docker/glide-keys && docker compose ps'` |
