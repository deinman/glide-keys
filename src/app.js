// Glide Keys: app wiring: audio engine, loop scheduler, chord wheel, screen and controls.
// Harmony lives in chords.js; this file has all the DOM and Web Audio code.
import {FIFTHS,QORD,MODS,MAXV,disabled,prune,toggleMod as toggle,chord,chordName,lead,bassFor,noteName,clean,formatLoop,parseLoop,MAX_BARS} from './chords.js';

const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const DEF={glide:350,voices:4,cut:2600,rel:600,vol:70,wave:'sawtooth',bass:true,rev:true,bpm:92,land:1,loopOct:0,metro:false,repeat:true,mode:'loop'};
const ch=chord;
const STARTER=[{split:false,a:ch('C',0,'maj7'),b:null},{split:false,a:ch('A',9,'m7'),b:null},{split:false,a:ch('D',2,'m7',['9']),b:null},{split:true,a:ch('G',7,'7sus4'),b:ch('G',7,'7',['♭9'])}];
/* Saved data is checked field by field: a bad value falls back to its default instead of breaking the app. */
const RANGE={glide:[0,2000],voices:[3,MAXV],cut:[300,8000],rel:[50,3000],vol:[0,100],bpm:[40,220],loopOct:[-2,2]};
const ENUM={wave:['sawtooth','square','triangle','sine'],mode:['loop','live'],land:[0,1]};
function loadSettings(raw){
  const out={...DEF};
  if(!raw||typeof raw!=='object')return out;
  for(const [k,[lo,hi]] of Object.entries(RANGE)){const v=raw[k];if(typeof v==='number'&&Number.isFinite(v))out[k]=Math.max(lo,Math.min(hi,Math.round(v)))}
  for(const [k,vals] of Object.entries(ENUM))if(vals.includes(raw[k]))out[k]=raw[k];
  for(const k of ['bass','rev','metro','repeat'])if(typeof raw[k]==='boolean')out[k]=raw[k];
  if(raw.landV2===true)out.landV2=true;
  return out;
}
/* Any length from 1 to MAX_BARS. Older versions only allowed 1/2/4/8, so every saved loop already fits. */
function loadBars(raw){
  if(!Array.isArray(raw)||!raw.length)return null;
  return Array.from({length:Math.min(raw.length,MAX_BARS)},(_,i)=>{
    const x=raw[i],ok=x&&typeof x==='object',split=ok&&x.split===true;
    return {split,a:ok?clean(x.a):null,b:ok&&split?clean(x.b):null};
  });
}
let S={...DEF},bars=STARTER;
try{S=loadSettings(JSON.parse(localStorage.getItem('glidekeys')||'{}'))}catch(e){}
/* Earlier versions saved 'starts on the chord' as the default; switch saved settings over once. */
if(!S.landV2){S.land=1;S.landV2=true}
try{bars=loadBars(JSON.parse(localStorage.getItem('glidekeys-bars')||'null'))||STARTER}catch(e){}
/* A share link (#Cmaj7_Am7~92) replaces the loop and the settings it carries. The loop it replaced goes on the
   undo stack once that exists, and the hash is cleared so a reload doesn't load the link again over later edits. */
let sharedFrom=null,shareMsg='';
{const t=location.hash.slice(1);if(t){let s=null;try{s=parseLoop(decodeURIComponent(t),DEF)}catch(e){}
  if(s){sharedFrom=JSON.stringify(bars);bars=loadBars(s.bars);S=loadSettings({...S,...s.settings});shareMsg='Loaded shared loop · Undo for yours'}
  else shareMsg="Couldn't read that loop link";
  history.replaceState(null,'',location.pathname+location.search)}}
addEventListener('hashchange',()=>{if(location.hash.length>1)location.reload()});
const save=()=>{try{localStorage.setItem('glidekeys',JSON.stringify(S));localStorage.setItem('glidekeys-bars',JSON.stringify(bars))}catch(e){}};

