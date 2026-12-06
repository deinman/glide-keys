import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chord, chordName, toggleMod, disabled, prune, targetPCs, lead, bassFor, nearest, migrate, clean, FIFTHS, QORD, MODS, MAX_BARS, formatChord, parseChord, formatLoop, parseLoop} from '../src/chords.js';

const named = (r, q, mods) => chordName(chord(r[0], r[1], q, mods));

test('chord names', () => {
  assert.equal(named(['C',0],'maj7'), 'Cmaj7');
  assert.equal(named(['D',2],'m7',['9']), 'Dm9');
  assert.equal(named(['B♭',10],'m7',['♭5']), 'B♭m7♭5');
  assert.equal(named(['C',0],'maj',['6','9']), 'C6/9');
  assert.equal(named(['G',7],'maj',['♯5']), 'Gaug');
  assert.equal(named(['A',9],'7',['♭9','♯9']), 'A7♭9♯9');
  assert.equal(named(['E',4],'dim',['6']), 'Edim7');
  assert.equal(named(['G',7],'7sus4',['9']), 'G9sus4');
  assert.equal(named(['F',5],'maj',['9']), 'Fadd9');
});

test('modifier rules', () => {
  assert.ok(disabled('m','♯9'));
  assert.ok(disabled('7','6'));
  const c = chord('C',0,'7',['♭5']);
  toggleMod(c,'♯5');
  assert.deepEqual(c.mods, ['♯5'], '♯5 replaces ♭5');
});

test('upper voices keep the defining tones', () => {
  // G7 with a bass voice, 4 upper voices: B, F must be there; root and fifth are the expendable ones
  const pcs = targetPCs(4, chord('G',7,'7'), true);
  assert.ok(pcs.includes(11) && pcs.includes(5));
  // Dm11 in 4 voices with bass: F, C, E, G (third, seventh, ninth, eleventh), no root, no fifth
  assert.deepEqual(new Set(targetPCs(4, chord('D',2,'m7',['9','11']), true)), new Set([5,0,4,7]));
});

test('voice leading moves little', () => {
  const opts = {voices:4, bass:true};
  const a = lead(chord('C',0,'maj7'), null, opts);
  const b = lead(chord('A',9,'m7'), a, opts);
  const moved = a.reduce((s, m, i) => s + Math.abs(m - b[i]), 0);
  assert.ok(moved <= 4, `Cmaj7 to Am7 should move at most 4 semitones in total, moved ${moved}`);
});

test('nearest and bass range', () => {
  assert.equal(nearest(0, 62, 50, 80), 60);
  const bn = bassFor(chord('G',7,'7'), null);
  assert.equal(bn % 12, 7);
});

test('corrupt saved chords are cleaned', () => {
  for(const bad of [null, 42, 'x', []]) assert.equal(clean(bad), null);
  assert.equal(clean({}).q, 'maj');
  const c = clean({root:99, rootName:'<img src=x onerror=alert(1)>', q:'bogus', mods:'9', oct:'<b>', glide:'<script>'});
  assert.deepEqual(c, {root:11, rootName:'B', q:'maj', mods:[], over:null, oct:0, glide:null});
  assert.deepEqual(clean({root:7, rootName:'G', q:'7', mods:['6','♭9','nope','♭9'], oct:9, glide:3000}),
    {root:7, rootName:'G', q:'7', mods:['♭9'], over:null, oct:3, glide:2000});
  // a cleaned chord never crashes the voicing code
  assert.equal(lead(clean({q:'bogus'}), null, {voices:4}).length, 4);
});

test('slash chords: data', () => {
  assert.equal(clean({root:0, q:'maj'}).over, null, 'chords saved before slash chords have no slash bass');
  assert.equal(clean({root:0, q:'maj', over:4}).over, 4);
  assert.equal(clean({root:0, q:'maj', over:0}).over, null, 'a slash bass on the root is dropped');
  assert.equal(clean({root:0, q:'maj', over:'<b>'}).over, null);
  assert.equal(clean({root:0, q:'maj', over:40}).over, 11);
  const c = chord('C',0,'maj',[],4); c.root = 4; c.rootName = 'E';
  assert.equal(prune(c).over, null, 'moving the root onto the slash bass drops it');
});

test('slash chords: names', () => {
  assert.equal(chordName(chord('C',0,'maj',[],4)), 'C/E');
  assert.equal(chordName(chord('D',2,'m7',['9'],0)), 'Dm9/C');
  assert.equal(chordName(chord('D',2,'maj',[],6)), 'D/F♯');
  assert.equal(chordName(chord('A♭',8,'maj7',[],10)), 'A♭maj7/B♭');
});

test('slash chords: voicing', () => {
  // C/E with a bass voice: E is in the bass, so the upper voices keep C and G and don't double E unless they must
  assert.equal(bassFor(chord('C',0,'maj',[],4), null) % 12, 4);
  const pcs = targetPCs(3, chord('C',0,'maj7',[],4), true);
  assert.deepEqual(new Set(pcs), new Set([0,7,11]), 'Cmaj7/E in 3 voices: root, fifth, seventh');
  // a bass note outside the chord changes nothing above
  assert.deepEqual(targetPCs(4, chord('C',0,'maj',[],2), true).sort(), targetPCs(4, {...chord('C',0,'maj'), root:0}, false).sort());
  // no bass voice: the slash note is the lowest upper voice
  for(const prev of [null, [55,60,64,67], [64,67,72,76]]){
    const notes = lead(chord('C',0,'maj',[],4), prev, {voices:4, bass:false});
    assert.equal(Math.min(...notes) % 12, 4, 'from ' + prev);
  }
});

