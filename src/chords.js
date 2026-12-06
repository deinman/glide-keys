// Chord model and voice leading. Pure functions, no DOM or audio, so they run in Node for tests.

/** Roots in circle-of-fifths order: [display name, pitch class]. */
export const FIFTHS = [['C',0],['G',7],['D',2],['A',9],['E',4],['B',11],['F♯',6],['D♭',1],['A♭',8],['E♭',3],['B♭',10],['F',5]];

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

/** Drop modifiers that no longer apply and put the rest in canonical order. Mutates c. */
export function prune(c){ c.mods = MODS.filter(m => c.mods.includes(m) && !disabled(c.q, m)); return c; }

/** Turn modifier m on or off on chord c, respecting EXCL. Mutates c. */
export function toggleMod(c, m){
  if(c.mods.includes(m)) c.mods = c.mods.filter(x => x!==m);
  else{ for(const g of EXCL) if(g.includes(m)) c.mods = c.mods.filter(x => !g.includes(x) || x===m); c.mods.push(m); }
  return prune(c);
}

export const chord = (rootName, root, q, mods=[]) => ({root, rootName, q, mods, oct:0, glide:null});

/** Conventional chord symbol, e.g. Dm9, B♭m7♭5, C6/9, Gaug, A7♭9♯9. */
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
  return c.rootName + s + alts.join('');
}

/**
 * Pitch classes for n upper voices. Defining tones (3rd, 7th, chosen modifiers) come first;
 * the plain fifth and (when a bass voice covers it) the root are dropped first.
 */
export function targetPCs(n, c, bass){
  const M = new Set(c.mods), t = [];
  const add = (iv, pri) => { const pc=(c.root+iv)%12, e=t.find(x=>x.pc===pc); if(e) e.pri=Math.max(e.pri,pri); else t.push({pc,pri}); };
  for(const iv of QUAL[c.q]){
    if(iv===0) add(0, bass?0:2);
    else if(iv===7) M.has('♭5') ? add(6,3) : M.has('♯5') ? add(8,3) : add(7,0.5);
    else add(iv, 4);
  }
  for(const m of c.mods) if(MIV[m]!=null) add(MIV[m], m==='9'&&(M.has('11')||M.has('13'))?1:3);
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
 * with the least total movement, penalising unisons and crossed voices.
 */
export function lead(c, prev, {voices=4, bass=true}={}){
  const n = voices, mid = 60+12*c.oct, lo = mid-5, hi = mid+14;
  if(!prev || prev.length!==n || prev.some(p=>p==null)) prev = Array.from({length:n}, (_,i) => mid-3+Math.round(i*14/Math.max(1,n-1)));
  const pcs = targetPCs(n, c, bass); let best=null, bc=1e9;
  for(const p of PERMS[n]){
    let cost = 0; const notes = p.map((j,i) => nearest(pcs[j], prev[i], lo, hi));
    notes.forEach((m,i) => { cost += Math.abs(m-prev[i]); });
    for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){
      if(notes[i]===notes[j]) cost+=3;
      if(prev[i]!==prev[j] && Math.sign(notes[i]-notes[j])!==Math.sign(prev[i]-prev[j])) cost+=1;
    }
    if(cost<bc){ bc=cost; best=notes; }
  }
  return best;
}

/** Bass note: the root, nearest to the previous bass note, two octaves under the chord's middle. */
export const bassFor = (c, prev) => { const m=60+12*c.oct; return nearest(c.root, prev ?? m-24, m-26, m-14); };

/** Saved loops from the first prototype used a flat list of chord types; map them to quality + modifiers. */
const OLD = [['maj'],['m'],['7'],['maj7'],['m7'],['sus2'],['sus4'],['dim'],['maj','♯5'],['maj','9'],['dim','6'],['m7','♭5'],['maj','6'],['m','6'],['7','9'],['maj7','9'],['m7','9'],['7sus4'],['m','9'],['m7','9','11'],['7','13'],['7','♭9'],['7','♯9'],['maj','6','9'],['maj7','♯11'],['m7'],['7','♯5'],['7','♭5'],['7sus4','9'],['maj7','13'],['7','11'],['maj'],['maj','11'],['m','6','9'],['7','9','♯11'],['7','♭9','♯9','♯5']];
export function migrate(c){
  if(!c) return null;
  if(c.q) return c;
  const o = OLD[c.type] || ['maj'];
  return prune({root:c.root, rootName:c.rootName, q:o[0], mods:o.slice(1), oct:c.oct||0, glide:c.glide??null});
}

const clampInt = (v, lo, hi, dflt) => typeof v==='number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : dflt;
const ROOT_NAME = Object.fromEntries(FIFTHS.map(([name, pc]) => [pc, name]));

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
    oct: clampInt(c.oct, -3, 3, 0),
    glide: c.glide==null ? null : clampInt(c.glide, 0, 2000, null),
  });
}