/* ---- audio ---- */
let ctx=null,master,gate,filt,wet,voices=[],bassV,HOLD=false;
function mkVoice(){
  const g=ctx.createGain();g.gain.value=0;g.connect(filt);
  const oscs=[-7,7].map(d=>{const o=ctx.createOscillator();o.type=S.wave;o.frequency.value=440;o.connect(g);o.start();return{o,d}});
  return{g,oscs,from:0,to:0,t0:0,t1:0,target:null,active:false};
}
function initAudio(){
  if(!ctx){
    ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
    master=ctx.createGain();master.connect(ctx.destination);
    gate=ctx.createGain();gate.gain.value=0;gate.connect(master);
    filt=ctx.createBiquadFilter();filt.type='lowpass';filt.Q.value=0.8;filt.connect(gate);
    const conv=ctx.createConvolver(),len=ctx.sampleRate*2.4,ir=ctx.createBuffer(2,len,ctx.sampleRate);
    for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3)}
    conv.buffer=ir;wet=ctx.createGain();gate.connect(conv);conv.connect(wet);wet.connect(master);
    HOLD=typeof master.gain.cancelAndHoldAtTime==='function';
    for(let i=0;i<MAXV;i++)voices.push(mkVoice());
    bassV=mkVoice();applyParams();
  }
  if(ctx.state!=='running')ctx.resume();
}
/* Pitch of a voice at time t, from our own record of its ramp (param.value is unreliable mid-ramp). */
const curPitch=(v,t)=>v.t1<=v.t0||t>=v.t1?v.to:t<=v.t0?v.from:v.from+(v.to-v.from)*(t-v.t0)/(v.t1-v.t0);
/* Glide starting at audio time t. Future starts need cancelAndHoldAtTime; without it we start now. */
function glideTo(v,midi,dur,t){
  const now=ctx.currentTime;if(!HOLD||t<=now)t=now;
  const cur=v.target==null?midi:curPitch(v,t);
  v.from=cur;v.to=midi;v.t0=t;v.t1=t+dur;v.target=midi;
  for(const {o,d} of v.oscs){
    const p=o.detune;
    if(t>now)p.cancelAndHoldAtTime(t);else p.cancelScheduledValues(t);
    p.setValueAtTime((cur-69)*100+d,t);
    if(dur>0)p.linearRampToValueAtTime((midi-69)*100+d,t+dur);else p.setValueAtTime((midi-69)*100+d,t);
  }
  return t;
}
function applyParams(){
  if(!ctx)return;const t=ctx.currentTime;
  master.gain.setTargetAtTime((S.vol/100)**2*0.9,t,0.02);
  filt.frequency.setTargetAtTime(S.cut,t,0.02);
  wet.gain.setTargetAtTime(S.rev?0.28:0,t,0.05);
  for(const v of [...voices,bassV])for(const {o} of v.oscs)o.type=S.wave;
}
function blip(t,hi){
  const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=hi?1760:1180;
  g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.25,t+0.002);g.gain.exponentialRampToValueAtTime(0.0001,t+0.04);
  o.connect(g);g.connect(master);o.start(t);o.stop(t+0.05);
}
const at=(t,fn)=>setTimeout(fn,Math.max(0,(t-ctx.currentTime)*1000));

/* ---- voice leading (see chords.js) ---- */
const leadS=(c,prev)=>lead(c,prev,{voices:S.voices,bass:S.bass});

/* Sound precomputed notes, gliding over dur seconds from audio time t. Returns the start time used. */
let playing=false,audTimer=0;
function soundNotes(c,notes,bn,dur,t){
  initAudio();
  if(!playing)dur=Math.min(dur,0.12);
  const lvl=0.55/Math.sqrt(S.voices+(S.bass?1:0));
  voices.forEach((v,i)=>{if(i<S.voices){t=glideTo(v,notes[i],dur,t);v.active=true;v.g.gain.setTargetAtTime(lvl,t,0.015)}else{v.active=false;v.g.gain.setTargetAtTime(0,t,0.015)}});
  glideTo(bassV,bn,dur,t);bassV.active=S.bass;bassV.g.gain.setTargetAtTime(S.bass?lvl*1.15:0,t,0.015);
  gate.gain.cancelScheduledValues(t);gate.gain.setTargetAtTime(1,t,0.012);
  playing=true;
  const label=(S.bass?noteName(bn)+' · ':'')+notes.slice().sort((a,b)=>a-b).map(noteName).join('  ');
  at(t,()=>{$('chord').textContent=chordName(c);$('notes').textContent=label;status()});
  return t;
}
const prevUpper=()=>voices.length&&voices.slice(0,S.voices).every(v=>v.target!=null)?voices.slice(0,S.voices).map(v=>v.target):null;
function soundLive(c,dur){initAudio();soundNotes(c,leadS(c,prevUpper()),bassFor(c,bassV.target),dur,0)}
function release(t){if(!ctx)return;t=Math.max(t,ctx.currentTime);gate.gain.cancelScheduledValues(t);gate.gain.setTargetAtTime(0,t,S.rel/1000/3)}
/* A short preview while editing with the loop stopped. */
function audition(c){
  soundLive(withOct(c),S.glide/1000);
  clearTimeout(audTimer);release(ctx.currentTime+1.4);
  audTimer=setTimeout(()=>{if(!loopOn){playing=false;status()}},1400);
}

