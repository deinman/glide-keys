// Chord model and voice leading. Pure functions, no DOM or audio, so they run in Node for tests.

/** Roots in circle-of-fifths order: [display name, pitch class]. */
export const FIFTHS = [['C',0],['G',7],['D',2],['A',9],['E',4],['B',11],['F♯',6],['D♭',1],['A♭',8],['E♭',3],['B♭',10],['F',5]];

/** Display name for each pitch class, spelled as on the root ring (F♯, B♭). */
export const ROOT_NAME = Object.fromEntries(FIFTHS.map(([name, pc]) => [pc, name]));

/** Chord qualities: semitone intervals above the root. */
export const QUAL = {maj:[0,4,7], m:[0,3,7], '7':[0,4,7,10], maj7:[0,4,7,11], m7:[0,3,7,10], dim:[0,3,6], sus2:[0,2,7], sus4:[0,5,7], '7sus4':[0,5,7,10]};
export const QORD = ['maj','m','7','maj7','m7','dim','sus2','sus4','7sus4'];

/** Stackable modifiers. ♭5/♯5 replace the fifth; the rest add a tone (interval in MIV). */
export const MODS = ['6','9','11','13','♭5','♯5','♭9','♯9','♯11'];
export const MIV = {'6':9,'9':14,'11':17,'13':21,'♭9':13,'♯9':15,'♯11':18};
/** Modifiers that cannot be on together; turning one on turns the others in its group off. */
export const EXCL = [['♭5','♯5'],['9','♭9'],['9','♯9'],['11','♯11']];

export const NAMES = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const noteName = m => NAMES[m%12] + (Math.floor(m/12)-1);

export const has7 = q => ['7','maj7','m7','7sus4'].includes(q);

/** Whether modifier m makes no sense on quality q. */
export function disabled(q, m){
  if(m==='6') return has7(q);
  if(m==='9') return q==='sus2';
  if(m==='♯9') return ['m','m7','dim','sus2','sus4','7sus4'].includes(q);
  if(m==='11') return q==='sus4'||q==='7sus4';
  if(m==='♭5'||m==='♯5') return q==='dim';
  return false;
}

/** Drop modifiers that no longer apply, put the rest in canonical order, and drop a slash bass equal to the root. Mutates c. */
export function prune(c){
  c.mods = MODS.filter(m => c.mods.includes(m) && !disabled(c.q, m));
  c.over = c.over==null || c.over===c.root ? null : c.over;
  return c;
}

/** Turn modifier m on or off on chord c, respecting EXCL. Mutates c. */
export function toggleMod(c, m){
  if(c.mods.includes(m)) c.mods = c.mods.filter(x => x!==m);
  else{ for(const g of EXCL) if(g.includes(m)) c.mods = c.mods.filter(x => !g.includes(x) || x===m); c.mods.push(m); }
  return prune(c);
}

/** A chord. `over` is the pitch class of a slash bass (C/E has over 4), or null for the root. */
export const chord = (rootName, root, q, mods=[], over=null) => ({root, rootName, q, mods, over, oct:0, glide:null});

/** Conventional chord symbol, e.g. Dm9, B♭m7♭5, C6/9, Gaug, A7♭9♯9, Cmaj7/E. */
export function chordName(c){
  const M = new Set(c.mods), q = c.q, ext = M.has('13')?'13':M.has('11')?'11':M.has('9')?'9':'';
  const alts = ['♭5','♯5','♭9','♯9','♯11'].filter(x => M.has(x)); let s;
  if(has7(q)) s = {'7':'','maj7':'maj','m7':'m','7sus4':''}[q] + (ext||'7') + (q==='7sus4'?'sus4':'');
  else if(q==='dim' && M.has('6')) s = 'dim7' + (ext?'add'+ext:'');
  else{
    let pre = {maj:'',m:'m',dim:'dim',sus2:'',sus4:''}[q];
    if(q==='maj' && M.has('♯5')){ pre='aug'; alts.splice(alts.indexOf('♯5'),1); }
    const num = M.has('6') ? (ext==='9'?'6/9':'6') : '';
    s = pre + num + (q==='sus2'||q==='sus4'?q:'') + (ext && num!=='6/9' ? 'add'+ext : '');
  }
  return c.rootName + s + alts.join('') + (c.over!=null ? '/' + ROOT_NAME[c.over] : '');
}