test('old saved chords migrate', () => {
  assert.equal(chordName(migrate({root:2, rootName:'D', type:19, oct:0, glide:null})), 'Dm11');
});

const DFLT = {bpm:92, glide:350, voices:4, loopOct:0, bass:true, land:1, repeat:true};

test('share: chord text', () => {
  assert.equal(formatChord(chord('C',0,'maj7')), 'Cmaj7');
  assert.equal(formatChord(chord('C',0,'maj',['6','9'])), 'C(6,9)');
  assert.equal(formatChord(chord('F♯',6,'m7',['♭5'])), 'Fsm7(b5)');
  assert.equal(formatChord({...chord('B♭',10,'7'), oct:1, glide:200}), "Bb7'@200");
  assert.equal(formatChord({...chord('E',4,'m'), oct:-2}), 'Em,,');
  assert.equal(parseChord('Csus2').q, 'sus2', 'C + sus2, not C♯ + us2');
  assert.equal(parseChord('Cssus4').root, 1);
  assert.equal(parseChord('Cb').root, 11);
  assert.equal(parseChord('Dmaj').q, 'maj');
});

test('share: every chord survives a round trip', () => {
  for(const [name, root] of FIFTHS) for(const q of QORD) for(const m of [null, ...MODS]){
    const c = clean({...chord(name, root, q, m ? [m] : []), oct: (root%7)-3, glide: root%3 ? null : root*100});
    assert.deepEqual(parseChord(formatChord(c)), c, formatChord(c));
  }
});

test('share: slash chords', () => {
  assert.equal(formatChord(chord('C',0,'maj7',[],4)), 'Cmaj7/E');
  assert.equal(formatChord({...chord('D',2,'m7',['9'],1), oct:1, glide:200}), "Dm7(9)/Db'@200");
  assert.equal(parseChord('D/Fs').over, 6);
  assert.equal(parseChord('Cm7(b5)/Bb,,@90').over, 10);
  assert.equal(parseChord('C/C').over, null);
  for(const [name, root] of FIFTHS) for(const [, over] of FIFTHS){
    const c = clean({...chord(name, root, 'm7', ['9'], over), oct:-1});
    assert.deepEqual(parseChord(formatChord(c)), c, formatChord(c));
  }
});

test('share: loop round trip', () => {
  const bars = [
    {split:false, a:chord('C',0,'maj7'), b:null},
    {split:false, a:null, b:null},
    {split:true, a:chord('G',7,'7sus4'), b:null},
    {split:true, a:null, b:chord('G',7,'7',['♭9'])},
  ];
  const text = formatLoop(bars, DFLT, DFLT);
  assert.equal(text, 'Cmaj7__G7sus4+_+G7(b9)~92');
  assert.deepEqual(parseLoop(text, DFLT), {bars, settings: DFLT});
  const set = {...DFLT, bpm:120, voices:6, loopOct:-1, bass:false, land:0, glide:80, repeat:false};
  const t2 = formatLoop(bars, set, DFLT);
  assert.equal(t2, 'Cmaj7__G7sus4+_+G7(b9)~120~g80~v6~o-1~b0~l0~r0');
  assert.deepEqual(parseLoop(t2, DFLT).settings, set);
});

test('share: repeat', () => {
  assert.equal(parseLoop('C~92~r0', DFLT).settings.repeat, false, 'once through');
  assert.equal(parseLoop('C~92~r1', DFLT).settings.repeat, true);
  assert.equal(parseLoop('C~92~b0', DFLT).settings.repeat, true, 'links from before repeat existed still loop');
});

test('share: lenient where it is safe', () => {
  assert.equal(parseLoop('F♯m7_B♭', DFLT).bars[0].a.root, 6);
  assert.equal(parseLoop('F#m7', DFLT).bars[0].a.root, 6);
  assert.deepEqual(parseLoop('C', DFLT).settings, DFLT, 'missing settings come from the defaults');
  assert.equal(parseLoop('C~100~z5~v5', DFLT).settings.voices, 5, 'unknown keys are skipped');
});

test('share: any length from 1 to MAX_BARS', () => {
  assert.equal(MAX_BARS, 16);
  for(const n of [1, 3, 5, 12, MAX_BARS]){
    const bars = Array.from({length:n}, (_, i) => ({split:i%3===2, a:chord('F',5,'m7'), b:i%3===2 ? chord('B♭',10,'7') : null}));
    assert.deepEqual(parseLoop(formatLoop(bars, DFLT, DFLT), DFLT).bars, bars, n + ' bars');
  }
});

test('share: rejects bad links', () => {
  for(const s of ['', '~92', '___', 'H7', 'Cm7(add9)', 'C(9', 'C+D+E', 'c', 'C@x', "C',", 'C/', 'C/H', 'C/E(9)', 'C/Em', "C'/E", Array(MAX_BARS+1).fill('C').join('_'), 'C'.repeat(2001), null])
    assert.equal(parseLoop(s, DFLT), null, String(s).slice(0, 30));
});