/* ---- loop model ---- */
let live=null,liveOct=0;
let sel={bar:0,half:0},loopOn=false,undo=[],plan=null;
if(sharedFrom)undo.push(sharedFrom);
const beatSec=()=>60/S.bpm;
function slots(){
  const out=[];
  bars.forEach((b,i)=>{
    if(b.split)out.push({bar:i,half:0,start:i*4,len:2,c:b.a},{bar:i,half:1,start:i*4+2,len:2,c:b.b});
    else out.push({bar:i,half:0,start:i*4,len:4,c:b.a});
  });
  return out;
}
const selIdx=()=>Math.max(0,slots().findIndex(s=>s.bar===sel.bar&&s.half===sel.half));
const getSel=()=>{const b=bars[sel.bar];return sel.half?b.b:b.a};
const setSel=c=>{const b=bars[sel.bar];if(sel.half)b.b=c;else b.a=c};
/* The chord sounding just before slot i (wrapping): what an empty slot holds, and the default for a new chord. */
/* The chord an empty slot holds: the last one before it, wrapping round only when the loop repeats. */
function before(i){const sl=slots();for(let k=1;k<=(S.repeat?sl.length:i);k++){const c=sl[(i-k+sl.length*2)%sl.length].c;if(c)return c}return null}
function snap(){undo.push(JSON.stringify(bars));if(undo.length>100)undo.shift()}
function changed(){save();plan=null;renderBars();updateWheel()}
const withOct=c=>S.mode==='loop'?{...c,oct:Math.max(-4,Math.min(4,c.oct+S.loopOct))}:c;
/* Voice-led plan for the whole loop, from its steady state (second pass), so drawing and playback agree. */
function getPlan(){
  if(plan)return plan;
  const sl=slots();let p=null,pb=null;const out=sl.map(()=>null);
  for(let pass=0;pass<2;pass++)sl.forEach((s,i)=>{if(!s.c)return;const cc=withOct(s.c),notes=leadS(cc,p),bn=bassFor(cc,pb);p=notes;pb=bn;if(pass)out[i]={notes,bn}});
  return plan=out;
}
/* Glide length in beats for slot i, capped so it never runs into the neighbouring chord. */
function glideBeats(sl,i){
  const s=sl[i],g=(s.c.glide??S.glide)/1000/beatSec(),T=bars.length*4;
  const idx=sl.map((x,k)=>x.c?k:-1).filter(k=>k>=0);
  const pos=idx.indexOf(i),gap=(a,b)=>((sl[b].start-sl[a].start)%T+T)%T||T;
  return Math.min(g,S.land?gap(idx[(pos-1+idx.length)%idx.length],i):gap(i,idx[(pos+1)%idx.length]));
}
function renderBars(){
  const sl=slots(),el=$('bars');const n=bars.length;
  /* Even rows: the fewest rows of at most 8 (4 on narrow screens), so 12 bars is 2×6 rather than 8+4. */
  el.style.setProperty('--n',Math.ceil(n/Math.ceil(n/8)));el.style.setProperty('--n4',Math.ceil(n/Math.ceil(n/4)));
  el.classList.toggle('many',n>4);el.classList.toggle('lots',n>8);
  let k=0;
  el.innerHTML=bars.map((b,i)=>{
    const parts=(b.split?[0,1]:[0]).map(h=>{
      const idx=k++,c=sl[idx].c,isSel=sel.bar===i&&sel.half===h,isNow=uiSlot&&uiSlot.i===idx,hold=before(idx);
      return `<button class="slot${isSel?' sel':''}${isNow?' now':''}" data-bar="${i}" data-half="${h}">${c?esc(chordName(c)):`<span class="hold">${hold?'holds '+esc(chordName(hold)):'empty'}</span>`}${c&&c.glide!=null?`<span class="gl">${esc(c.glide)} ms</span>`:''}${c&&c.oct?`<span class="oc">${c.oct>0?'+':''}${esc(c.oct)}</span>`:''}</button>`;
    }).join('');
    return `<div class="bar"><small>Bar ${i+1}</small><div class="halves">${parts}</div></div>`;
  }).join('');
  $('nbarsV').textContent=n+(n===1?' bar':' bars');$('barsDn').disabled=n<=1;$('barsUp').disabled=n>=MAX_BARS;$('undoBtn').disabled=!undo.length;
}
function markNow(){document.querySelectorAll('.slot').forEach((b,i)=>b.classList.toggle('now',!!uiSlot&&uiSlot.i===i))}
function move(d){const sl=slots(),i=(selIdx()+d+sl.length)%sl.length;sel={bar:sl[i].bar,half:sl[i].half};renderBars();updateWheel()}

/* ---- editing: everything goes through edit() ---- */
const current=()=>S.mode==='loop'?getSel():live;
function edit(fn,advance){
  if(S.mode==='live'){
    const c=live?{...live,mods:[...live.mods]}:{...ch('C',0,'maj'),oct:liveOct};
    fn(c);prune(c);c.oct=liveOct;live=c;soundLive(c,S.glide/1000);updateWheel();return;
  }
  snap();
  const old=getSel(),prev=old||before(selIdx());
  const c=old?{...old,mods:[...old.mods]}:prev?{...prev,mods:[],over:null,glide:null}:ch('C',0,'maj');
  fn(c);prune(c);setSel(c);changed();
  if(!loopOn)audition(c);
  if(advance)move(1);
}
const setRoot=i=>edit(c=>{c.root=FIFTHS[i][1];c.rootName=FIFTHS[i][0]});
const setQual=(q,advance)=>edit(c=>{c.q=q},advance);
function toggleMod(m){edit(c=>toggle(c,m))}
/* Drag from a root onto a quality: a whole new chord in one gesture. */
const dragChord=(i,q)=>edit(c=>{c.root=FIFTHS[i][1];c.rootName=FIFTHS[i][0];c.q=q;c.mods=[];c.over=null},S.mode==='loop');
/* Slash bass: drag from the "/" wedge onto a root, or tap "/" then a root. "/" on a slash chord clears the bass. */
let slashArm=false;
const setOver=i=>edit(c=>{c.over=FIFTHS[i][1]});
const clearOver=()=>edit(c=>{c.over=null});