/**
 * Pitch classes for n upper voices. Defining tones (3rd, 7th, chosen modifiers) come first;
 * the plain fifth and (when a bass voice covers it) the root are dropped first.
 * Slash chords: a bass voice playing the slash note keeps it out of the upper voices (no doubled third
 * in C/E) and brings the root back up; with no bass voice the slash note is a required upper tone.
 */
export function targetPCs(n, c, bass){
  const M = new Set(c.mods), t = [], over = c.over ?? null;
  const add = (iv, pri) => { const pc=(c.root+iv)%12, e=t.find(x=>x.pc===pc); if(e) e.pri=Math.max(e.pri,pri); else t.push({pc,pri}); };
  for(const iv of QUAL[c.q]){
    if(iv===0) add(0, bass && over==null ? 0 : 2);
    else if(iv===7) M.has('♭5') ? add(6,3) : M.has('♯5') ? add(8,3) : add(7,0.5);
    else add(iv, 4);
  }
  for(const m of c.mods) if(MIV[m]!=null) add(MIV[m], m==='9'&&(M.has('11')||M.has('13'))?1:3);
  if(over!=null){
    if(!bass) add(over - c.root + 12, 5);
    else{ const e = t.find(x => x.pc===over); if(e) e.pri = 0; }
  }
  t.sort((a,b) => b.pri-a.pri);
  const out = t.slice(0,n).map(x => x.pc);
  const dbl = [c.root%12, ...t.filter(x=>x.pri===0.5).map(x=>x.pc), ...t.map(x=>x.pc)]; let k=0;
  while(out.length<n) out.push(dbl[k++ % dbl.length]);
  return out;
}

/** The MIDI note with pitch class pc nearest to `from`, kept inside [lo, hi]. */
export function nearest(pc, from, lo, hi){
  let n = from + (((pc-from)%12+18)%12-6);
  while(n<lo) n+=12; while(n>hi) n-=12;
  return n;
}

function perms(a){ if(a.length<=1) return [a]; const r=[]; a.forEach((x,i)=>{ for(const p of perms(a.slice(0,i).concat(a.slice(i+1)))) r.push([x,...p]); }); return r; }
export const MAXV = 6;
const PERMS = {}; for(let n=1; n<=MAXV; n++) PERMS[n] = perms([...Array(n).keys()]);

/**
 * Voice-lead chord c from the previous upper-voice pitches `prev` (MIDI notes, one per voice).
 * Brute-forces every assignment of chord tones to voices (≤720 for 6 voices) and keeps the one
 * with the least total movement, penalising unisons and crossed voices. With no bass voice, a slash
 * chord's slash note is also kept as the lowest upper voice.
 */
export function lead(c, prev, {voices=4, bass=true}={}){
  const n = voices, mid = 60+12*c.oct, lo = mid-5, hi = mid+14;
  if(!prev || prev.length!==n || prev.some(p=>p==null)) prev = Array.from({length:n}, (_,i) => mid-3+Math.round(i*14/Math.max(1,n-1)));
  const pcs = targetPCs(n, c, bass), low = !bass && c.over!=null ? c.over : null; let best=null, bc=1e9;
  for(const p of PERMS[n]){
    let cost = 0; const notes = p.map((j,i) => nearest(pcs[j], prev[i], lo, hi));
    if(low!=null && Math.min(...notes)%12!==low){
      const k = notes.findIndex(m => m%12===low), under = Math.min(...notes.filter((_,i) => i!==k));
      notes[k] = under - (((under-low)%12+12)%12 || 12);
    }
    notes.forEach((m,i) => { cost += Math.abs(m-prev[i]); });
    for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){
      if(notes[i]===notes[j]) cost+=3;
      if(prev[i]!==prev[j] && Math.sign(notes[i]-notes[j])!==Math.sign(prev[i]-prev[j])) cost+=1;
    }
    if(cost<bc){ bc=cost; best=notes; }
  }
  return best;
}

