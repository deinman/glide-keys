import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chord, chordName, toggleMod, disabled, targetPCs, lead, bassFor, nearest, migrate, clean} from '../src/chords.js';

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
  assert.deepEqual(c, {root:11, rootName:'B', q:'maj', mods:[], oct:0, glide:null});
  assert.deepEqual(clean({root:7, rootName:'G', q:'7', mods:['6','♭9','nope','♭9'], oct:9, glide:3000}),
    {root:7, rootName:'G', q:'7', mods:['♭9'], oct:3, glide:2000});
  // a cleaned chord never crashes the voicing code
  assert.equal(lead(clean({q:'bogus'}), null, {voices:4}).length, 4);
});

test('old saved chords migrate', () => {
  assert.equal(chordName(migrate({root:2, rootName:'D', type:19, oct:0, glide:null})), 'Dm11');
});