/* ---- the wheel ---- */
const R={root:[150,200],q:[100,147],m:[54,97]};
const pt=(r,a)=>[(r*Math.cos(a)).toFixed(2),(r*Math.sin(a)).toFixed(2)];
function wedge(r0,r1,a0,a1){
  const g=0.008,[x0,y0]=pt(r1,a0+g),[x1,y1]=pt(r1,a1-g),[x2,y2]=pt(r0,a1-g),[x3,y3]=pt(r0,a0+g),lg=a1-a0>Math.PI?1:0;
  return `M${x0} ${y0}A${r1} ${r1} 0 ${lg} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${lg} 0 ${x3} ${y3}Z`;
}
function ring(kind,items,label){
  const [r0,r1]=R[kind],n=items.length,step=Math.PI*2/n;
  return items.map((it,i)=>{
    const a0=-Math.PI/2+(i-0.5)*step,a1=a0+step,[tx,ty]=pt((r0+r1)/2,(a0+a1)/2);
    const extra=kind==='root'?`<circle class="sug" r="4" cx="${pt(r1-9,(a0+a1)/2)[0]}" cy="${pt(r1-9,(a0+a1)/2)[1]}"/>`:'';
    return `<g class="w ${kind}" data-k="${kind}" data-v="${i}" role="button" aria-label="${esc(label(it))}"><path d="${wedge(r0,r1,a0,a1)}"/><text x="${tx}" y="${ty}">${esc(label(it))}</text>${extra}</g>`;
  }).join('');
}
/* The inner ring is the modifiers plus "/" (slash bass) as its last wedge. */
const MRING=[...MODS,'/'],SLASH=MODS.length;
$('wheel').innerHTML=ring('root',FIFTHS,f=>f[0])+ring('q',QORD,q=>q)+ring('m',MRING,m=>m)+
  `<g class="ctr" id="ctr" role="button" aria-label="Next slot"><circle r="48"/><text class="nmT" id="ctrName" y="-7"></text><text class="nx" id="ctrNext" y="15">next ›</text></g>`;
function updateWheel(){
  const c=current(),loop=S.mode==='loop';
  document.querySelectorAll('.w.root').forEach(g=>{const f=FIFTHS[+g.dataset.v];g.classList.toggle('on',!!c&&c.root===f[1]);g.classList.toggle('ov',!!c&&c.over===f[1])});
  document.querySelectorAll('.w.q').forEach(g=>g.classList.toggle('on',!!c&&c.q===QORD[+g.dataset.v]));
  if(!c)slashArm=false;
  document.querySelectorAll('.w.m').forEach(g=>{
    const v=+g.dataset.v;
    if(v===SLASH){g.classList.toggle('on',slashArm||!!c&&c.over!=null);g.classList.toggle('dis',!c);return}
    const m=MODS[v];g.classList.toggle('on',!!c&&c.mods.includes(m));g.classList.toggle('dis',!c||disabled(c.q,m));
  });
  W_.classList.toggle('arm',slashArm);
  /* dots: roots that commonly follow — a fourth up, a fifth up, the relative minor, the second */
  const sug=c?[5,7,9,2].map(d=>(c.root+d)%12):[];
  document.querySelectorAll('.w.root').forEach(g=>g.querySelector('.sug').classList.toggle('show',sug.includes(FIFTHS[+g.dataset.v][1])));
  const name=c?chordName(c):'';
  $('ctrName').textContent=name.length>8?name.slice(0,8)+'…':name||(loop?'empty':'—');
  $('ctrNext').textContent=loop?'next ›':'';$('ctr').classList.toggle('off',!loop);
  /* side panel */
  $('pName').textContent=name||(loop?'Empty':'—');
  if(loop){
    const hold=before(selIdx());
    $('pWhere').textContent=`Bar ${sel.bar+1}${bars[sel.bar].split?(sel.half?', 2nd half':', 1st half'):''}`+(!c&&hold?` · holds ${chordName(hold)}`:'');
    const g=c?(c.glide??S.glide):S.glide;
    $('sGlide').value=g;$('sGlide').disabled=!c;$('sGlideV').textContent=c?(c.glide==null?g+' ms (main)':g+' ms'):'—';
    $('sMain').disabled=!c||c.glide==null;$('sClear').disabled=!c;
    $('halfBtn').textContent=bars[sel.bar].split?'Join half bars':'Split bar in half';
    $('hint').textContent='Tap a root, then a quality, then any modifiers. Or drag from a root onto a quality to enter the chord and move on in one go. For a slash chord, drag from / onto the bass note (or tap /, then the note); / again removes it. The centre moves to the next slot. An empty slot holds the chord before it. Dots mark roots that often come next.';
  }else{
    $('pWhere').textContent='Playing live: every tap sounds the chord and holds it until the next one or Space.';
    $('hint').textContent='Tap a root, a quality, or a modifier to change the chord. Drag from a root onto a quality for a new chord in one move, or from / onto a note to put it in the bass.';
  }
  const o=loop?(c?c.oct:null):liveOct;
  $('cOctV').textContent=o==null?'—':(o>0?'+':'')+o;$('cOctDn').disabled=$('cOctUp').disabled=o==null;
}
/* pointer handling: tap any wedge; drag root -> quality */
let drag=null,hot=null;
const isSlash=g=>g.dataset.k==='m'&&+g.dataset.v===SLASH;
const wedgeAt=(x,y)=>{const el=document.elementFromPoint(x,y);return el&&el.closest?el.closest('.w,.ctr'):null};
const W_=$('wheel');
W_.addEventListener('pointerdown',e=>{const g=e.target.closest('.w,.ctr');if(!g)return;e.preventDefault();drag={g,id:e.pointerId};W_.setPointerCapture(e.pointerId)});
W_.addEventListener('pointermove',e=>{
  if(!drag)return;
  /* root -> quality, or "/" -> root */
  const want=drag.g.dataset.k==='root'?'q':isSlash(drag.g)?'root':null;if(!want)return;
  const g=wedgeAt(e.clientX,e.clientY),q=g&&g.dataset.k===want?g:null;
  if(q!==hot){hot&&hot.classList.remove('hot');hot=q;hot&&hot.classList.add('hot')}
});
const endDrag=e=>{
  if(!drag)return;const start=drag.g;drag=null;hot&&hot.classList.remove('hot');hot=null;
  if(e.type==='pointercancel')return;
  const end=wedgeAt(e.clientX,e.clientY);
  const armed=slashArm;slashArm=false;
  if(start.dataset.k==='root'&&end&&end.dataset.k==='q'){dragChord(+start.dataset.v,QORD[+end.dataset.v]);return}
  if(isSlash(start)&&end&&end.dataset.k==='root'){setOver(+end.dataset.v);return}
  if(end!==start){slashArm=armed;return}
  const k=start.dataset.k,v=+start.dataset.v;
  if(isSlash(start)){const c=current();if(armed)updateWheel();else if(c&&c.over!=null)clearOver();else{slashArm=true;updateWheel()}}
  else if(k==='root')armed?setOver(v):setRoot(v);else if(k==='q')setQual(QORD[v]);else if(k==='m')toggleMod(MODS[v]);
  else if(start.id==='ctr'&&S.mode==='loop')move(1);
};
W_.addEventListener('pointerup',endDrag);W_.addEventListener('pointercancel',endDrag);