/** Bass note: the root (or a slash chord's bass note), nearest to the previous bass note, two octaves under the chord's middle. */
export const bassFor = (c, prev) => { const m=60+12*c.oct; return nearest(c.over ?? c.root, prev ?? m-24, m-26, m-14); };

/** Saved loops from the first prototype used a flat list of chord types; map them to quality + modifiers. */
const OLD = [['maj'],['m'],['7'],['maj7'],['m7'],['sus2'],['sus4'],['dim'],['maj','♯5'],['maj','9'],['dim','6'],['m7','♭5'],['maj','6'],['m','6'],['7','9'],['maj7','9'],['m7','9'],['7sus4'],['m','9'],['m7','9','11'],['7','13'],['7','♭9'],['7','♯9'],['maj','6','9'],['maj7','♯11'],['m7'],['7','♯5'],['7','♭5'],['7sus4','9'],['maj7','13'],['7','11'],['maj'],['maj','11'],['m','6','9'],['7','9','♯11'],['7','♭9','♯9','♯5']];
export function migrate(c){
  if(!c) return null;
  if(c.q) return c;
  const o = OLD[c.type] || ['maj'];
  return prune({root:c.root, rootName:c.rootName, q:o[0], mods:o.slice(1), oct:c.oct||0, glide:c.glide??null});
}

const clampInt = (v, lo, hi, dflt) => typeof v==='number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : dflt;

/**
 * A saved chord (any format, possibly corrupt) as a well-formed chord, or null.
 * Every field is rebuilt from known values, so nothing from storage reaches the page or the voicing code unchecked.
 */
export function clean(c){
  if(!c || typeof c!=='object' || Array.isArray(c)) return null;
  c = migrate(c);
  const root = clampInt(c.root, 0, 11, 0);
  return prune({
    root, rootName: ROOT_NAME[root],
    q: Object.hasOwn(QUAL, c.q) ? c.q : 'maj',
    mods: Array.isArray(c.mods) ? c.mods.filter(m => MODS.includes(m)) : [],
    over: c.over==null ? null : clampInt(c.over, 0, 11, null),
    oct: clampInt(c.oct, -3, 3, 0),
    glide: c.glide==null ? null : clampInt(c.glide, 0, 2000, null),
  });
}

/* ---- share links ----
 * A loop as chord-symbol text for the URL hash, e.g. "Cmaj7_Am7_Dm7(9)_G7sus4+G7(b9)~92".
 * Bars are joined by _, the two halves of a split bar by +, and an empty slot is empty text.
 * ASCII and URL-safe: s is sharp and b is flat (♯, ♭ and # are accepted too). After a chord,
 * a slash and a note name sets a slash bass (C/E, Dm7(9)/G), each ' or , moves it an octave up or down and @ms sets its own glide. A major chord has no quality text.
 * Settings come after ~: the tempo first, then letter-keyed values, written only when they differ from the defaults.
 */