/* ---- loop playback ---- */
let idx=0,nextT=0,lastStart=0,nextClick=0,clickN=0,uiSlot=null;
function startLoop(){
  if(!slots().some(s=>s.c))return;
  initAudio();clearTimeout(audTimer);
  loopOn=true;idx=0;nextT=ctx.currentTime+0.08;lastStart=0;nextClick=nextT;clickN=0;status();
}
function stopLoop(){loopOn=false;uiSlot=null;release(ctx?ctx.currentTime:0);playing=false;status();markNow()}
const LA=()=>HOLD?0.12:0.012;
function tick(){
  if(!ctx)return;
  const now=ctx.currentTime;
  if(loopOn){
    for(let guard=0;guard<16;guard++){
      const sl=slots();
      /* Once through: stop scheduling after the last slot and stop when it ends. Checked every tick, so switching Repeat back on before then keeps going. */
      if(!S.repeat&&idx>=sl.length){if(now>=nextT)stopLoop();break}
      idx%=sl.length;const s=sl[idx],len=s.len*beatSec(),t0=nextT,i=idx;
      if(s.c){
        const p=getPlan()[idx],g=glideBeats(sl,idx)*beatSec();
        const start=S.land?Math.max(nextT-g,lastStart+0.01):nextT;
        if(start>now+LA())break;
        lastStart=soundNotes(s.c,p.notes,p.bn,S.land?Math.max(0,nextT-Math.max(start,now)):g,Math.max(start,now));
      }else if(nextT>now+LA())break;
      at(t0,()=>{if(!loopOn)return;uiSlot={i,t0,t1:t0+len,start:s.start,len:s.len};markNow()});
      nextT+=len;idx++;
    }
  }
  if(loopOn&&S.metro)while(nextClick<=now+LA()){blip(Math.max(nextClick,now),clickN%4===0);nextClick+=beatSec();clickN++}
  else nextClick=Math.max(nextClick,now);
}
setInterval(tick,8);
let flashTimer=0;
function flash(msg){$('state').textContent=msg;clearTimeout(flashTimer);flashTimer=setTimeout(()=>{flashTimer=0;status()},4000)}
function status(){
  const p=$('state');p.classList.toggle('on',playing);
  if(!flashTimer||loopOn||playing)p.textContent=loopOn?(S.repeat?'Looping':'Playing'):playing?'Sounding':'Stopped';
  $('playBtn').firstChild.textContent=loopOn?(S.repeat?'■ Stop loop ':'■ Stop '):S.repeat?'▶ Play loop ':'▶ Play once ';
}

/* ---- controls ---- */
addEventListener('keydown',e=>{
  if(e.code!=='Space'||e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
  if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)&&e.target.type!=='range'&&e.target.type!=='checkbox')return;
  e.preventDefault();
  if(S.mode==='loop')loopOn?stopLoop():startLoop();else{release(0);playing=false;status()}
});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b)b.blur()},true);
function pick(bar,half){sel={bar,half};slashArm=false;renderBars();updateWheel();const c=getSel();if(c&&!loopOn)audition(c)}
$('bars').addEventListener('click',e=>{const s=e.target.closest('.slot');if(s)pick(+s.dataset.bar,+s.dataset.half)});
$('playBtn').addEventListener('click',()=>loopOn?stopLoop():startLoop());
$('halfBtn').addEventListener('click',()=>{const b=bars[sel.bar];snap();b.split=!b.split;if(!b.split){b.b=null;sel.half=0}changed()});
$('prevBtn').addEventListener('click',()=>move(-1));$('nextBtn').addEventListener('click',()=>move(1));
$('undoBtn').addEventListener('click',()=>{if(!undo.length)return;bars=JSON.parse(undo.pop());if(sel.bar>=bars.length)sel={bar:0,half:0};if(!bars[sel.bar].split)sel.half=0;changed()});
$('clrBtn').addEventListener('click',()=>{snap();bars=bars.map(()=>({split:false,a:null,b:null}));sel={bar:0,half:0};if(loopOn)stopLoop();changed()});
$('shareBtn').addEventListener('click',async()=>{
  const url=location.origin+location.pathname+'#'+formatLoop(bars,S,DEF),b=$('shareBtn');
  /* Share sheet on phones; clipboard on desktop. Both need HTTPS, so plain-HTTP hosts (the Pi on a LAN) get a prompt to copy from. */
  try{
    if(navigator.share&&matchMedia('(pointer:coarse)').matches){await navigator.share({title:'Glide Keys loop',url});return}
    await navigator.clipboard.writeText(url);
  }catch(e){if(e.name!=='AbortError')prompt('Copy this link:',url);return}
  b.textContent='Link copied';setTimeout(()=>{b.textContent='Share'},1600);
});
/* Bars added at the end start empty (they hold the chord before them); removing one drops the last bar, and Undo brings it back. */
const setBars=n=>{n=Math.max(1,Math.min(MAX_BARS,n));if(n===bars.length)return;snap();bars=Array.from({length:n},(_,i)=>bars[i]||{split:false,a:null,b:null});if(sel.bar>=n)sel={bar:n-1,half:0};changed()};
$('barsDn').addEventListener('click',()=>setBars(bars.length-1));$('barsUp').addEventListener('click',()=>setBars(bars.length+1));
const setBpm=v=>{S.bpm=Math.max(40,Math.min(220,Math.round(+v)||92));$('bpm').value=S.bpm;save()};
$('bpm').addEventListener('change',e=>setBpm(e.target.value));
$('bpmDn').addEventListener('click',()=>setBpm(S.bpm-1));$('bpmUp').addEventListener('click',()=>setBpm(S.bpm+1));
const setLoopOct=v=>{S.loopOct=Math.max(-2,Math.min(2,v));$('loopOctV').textContent='Loop oct '+(S.loopOct>0?'+':'')+S.loopOct;plan=null;save()};
$('octDn').addEventListener('click',()=>setLoopOct(S.loopOct-1));$('octUp').addEventListener('click',()=>setLoopOct(S.loopOct+1));
const chOct=d=>{
  if(S.mode==='live'){liveOct=Math.max(-3,Math.min(3,liveOct+d));if(live&&playing)edit(()=>{});else updateWheel();return}
  if(getSel())edit(c=>{c.oct=Math.max(-3,Math.min(3,c.oct+d))});
};
$('cOctDn').addEventListener('click',()=>chOct(-1));$('cOctUp').addEventListener('click',()=>chOct(1));
$('land').addEventListener('change',e=>{S.land=+e.target.value;save()});
$('metro').addEventListener('change',e=>{S.metro=e.target.checked;save()});
$('repeat').addEventListener('change',e=>{S.repeat=e.target.checked;save();renderBars();updateWheel();status()});
let glideSnapped=false;
$('sGlide').addEventListener('input',e=>{const c=getSel();if(!c)return;if(!glideSnapped){snap();glideSnapped=true}c.glide=+e.target.value;save();$('sGlideV').textContent=c.glide+' ms';$('sMain').disabled=false;
  const btn=document.querySelector('.slot.sel');if(btn){let gl=btn.querySelector('.gl');if(!gl){gl=document.createElement('span');gl.className='gl';btn.appendChild(gl)}gl.textContent=c.glide+' ms'}});
$('sGlide').addEventListener('change',()=>{glideSnapped=false;renderBars()});
$('sMain').addEventListener('click',()=>{const c=getSel();if(c){snap();c.glide=null;changed()}});
$('sClear').addEventListener('click',()=>{if(getSel()){snap();setSel(null);changed()}});
function setMode(m){
  if(loopOn)stopLoop();release(0);playing=false;
  S.mode=m;slashArm=false;save();document.body.classList.toggle('loop',m==='loop');
  $('mLoop').classList.toggle('on',m==='loop');$('mLive').classList.toggle('on',m==='live');
  plan=null;status();updateWheel();
}
$('mLoop').addEventListener('click',()=>setMode('loop'));$('mLive').addEventListener('click',()=>setMode('live'));
const fmt={glide:v=>v+' ms',voices:v=>v,cut:v=>v>=1000?(v/1000).toFixed(1)+' kHz':v+' Hz',rel:v=>v+' ms',vol:v=>v+'%'};
for(const k of Object.keys(fmt)){const el=$(k);el.value=S[k];$(k+'V').textContent=fmt[k](S[k]);
  el.addEventListener('input',()=>{S[k]=+el.value;$(k+'V').textContent=fmt[k](S[k]);save();applyParams();if(k==='voices')plan=null;if(k==='glide')updateWheel()})}
$('wave').value=S.wave;$('wave').addEventListener('change',e=>{S.wave=e.target.value;save();applyParams()});
for(const k of ['bass','rev']){$(k).checked=S[k];$(k).addEventListener('change',e=>{S[k]=e.target.checked;save();applyParams();plan=null})}
$('bpm').value=S.bpm;$('land').value=S.land;$('metro').checked=S.metro;$('repeat').checked=S.repeat;setLoopOct(S.loopOct);
renderBars();setMode(S.mode);
if(shareMsg)flash(shareMsg);

/* ---- screen ---- */
const cv=$('cv'),g2=cv.getContext('2d'),hist=[],SPAN=6;
let W=0,H=0;
const size=()=>{const d=devicePixelRatio||1;W=cv.clientWidth;H=cv.clientHeight;cv.width=W*d;cv.height=H*d;g2.setTransform(d,0,0,d,0,0)};
const ro=new ResizeObserver(size);ro.observe(cv);
/* Bars never get narrower than MIN_BAR px; past that the loop screen scrolls sideways.
   While playing it pages along with the playhead, except for a few seconds after the user scrolls or picks a slot. */