const ASCII = s => s.replace(/♯/g,'s').replace(/♭/g,'b');
const QTEXT = {maj:'', m:'m', '7':'7', maj7:'maj7', m7:'m7', dim:'dim', sus2:'sus2', sus4:'sus4', '7sus4':'7sus4'};
const LETTER_PC = {C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const CHORD_RE = /^([A-G])([sb]?)(maj7|maj|m7|m|7sus4|7|dim|sus2|sus4|)(?:\(([^()]*)\))?(?:\/([A-G])([sb]?))?('*|,*)(?:@(\d{1,4}))?$/;
/** Settings a link carries, with their letters. Sound (filter, release, volume, wave, reverb) stays with the listener. */
const SHARED = [['glide','g'],['voices','v'],['loopOct','o'],['bass','b'],['land','l'],['repeat','r']];
/** Longest loop, in bars. */
export const MAX_BARS = 16;

/** Chord c as link text, e.g. Dm7(9), Fsm7(b5)', Bb7@200, Cmaj7/E. */
export function formatChord(c){
  return ASCII(c.rootName) + QTEXT[c.q]
    + (c.mods.length ? '(' + c.mods.map(ASCII).join(',') + ')' : '')
    + (c.over!=null ? '/' + ASCII(ROOT_NAME[c.over]) : '')
    + (c.oct>0 ? "'".repeat(c.oct) : ','.repeat(-c.oct))
    + (c.glide!=null ? '@' + c.glide : '');
}

/** Link text as a cleaned chord, or null if it is not a chord. Expects ♯/♭/# already turned into s/b. */
export function parseChord(s){
  const m = CHORD_RE.exec(s);
  if(!m) return null;
  const mods = m[4] ? m[4].split(',').map(x => x.replace(/^s/,'♯').replace(/^b/,'♭')) : [];
  if(mods.some(x => !MODS.includes(x))) return null;
  const pc = (letter, acc) => (LETTER_PC[letter] + (acc==='s') - (acc==='b') + 12) % 12;
  const oct = m[7][0]==="'" ? m[7].length : m[7] ? -m[7].length : 0;
  return clean({root: pc(m[1], m[2]), q: m[3]==='' ? 'maj' : m[3], mods,
    over: m[5] ? pc(m[5], m[6]) : null, oct, glide: m[8]==null ? null : +m[8]});
}

/** Bars plus settings (only the SHARED ones that differ from dflt) as link text. */
export function formatLoop(bars, set, dflt){
  const f = c => c ? formatChord(c) : '';
  let s = bars.map(b => b.split ? f(b.a) + '+' + f(b.b) : f(b.a)).join('_') + '~' + set.bpm;
  for(const [k, letter] of SHARED) if(set[k]!==dflt[k]) s += '~' + letter + (+set[k]);
  return s;
}

/**
 * Link text as {bars, settings}, or null if any part of it can't be read or it has no chords.
 * Settings missing from the link come from dflt. Values are not range-checked here; the caller clamps them.
 * Unknown setting letters are skipped, so links from a newer version still load.
 */
export function parseLoop(text, dflt){
  if(typeof text!=='string' || text.length>2000) return null;
  const [loop, ...rest] = text.replace(/[♯#]/g,'s').replace(/♭/g,'b').split('~');
  const parts = loop.split('_');
  if(parts.length>MAX_BARS) return null;
  const bars = [];
  for(const p of parts){
    const halves = p.split('+');
    if(halves.length>2) return null;
    const cs = halves.map(h => h==='' ? null : parseChord(h));
    if(cs.some((c, i) => c===null && halves[i]!=='')) return null;
    bars.push({split: halves.length===2, a: cs[0], b: halves.length===2 ? cs[1] : null});
  }
  if(!bars.some(b => b.a || b.b)) return null;
  const settings = {bpm: dflt.bpm};
  for(const [k] of SHARED) settings[k] = dflt[k];
  rest.forEach((r, i) => {
    if(i===0 && /^\d{1,3}$/.test(r)){ settings.bpm = +r; return; }
    const m = /^([a-z])(-?\d{1,4})$/.exec(r), e = m && SHARED.find(([, letter]) => letter===m[1]);
    if(e) settings[e[0]] = typeof dflt[e[0]]==='boolean' ? m[2]!=='0' : +m[2];
  });
  return {bars, settings};
}