const scr=$('scroll'),track=$('track'),SCR_BG='#0d1518';
let trackW=0,userUntil=0,followUntil=0,lastSel='',geo=null;
/* Tapping a column on the screen selects that slot. Browsers don't fire click after a swipe, so scrolling never selects. */
scr.addEventListener('click',e=>{
  if(!geo)return;const x=e.clientX-scr.getBoundingClientRect().left;if(x<geo.gx)return;
  const b=(x-geo.gx+geo.sx)/geo.pw*geo.T,s=slots().find(s=>b>=s.start&&b<s.start+s.len);
  if(s)pick(s.bar,s.half);
});
const smooth=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
for(const e of ['pointerdown','touchstart','wheel'])scr.addEventListener(e,()=>{userUntil=performance.now()+3000},{passive:true});
function pitchGrid(top,bot,y,gx){
  g2.font='11px Sora,sans-serif';g2.textBaseline='middle';g2.textAlign='left';
  for(let m=Math.ceil(bot);m<=top;m++){
    const pc=m%12,yy=y(m);
    g2.fillStyle=[1,3,6,8,10].includes(pc)?'#ffffff05':'#ffffff0a';g2.fillRect(gx,yy-0.5,W-gx,1);
    if(pc===0){g2.fillStyle='#ffffff26';g2.fillRect(gx,yy-0.5,W-gx,1);g2.fillStyle='#8fb6bc';g2.fillText('C'+(m/12-1),10,yy)}
  }
}
function drawLoop(now){
  const sl=slots(),T=bars.length*4,P=getPlan(),gx=Math.min(48,W*0.1),top0=34;
  const view=W-gx-10,pw=Math.max(view,bars.length*(W<520?72:56)),tw=Math.round(gx+pw+10);
  if(tw!==trackW){track.style.width=tw+'px';trackW=tw}
  const sx=Math.max(0,Math.min(scr.scrollLeft,pw-view)),pnow=performance.now();geo={gx,pw,sx,T};
  const xb=b=>gx+b/T*pw-sx,scrollTo=b=>scr.scrollTo({left:Math.max(0,b/T*pw-view*0.1),behavior:smooth()});
  const idxs=sl.map((s,i)=>s.c?i:-1).filter(i=>i>=0);
  let lo=1e9,hi=-1e9;idxs.forEach(i=>{for(const m of [...P[i].notes,S.bass?P[i].bn:P[i].notes[0]]){lo=Math.min(lo,m);hi=Math.max(hi,m)}});
  if(!idxs.length){lo=40;hi=76}
  const top=hi+3,bot=lo-3,y=m=>top0+8+(top-m)/(top-bot)*(H-top0-20);
  pitchGrid(top,bot,y,gx);
  /* Bring a newly selected slot into view. */
  const selKey=sel.bar+'.'+sel.half,si=sl.findIndex(s=>s.bar===sel.bar&&s.half===sel.half);
  if(selKey!==lastSel){lastSel=selKey;if(si>=0&&pw>view){const s=sl[si];if(xb(s.start)<gx||xb(s.start+s.len)>gx+view){scrollTo(s.start);userUntil=pnow+3000}}}
  g2.save();g2.beginPath();g2.rect(gx,0,W-gx,H);g2.clip();
  g2.textAlign='center';g2.textBaseline='middle';
  sl.forEach((s,i)=>{
    const x0=xb(s.start),x1=xb(s.start+s.len);
    if(x1<gx||x0>W)return;
    if(i===si){g2.fillStyle='#ffffff0d';g2.fillRect(x0,0,x1-x0,H)}
    g2.fillStyle=s.half?'#ffffff14':'#ffffff30';g2.fillRect(x0,s.half?top0:0,1,H);
    const name=s.c?chordName(s.c):'';
    g2.font=(W<520?'600 12px':'700 15px')+' Sora,sans-serif';g2.fillStyle=uiSlot&&uiSlot.i===i?'#ffffff':'#bcd3d6';
    if(name)g2.fillText(name,(x0+x1)/2,top0/2,x1-x0-6);
  });
  g2.fillStyle='#ffffff14';g2.fillRect(gx,top0,W-gx,1);
  if(!idxs.length){g2.restore();g2.fillStyle='#8fb6bc';g2.font='14px Sora,sans-serif';g2.fillText('Pick a bar, then dial a chord on the wheel',(gx+W)/2,H/2);return}
  const ev=[];
  /* Repeating, the loop's ends join up; once through, nothing sounds before the first chord or glides on after the last. */
  for(const c of S.repeat?[-1,0,1]:[0])idxs.forEach(i=>{const s=sl[i],g=glideBeats(sl,i),a=s.start+c*T;ev.push({s:S.land?a-g:a,e:S.land?a:a+g,i})});
  ev.sort((p,q)=>p.s-q.s);
  /* Pitch of one voice at beat b: [where the line is, the note it is on or gliding to]. */
  const at=(get,b)=>{
    let k=-1;for(let j=0;j<ev.length;j++){if(ev[j].s<=b)k=j;else break}
    if(k<0&&!S.repeat)return null;
    const e=ev[Math.max(0,k)],from=get(P[ev[Math.max(0,k-1)].i]),to=get(P[e.i]);
    return [k<0?from:b>=e.e||e.e<=e.s?to:from+(to-from)*(b-e.s)/(e.e-e.s),k<0?from:to];
  };
  const path=(get,col,w)=>{
    g2.strokeStyle=col;g2.lineWidth=w;g2.lineJoin='round';g2.beginPath();
    let pen=false;
    for(let px=gx;px<=W;px+=2){const r=at(get,(px-gx+sx)/pw*T);if(!r){pen=false;continue}pen?g2.lineTo(px,y(r[0])):g2.moveTo(px,y(r[0]));pen=true}
    g2.stroke();
  };
  for(let v=0;v<S.voices;v++)path(p=>p.notes[v],'#bfe9ee',2.5);
  if(S.bass)path(p=>p.bn,'#ff5a3c',3);
  if(uiSlot&&loopOn){
    const b=uiSlot.start+Math.min(1,Math.max(0,(now-uiSlot.t0)/(uiSlot.t1-uiSlot.t0)))*uiSlot.len,x=xb(b);
    g2.fillStyle='#ffffff';g2.fillRect(x-1,top0,2,H-top0);
    const tag=(get,col)=>{const r=at(get,b);return r&&{y:y(r[0]),name:noteName(r[1]),col}};
    noteTags(x,top0,[...Array.from({length:S.voices},(_,v)=>tag(p=>p.notes[v],'#bfe9ee')),S.bass&&tag(p=>p.bn,'#ff5a3c')].filter(Boolean));
    /* Page along: once the playhead nears the right edge (or wraps off the left), put it back near the left. */
    if(pw>view&&pnow>userUntil&&pnow>followUntil&&(x<gx||x>gx+view*0.85)){scrollTo(b);followUntil=pnow+800}
  }
  /* Fade the edges that have more loop beyond them. */
  const fade=(x0,x1)=>{const gr=g2.createLinearGradient(x0,0,x1,0);gr.addColorStop(0,SCR_BG);gr.addColorStop(1,SCR_BG+'00');g2.fillStyle=gr;g2.fillRect(Math.min(x0,x1),0,Math.abs(x1-x0),H)};
  if(sx>1)fade(gx,gx+28);
  if(sx<pw-view-1)fade(W,W-28);
  g2.restore();
}
/* Note names beside the playhead, one per voice at its line's height, nudged apart so they never overlap. */
function noteTags(x,top0,tags){
  if(!tags.length)return;
  const h=15,gap=1,seen=new Set();
  /* Doubled notes share one tag; otherwise the nudge would push the copy onto a neighbouring line. */
  tags=tags.filter(t=>{const k=t.name+t.col;return !seen.has(k)&&seen.add(k)});
  g2.font='600 11px Sora,sans-serif';g2.textBaseline='middle';g2.textAlign='left';
  tags.sort((a,b)=>b.y-a.y);
  tags.forEach((t,i)=>{t.ty=Math.min(t.y,H-h/2-2,i?tags[i-1].ty-h-gap:Infinity)});
  for(let i=tags.length-1;i>=0;i--)tags[i].ty=Math.max(tags[i].ty,top0+h/2+2,i<tags.length-1?tags[i+1].ty+h+gap:-Infinity);
  const w=Math.max(...tags.map(t=>g2.measureText(t.name).width))+10,left=x+6+w>W-2;
  for(const t of tags){
    const tx=left?x-6-w:x+6;
    g2.fillStyle=SCR_BG+'e6';if(g2.roundRect){g2.beginPath();g2.roundRect(tx,t.ty-h/2,w,h,4);g2.fill()}else g2.fillRect(tx,t.ty-h/2,w,h);
    g2.fillStyle=t.col;g2.fillText(t.name,tx+5,t.ty+0.5);
  }
}
function drawLive(now){
  const on=playing||gate.gain.value>0.01;
  hist.push({t:now,on,p:voices.map(v=>v.active?curPitch(v,now):null),b:bassV.active?curPitch(bassV,now):null});
  while(hist.length&&hist[0].t<now-SPAN-0.2)hist.shift();
  const c=60+12*liveOct,top=c+19,bot=c-29,gx=Math.min(64,W*0.12);
  const y=m=>12+(top-m)/(top-bot)*(H-24),x=t=>gx+(1-(now-t)/SPAN)*(W-gx-8);
  pitchGrid(top,bot,y,gx);
  const line=(get,col,w)=>{g2.strokeStyle=col;g2.lineWidth=w;g2.lineCap='round';g2.beginPath();let pen=false;
    for(const h of hist){const v=get(h);if(v==null||!h.on){pen=false;continue}const X=x(h.t),Y=y(v);pen?g2.lineTo(X,Y):g2.moveTo(X,Y);pen=true}
    g2.stroke();
    const last=hist[hist.length-1];if(last&&last.on&&get(last)!=null){g2.fillStyle=col;g2.beginPath();g2.arc(x(last.t),y(get(last)),w+2,0,7);g2.fill()}};
  for(let i=0;i<MAXV;i++)line(h=>h.p[i],'#bfe9ee',2.5);
  line(h=>h.b,'#ff5a3c',3);
}
function frame(){
  const now=ctx?ctx.currentTime:0;
  g2.clearRect(0,0,W,H);
  if(S.mode==='loop')drawLoop(now);else if(ctx)drawLive(now);
  else{const gx=Math.min(64,W*0.12);pitchGrid(79,31,m=>12+(79-m)/48*(H-24),gx)}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
