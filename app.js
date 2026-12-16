const $ = id => document.getElementById(id);
const stage = $('stage'), g = stage.getContext('2d');
const WIDTH = 1080, HEIGHT = 1920, FPS = 60;        // every scene draws at this size; the preview is scaled down
let scene = SCENES[0];                             // the theme, picked in the theme menu

const ctx = new AudioContext(), master = ctx.createGain();
master.connect(ctx.destination);

// ---------- what is loaded ----------
// { file, info, midi, audio, duration }: info is { title, credit, bpm, key }, the words on the picture.
// `notes` is every note and `recording` the full sound; midi.notes leaves out hidden stems and `audio` muted ones. Always trimmed, always with audio (MIDI alone is played by a simple synth).
let song = null, loadId = 0, exporting = false;

async function loadFiles(files) {
  files = [...files];
  if (!files.length) return;
  if (exporting) return say('Finish or cancel the export first.', true);
  updatePreview(null);const id = ++loadId, stale = () => id !== loadId;
  say('Loading ' + files.map(f => f.name).join(' + ') + '…');
  let midi = null, audio = null;
  const names = [], problems = [];
  for (const file of files) {
    try {
      const buffer = await file.arrayBuffer(), isNotes = isMidi(new Uint8Array(buffer));
      if (isNotes ? midi : audio) { problems.push(`${file.name}: skipped, one ${isNotes ? 'MIDI' : 'audio'} file at a time`); continue; }
      if (isNotes) markDrums(midi = parseMidi(buffer)); else audio = await decodeAudio(buffer);
      names.push(file.name);
    } catch (e) {
      problems.push(`${file.name}: ${e.message}`);
    }
  }
  if (stale()) return;                             // a newer drop won
  if (!names.length) return say(problems.join('\n'), true);      // keep whatever was playing

  const cut = cutSilence(midi, audio);
  cut.synth = !cut.audio;
  if (!cut.audio) cut.audio = await playToBuffer(cut.midi, cut.duration, ctx.sampleRate);
  if (!cut.midi) {
    say('Listening to ' + names[0] + '…');
    cut.midi = await listen(cut.audio, stale);
  }
  if (stale()) return;
  if (!cut.midi) return say('No sound found in ' + names[0] + '.', true);
  say(problems.join('\n'), problems.length > 0);

  pause();
  {
    const { midi: m } = cut;
    m.low = m.notes.reduce((a, n) => Math.min(a, n.pitch), 127) - 2;
    m.high = m.notes.reduce((a, n) => Math.max(a, n.pitch), 0) + 2;
    m.longest = m.notes.reduce((a, n) => Math.max(a, n.end - n.start), 0);
    for (const p of m.parts) p.original = p.name;
    const count = p => m.notes.filter(n => n.part === p.index).length, pitched = m.parts.filter(p => !p.drum);
    if (!m.heard) pitched.sort((a, b) => count(b) - count(a)).forEach((p, i) => { p.tint = i; });      // colours: busiest first
  }
  if (!cut.midi.heard) guessStems(cut.midi).forEach((name, i) => { cut.midi.parts[i].name = name; });      // parts heard in a recording have their names already
  for(const [i,p] of cut.midi.parts.entries()){
    const ns=cut.midi.notes.filter(n=>n.part===i);
    const hz=440*2**((ns.reduce((v,n)=>v+n.pitch,0)/Math.max(1,ns.length)-69)/12);
    p.bandIndex=clamp(BANDS.findLastIndex(b=>hz>=b[1]),0,5);
  }
  const file = names[0].replace(/\.[^.]+$/, '');
  const title = file.replace(/[_]+|-(?=\S)/g, ' ').trim().replace(/(^|\s)\p{Ll}/gu, c => c.toUpperCase());
  song = { ...cut, notes: cut.midi.notes, recording: cut.audio, file, info: { title, credit: $('credit').value, bpm: '', key: '' } };
  position = 0;
  $('name').title=names.join(' + ');
  $('length').textContent=' / '+clock(song.duration);
  $('name').textContent=title.replace(/\s+(audio|midi)$/i,'')||title;
  $('title').value = title;
  await detect();
  if (stale()) return;
  $('seek').max = song.duration;
  showStems();
  replan();
  $('loop').checked = true; $('loopState').textContent='on';
  resetRange(); openThemes(true); resetHistory();
}

// BPM and key: what the MIDI file says if it says it, otherwise worked out from the notes or the sound
async function detect() {
  const { recording: audio, info } = song, midi = { ...song.midi, notes: song.notes };      // removed stems still count
  let { bpm } = midi;
  const read = { bpm: !midi.heard && bpm, key: !midi.heard && midi.key };
  bpm ??= (await listen(audio))?.bpm;
  if (song?.info !== info) return;                 // another song was opened meanwhile
  info.bpm = bpm ? String(Math.abs(bpm - Math.round(bpm)) < 0.06 ? Math.round(bpm) : +bpm.toFixed(1)) : '';
  info.key = midi.key || predictKey(midi);
  $('bpm').value = info.bpm;
  $('key').value = info.key;
  const said = (label, value, known) => label + (!value ? ' not found' : known ? ' read from the MIDI' : ' predicted');
  $('detected').textContent = said('BPM', info.bpm, read.bpm) + ', ' + said('key', info.key, read.key) + '. Type to change.';
}

function goBack() {                                // to the drop screen
  if (exporting) return;
  stopAudition();loadId++;
  pause();
  song = null; position = 0;
  replan();
  say('');
  show('drop');
}

// ---------- three screens: drop files, pick a theme, controls ----------
let screen = 'drop', resume = true;

function show(name) {
  updatePreview(null);
  pausedFrame='';screen = name; historyButtons();
  document.body.classList.toggle('choosing', name === 'themes');
  document.body.classList.toggle('loaded', name === 'controls');
  scrollTo(0, 0);
}

// Preview sound is an armed switch, independent of which card is active.
let audition=null, previewSound=false, previewCard=null, previewOrigin=0;
let stillCards=new WeakMap();
function previewSeconds(){
  const elapsed=audition?ctx.currentTime-audition.start-(ctx.outputLatency||0):performance.now()/1000-previewOrigin;
  return Math.max(0,elapsed)%(clip.end-clip.start);
}
function speaker(button,on){
  button.setAttribute('aria-pressed',on);
  button.title=on?'Mute previews':'Play sound while hovering over a theme';
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9H7L12 5V19L7 15H3Z"/><path d="'+(on?'M16 8Q20 12 16 16M19 5Q26 12 19 19':'M16 10L21 15M21 10L16 15')+'"/></svg>'+(on?'Sound on':'Sound off');
}
function stopAudition(){
  if(!audition)return;
  previewOrigin=performance.now()/1000-previewSeconds();
  const {node}=audition;audition=null;
  node.stop();node.disconnect();
  updateVolume();
}
function updatePreview(card){
  if(card!==previewCard){
    stopAudition();
    previewCard=card;
    previewOrigin=performance.now()/1000;
  }
  if(!card||!previewSound||!song||exporting||screen!=='themes'||document.hidden){
    stopAudition();return;
  }
  if(audition)return;
  const node=ctx.createBufferSource(),offset=previewSeconds();
  node.buffer=song.audio;node.loop=true;node.loopStart=clip.start;node.loopEnd=clip.end;
  // The preview switch is separate from the editor mute preference.
  if(!+$('volume').value)master.gain.value=lastVolume*lastVolume;
  node.connect(master);
  audition={node,start:ctx.currentTime-offset};
  node.start(0,clip.start+offset);
}
const previewToggle=$('previewSound');
speaker(previewToggle,false);
previewToggle.onclick=()=>{
  if(exporting)return;
  previewSound=!previewSound;
  speaker(previewToggle,previewSound);
  if(previewSound)ctx.resume().catch(()=>{previewSound=false;speaker(previewToggle,false);stopAudition()});
  updatePreview(previewCard);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)updatePreview(null)});
document.addEventListener('fullscreenchange',()=>{
  if(screen==='themes')updatePreview(document.fullscreenElement?.closest('.theme')||null);
});
function openThemes(fresh = false) {                            // the song and every setting stay as they are
  if (!song || exporting) return;
  if (!fresh) say('');
  if(fresh&&document.body.classList.contains('batch'))$('batch').click();
  if(fresh){category='All';previewOrigin=performance.now()/1000;$('themes').scrollTop=0}
  resume = playing || fresh;                       // a new song starts by itself
  pause();
  $('boxes').replaceChildren(...SCENES.map(s => {
    const box = document.createElement('div'), open = document.createElement('button'), label = document.createElement('label'), tick = document.createElement('input');
    box.className = 'theme'; box.dataset.id=s.id;
    box.setAttribute('aria-current', s === scene);
    open.setAttribute('aria-label', 'Open ' + s.name);
    open.onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else openControls(s)};
    open.append(document.createElement('canvas'));
    box.onpointerenter=e=>{if(e.pointerType!=='touch')updatePreview(box)};
    box.onpointerleave=()=>{if(previewCard===box&&!document.fullscreenElement)updatePreview(null)};
    box.onkeyup=e=>{if(e.key==='Tab')updatePreview(box)};
    box.onfocusout=e=>{if(previewCard===box&&!box.contains(e.relatedTarget)&&!box.matches(':hover'))updatePreview(null)};
    tick.type = 'checkbox'; tick.checked = !unticked.has(s.id);
    tick.onchange = () => { tick.checked ? unticked.delete(s.id) : unticked.add(s.id); showTicks(); save(); };
    label.append(tick, s.name);
    label.onclick=e=>{
      if(!document.body.classList.contains('batch')){e.preventDefault();openControls(s)}
    };
    const flip = document.createElement('button');
    flip.className = 'flip';
    flip.onclick = () => { looks[s.id] = lookOf(s) === 'light' ? 'dark' : 'light'; showLook(); save(); };
    const expand=document.createElement('button');
    expand.className='expand';expand.textContent='⛶';
    expand.title='Fullscreen preview';expand.setAttribute('aria-label','Preview '+s.name+' fullscreen');
    expand.onclick=()=>open.firstChild.requestFullscreen().catch(()=>say('Fullscreen unavailable',true));
    box.append(open, label, flip,expand);
    return box;
  }));
  show('themes'); filterCards();
  showLook(); showStems(); showTicks();
  $('boxes').children[Math.max(0, SCENES.indexOf(scene))].firstChild.focus({ focusVisible: false });
}

// Ticked themes are the ones the menu exports
const unticked = new Set(), tickedThemes = () => SCENES.filter(s => !unticked.has(s.id));
function showTicks() {
  const n = tickedThemes().length, all = n === SCENES.length;
  if (screen === 'themes') $('export').textContent = all ? `Export all ${n} themes` : n ? `Export ${n} theme${n > 1 ? 's' : ''}` : 'No themes selected';
  else $('export').textContent = 'Export MP4';
  $('export').disabled = screen === 'themes' && !n;
  $('tickAll').textContent = all ? 'Untick all' : 'Tick all';
}
$('tickAll').onclick = () => {
  const all = !unticked.size;
  for (const s of SCENES) all ? unticked.add(s.id) : unticked.delete(s.id);
  for (const tick of $('boxes').querySelectorAll('input')) tick.checked = !all;
  showTicks(); save();
};

function openControls(picked) {
  scene = picked;
  save();
  show('controls');
  showLook(); showStems(); showTicks();
  drawOverview();
  if (resume) play();
}

// Paint one live preview. Other cards keep a still until their picture changes.
let turn=0;
function drawPreviews(){
  const cards=$('boxes').children;
  if(previewCard&&(previewCard.hidden||!previewCard.isConnected))updatePreview(null);
  const started=performance.now();
  const signature=JSON.stringify([camera,clip,song.info,bare,solos,sliding,feel,hybrid,freq]);
  function paint(box,live){
    if(box.hidden)return;
    const canvas=box.querySelector('canvas'),rect=canvas.getBoundingClientRect();
    if(!rect.width||rect.bottom<0||rect.top>innerHeight)return;
    const s=SCENES.find(s=>s.id===box.dataset.id),key=s.id+lookOf(s);
    fit(canvas);
    const stamp=signature+key+':'+canvas.width+'x'+canvas.height;
    if(!live&&plans.has(key)&&stillCards.get(canvas)===stamp)return;
    const c=canvas.getContext('2d');
    c.setTransform(canvas.width/WIDTH,0,0,canvas.height/HEIGHT,0,0);
    render(c,frameAt(clip.start+(live?previewSeconds():(clip.end-clip.start)*.6),true),s);
    if(live)stillCards.delete(canvas);else stillCards.set(canvas,stamp);
  }
  if(previewCard)paint(previewCard,true);
  if(document.fullscreenElement)return;
  for(let n=0;n<cards.length&&(!n||performance.now()-started<10);n++){
    const box=cards[turn++%cards.length];
    if(box!==previewCard)paint(box,false);
  }
}

async function decodeAudio(buffer) {
  try { return await ctx.decodeAudioData(buffer); }
  catch { throw new Error('not a MIDI or audio file this browser can read'); }
}

// ---------- transport: the audio clock is the only clock ----------
let playing = false, position = 0, startedAt = 0, source = null, loopGate = null;

const elapsed = () => position + Math.max(0, ctx.currentTime - startedAt);
const wrap = t => looping() && t>=clip.end ? clip.start+(t-clip.start)%(clip.end-clip.start) : clamp(t,clip.start,clip.end);
const now = () => playing ? wrap(elapsed()) : position;
const looping = () => $('loop').checked;

let playTicket=0;
async function play() {
  if (!song || playing || exporting || screen!=='controls') return;
  const wanted = song, ticket=++playTicket;
  // Browsers block sound until the page has been clicked; then resume() just never settles.
  await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 300))]);
  if(ticket!==playTicket||screen!=='controls'||song !== wanted || playing || exporting) return;
  if (ctx.state !== 'running') return say('Press play to start.');
  if(position<clip.start || position>=clip.end-.002) position=clip.start;
  source = ctx.createBufferSource();
  source.buffer = song.audio;
  source.loopStart=clip.start; source.loopEnd=clip.end;
  // Keep the playhead running. A cancellable gate ends a single pass at the exact sample.
  source.loop = true;
  loopGate = ctx.createGain();
  source.connect(loopGate).connect(master);
  startedAt = ctx.currentTime + 0.05;
  source.start(startedAt, position); scheduleLoopEnd();
  playing = true;
  showState();
}

function pause() {
  playTicket++;
  if (!playing) return;
  position = now();
  playing = false;
  source.stop(); source.disconnect(); source = null; loopGate.disconnect(); loopGate=null;
  showState();
}

function seek(t) {
  if (!song) return;
  const resume = playing;
  pause();
  position = clamp(t,clip.start,clip.end);
  if (resume) play();
}

function scheduleLoopEnd(){
  const gain=loopGate.gain;
  gain.cancelScheduledValues(0);
  gain.setValueAtTime(1,ctx.currentTime);
  if(!looping())gain.setValueAtTime(0,startedAt+clip.end-position);
}
$('loop').onchange=()=>{
  $('loopState').textContent=looping()?'on':'off';
  if(!playing)return;
  const time=ctx.currentTime;
  const offset=position-clip.start+Math.max(0,time-startedAt);
  position=clip.start+offset%(clip.end-clip.start);
  startedAt=Math.max(time,startedAt);
  scheduleLoopEnd();
};
setInterval(() => {                                // a timer, so songs also end in hidden tabs
  if (playing && !looping() && elapsed() >= clip.end) pause();
}, 50);

function showState() {
  $('play').textContent = playing ? 'Pause' : 'Play';
  if (playing && !$('message').classList.contains('error')) say('');
}

// ---------- one frame: depends on the song, the settings and t, and nothing else ----------
// Each shot remembers its own sliders. The whole picture starts perfectly still.
const shots = Object.fromEntries(Object.keys(CAMERA_MODES).map(id => [id, id === 'whole' ? { closeness: 0.5, speed: 0.5, punch: 0, sway: 0 } : { closeness: 0.5, speed: 0.5, punch: 0.4, sway: 0.3 }]));
const camera = { mode: 'whole', target: 'auto', ...shots.whole };

// What the picture shows: the notes, or in the frequency mode the spectrum of what can be heard right now
let freq=false, hybrid=false;
const clip={start:0,end:Infinity};
function spectrum(){
  if(song.rawAudio!==song.audio){
    song.rawAudio=song.audio; song.raw=analyseMix(song.audio);song.spectrum=null;
  }
  if(!song.spectrum){
    const data=spectrumOf(song.audio,{bars:song.midi.bars,duration:song.duration},song.raw);
    song.spectrum={...song,midi:data.notes.length?data:song.midi,at:data.at,bands:data.bands};
    replan();
  }
  return song.spectrum;
}
function shown(){return freq?spectrum():song}
function drive(part,t){
  if(!(freq||hybrid))return 0;
  if(freq)return shown().midi.parts[part]?.energy?.(t)||0;
  const p=song.midi.parts[part];
  const index=p?.bandIndex??3;
  const b=spectrum().bands[index]; return Math.min(1,b.energy(t)+.35*b.impact(t));
}

function firstNoteFrom(t) {
  const notes = shown().midi.notes;
  let lo = 0, hi = notes.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; notes[mid].start < t ? lo = mid + 1 : hi = mid; }
  return lo;
}

function visible(from, to) {
  const { notes, longest } = shown().midi, out = [];
  for (let i = firstNoteFrom(from - longest); i < notes.length && notes[i].start <= to; i++)
    if (notes[i].end >= from) out.push(notes[i]);
  return out;
}

const fft = makeFft(2048);
function frameAt(t, isPlaying = false) {
  const data = song.audio.getChannelData(0), rate = song.audio.sampleRate;
  const from = back => Math.max(0, Math.round((t - back) * rate) - 1024);
  const once = f => { let v; return () => v ??= f(); };
  const wave = once(() => { const w = new Float32Array(2048); w.set(data.subarray(from(0), from(0) + 2048)); return w; });
  const level = once(() => Math.min(1, Math.sqrt(wave().reduce((s, v) => s + v * v, 0) / 2048) * 2.5));
  const bands = once(() => {                       // 64 bands from 40 Hz to 16 kHz, falling back gently after each peak
    const out = new Array(64).fill(0), hz = rate / 2048;
    for (let k = 0; k < 5; k++) {
      if (t - k * 0.04 < 0) break;
      const mag = fft(data, from(k * 0.04));
      for (let i = 0; i < 64; i++) {
        const a = 40 * 400 ** (i / 64) / hz, b = Math.max(a + 1, 40 * 400 ** ((i + 1) / 64) / hz);
        let top = 0;
        for (let n = Math.floor(a); n < b; n++) top = Math.max(top, mag[n] || 0);
        out[i] = Math.max(out[i], clamp((20 * Math.log10(top + 1e-6) + 80) / 70, 0, 1) * 0.86 ** k);
      }
    }
    return out;
  });
  return {
    t, signal:freq||hybrid?spectrum().at(t):null, duration: song.duration, playing: isPlaying, info: song.info, midi: shown().midi, visible, camera,
    active: song.midi ? visible(t, t).filter(n => t < n.end) : [],
    get level() { return level(); }, get bands() { return bands(); }, get wave() { return wave(); },
  };
}

// Scenes plan their layout once per song, then only draw.
let pausedFrame='';
const plans = new Map(), replan = () => {plans.clear();pausedFrame='';stillCards=new WeakMap()};
function render(c, f, s = scene) {
  f.look = lookOf(s);
  const key = s.id + f.look, seen = shown();
  asHz = seen.midi?.spectrum ? seen.midi : null;
  if (!plans.has(key)) plans.set(key, s.prepare(seen, WIDTH, HEIGHT, f.look));
  songEnd = f.duration;
  const promo=$('promo').checked&&(exporting||screen==='controls'||document.fullscreenElement===c.canvas);
  const plan=plans.get(key),fade=promo?Math.min(.36,(clip.end-clip.start)*.055):Math.min(clip.end-clip.start,1.5)*.2;
  soloist = soloAt(f.midi, f.t);
  s.draw(c, WIDTH, HEIGHT, f, plan);
  if(promo)drawPromo(c,f,s);
  const k = (f.t - clip.end + fade) / fade;
  if (f.first || k <= 0) return;
  // The very end melts into the first frame, so the loop has no seam
  soloist = soloAt(f.midi,clip.start);
  const { width, height } = c.canvas, sign = [width, height, JSON.stringify([f.camera, f.info,clip.start,hybrid,feel,sliding,solos])].join();      // the first frame is never a solo
  if (plan.seamKey !== sign) {
    const to = (plan.seam = Object.assign(document.createElement('canvas'), { width, height })).getContext('2d');
    to.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
    const opening=Object.assign(frameAt(clip.start,f.playing),{camera:f.camera,look:f.look,first:true});
    s.draw(to,WIDTH,HEIGHT,opening,plan);
    plan.seamKey = sign;
  }
  c.globalAlpha = easeInOut(k); c.drawImage(plan.seam, 0, 0, WIDTH, HEIGHT); c.globalAlpha = 1;
}

// Light or dark: every theme has both, starts in its own, and remembers what was picked for it.
const looks = {}, lookOf = s => looks[s.id] ?? s.starts;
const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/></svg>', MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.500 10.500z"/></svg>';
function showLook() {                                // in the menu it is about every theme at once
  if (screen === 'themes') [...$('boxes').children].forEach((box, i) => {
    const s = SCENES[i], flip = box.querySelector('.flip'), next = lookOf(s) === 'light' ? 'dark' : 'light';
    flip.innerHTML = lookOf(s) === 'light' ? SUN : MOON; flip.title = `Switch to ${next}`; flip.setAttribute('aria-label', `Switch ${s.name} to ${next}`);
  });
  const all = screen === 'themes' ? SCENES : [scene];
  for (const id of ['light', 'dark']) {
    const on = all.every(s => lookOf(s) === id);
    $(id).classList.toggle('on', on); $(id).classList.toggle('off', !on);
    $(id).setAttribute('aria-pressed', on);
  }
  showColors();
}

function tick() {
  requestAnimationFrame(tick);
  if (!song || exporting || screen === 'drop' || document.hidden) return;
  if (screen === 'themes') return drawPreviews();
  fit(stage);
  // What you see should match what is leaving the speakers, not what is queued for them.
  const t = scrubbing ? clamp(+$('seek').value,clip.start,clip.end) : playing ? wrap(Math.max(0, elapsed() - (ctx.outputLatency || 0))) : position;
  // Redraw a paused canvas only when its picture or playback position changes.
  if(!playing&&!scrubbing){
    const stamp=JSON.stringify([scene.id,lookOf(scene),t,stage.width,stage.height,camera,clip,song.info,bare,solos,sliding,feel,$('promo').checked]);
    if(pausedFrame===stamp)return;
    pausedFrame=stamp;
  }else pausedFrame='';
  const k = stage.width / WIDTH;
  g.setTransform(k, 0, 0, k, 0, 0);
  render(g, frameAt(t, playing));
  if (!scrubbing) $('seek').value = t;
  $('timeline').style.setProperty('--pos',100*t/song.duration+'%');
  const stamp=clock(t);
  if($('elapsed').textContent!==stamp)$('elapsed').textContent=stamp;
  if($('seek').getAttribute('aria-valuetext')!==stamp)$('seek').setAttribute('aria-valuetext',stamp);
}

function fit(canvas) {
  const w = Math.round((document.fullscreenElement===canvas?Math.min(innerWidth,innerHeight*9/16):canvas.clientWidth)*devicePixelRatio), h = canvas===stage||document.fullscreenElement===canvas?Math.round(w*16/9):Math.round(canvas.clientHeight*devicePixelRatio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

const clock = s => { const tenths=Math.round(s*10); return Math.floor(tenths/600)+':'+((tenths%600)/10).toFixed(1).padStart(4,'0') };

// ---------- export ----------
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// A remembered folder takes precedence over the per-file save or download options.
let folder = null;
const shelf = act => new Promise((yes, no) => {
  const open = indexedDB.open('stemscape', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kept');
  open.onerror = () => no(open.error);
  open.onsuccess = () => { const ask = act(open.result.transaction('kept', 'readwrite').objectStore('kept')); ask.onsuccess = () => { yes(ask.result); open.result.close(); }; ask.onerror = () => { no(ask.error); open.result.close(); }; };
});
function setFolder(chosen) {
  folder = chosen;
  $('folder').textContent = folder ? `Save to: ${folder.name}` : 'Choose a folder…';
  $('noFolder').hidden = !folder;
  saveOptions();
}
async function chooseFolder() {
  try {
    setFolder(await showDirectoryPicker({ id: 'videos', mode: 'readwrite', startIn: 'videos' }));
    say('');
  } catch (e) { if (e.name !== 'AbortError') say('Could not use that folder: ' + e.message, true); return; }
  shelf(s => s.put(folder, 'folder')).catch(() => {});
}
// A new click after encoding supplies the gesture needed by save/share pickers.
function saveOptions(){
  $('saveMode').closest('label').hidden=!!folder;
  $('saveHelp').textContent=folder?'':$('saveMode').value==='ask'?
    (window.showSaveFilePicker?'Choose a file location for each finished video.':'Review each video before downloading. For a folder prompt, enable “Ask for each download” in your browser settings.') :
    'Your browser chooses where downloads go.';
}
$('saveMode').onchange=saveOptions;
saveOptions();
function offerVideo(blob,name){
  return new Promise((resolve,reject)=>{
    const d=$('finished'),a=$('downloadVideo'),save=$('saveAs'),share=$('shareVideo'),help=$('readyHelp');
    const file=new File([blob],name,{type:'video/mp4'}),url=URL.createObjectURL(file);
    a.href=url;a.download=name;
    save.hidden=!window.showSaveFilePicker;
    share.hidden=!(navigator.share&&navigator.canShare?.({files:[file]}));
    $('readyName').textContent=name+' · '+(blob.size/1e6).toFixed(1)+' MB';
    help.textContent=(folder?'The selected folder is unavailable. ':'')+(save.hidden?'For a specific location, right-click Download MP4 and choose “Save Link As…” if available.':'Choose where to save this MP4.');
    let busy=false;
    const action=fn=>async()=>{
      if(busy)return;
      busy=true;d.inert=true;
      try{await fn();d.close('saved')}
      catch(e){if(e.name!=='AbortError')help.textContent='Could not save there. Try another location or download the MP4.'}
      finally{busy=false;d.inert=false}
    };
    save.onclick=action(async()=>{
      const handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'MP4 video',accept:{'video/mp4':['.mp4']}}]});
      const stream=await handle.createWritable();await stream.write(blob);await stream.close();
    });
    share.onclick=action(()=>navigator.share({files:[file]}));
    a.onclick=()=>setTimeout(()=>{if(d.open)d.close('saved')},0);
    $('dismissVideo').onclick=()=>d.close('cancel');
    d.oncancel=e=>{if(busy)e.preventDefault()};
    d.onclose=()=>{
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      a.removeAttribute('href');save.onclick=share.onclick=a.onclick=d.oncancel=d.onclose=null;
      if(d.returnValue==='saved')resolve();else reject(new DOMException('Cancelled','AbortError'));
    };
    d.returnValue='';d.showModal();
  });
}
async function saveVideo(blob, name) {
  if (!folder) return $('saveMode').value==='ask'?offerVideo(blob,name+'.mp4'):download(blob,name+'.mp4');
  let free = name + '.mp4';                         // never over an older video
  for (let i = 2; await folder.getFileHandle(free).then(() => true, e => { if (e.name === 'NotFoundError') return false; if (e.name === 'TypeMismatchError') return true; throw e; }); i++) free = `${name} (${i}).mp4`;
  const file = await (await folder.getFileHandle(free, { create: true })).createWritable();
  await file.write(blob);
  await file.close();
}

async function exportVideo() {                     // this theme, or from the menu every ticked one, one after another
  if (exporting) { exporting = 'cancelled'; return; }
  const list = screen === 'themes' ? tickedThemes() : [scene], many = list.length > 1, saved = [];
  let missed = 0;
  if (!list.length) return;
  pause();
  exporting = true;
  document.body.classList.add('exporting');
  const lockedForExport=[...document.querySelectorAll('aside :is(input, select, button), #themes :is(input, button), #play, #restart, #seek, #loop,#inMark,#outMark,#rangeReset')].filter(el=>el.id!=='export'&&!el.disabled);
  for(const el of lockedForExport)el.disabled=true;
  const progress = k => { const all = (saved.length + k) / list.length; $('export').textContent = `Cancel (${Math.round(all * 100)}%)`; $('bar').value = all; };
  progress(0);
  say('');
  const started = performance.now(), took = () => { const s = Math.round((performance.now() - started) / 1000); return s < 90 ? s + ' s' : Math.round(s / 60) + ' min'; };
  try {
    if(folder && await folder.requestPermission({mode:'readwrite'}).catch(()=> 'denied')!=='granted'){
      setFolder(null);$('saveMode').value='ask';saveOptions();
    }
    while (song.ready && song.audio !== await song.ready) await new Promise(r => setTimeout(r, 20));      // sound still being remade
    const width=+$('resolution').value,height=width*16/9,fps=+$('fps').value,bitrate=+$('quality').value*1e6;
    const audio=clipAudio(),duration=audio.duration;
    for (const s of list) {
      if (many) say(`Making ${s.name}, ${saved.length + 1} of ${list.length}.${folder || $('saveMode').value==='ask' ? '' : ' If the browser asks about several downloads, allow it.'}`);
      const blob = await encodeMp4({
        width,height,fps,duration,audio,bitrate,
        draw: (c,t)=>{c.setTransform(width/WIDTH,0,0,height/HEIGHT,0,0);render(c,frameAt(clip.start+t,true),s)}, onProgress: progress, cancelled: () => exporting === 'cancelled',
      });
      try { await saveVideo(blob, `${song.file} - ${s.name.toLowerCase()}`); } catch (e) {      // folder gone or full: the finished video is not lost
        if(!folder||e.name==='AbortError')throw e;
        missed++;
        await offerVideo(blob, `${song.file} - ${s.name.toLowerCase()}.mp4`);
      }
      saved.push(blob.size);
      if(many&&!folder&&$('saveMode').value==='download')await new Promise(r=>setTimeout(r,300));      // browsers drop downloads that start too close together
    }
    const size = (saved.reduce((a, b) => a + b, 0) / 1e6).toFixed(1);
    const where = missed ? ` ${folder.name} could not be used${many ? ` for ${missed} of them` : ''}, so you chose another destination.` : folder ? ` It is in ${folder.name}.` : '';
    say((many ? `Saved ${saved.length} videos, ${size} MB, in ${took()}.` : `Saved ${clock(duration)} of video, ${size} MB, in ${took()}.`) + (many && !missed ? where.replace('It is', 'They are') : where), missed > 0);
  } catch (e) {
    const before = many && saved.length ? ` ${saved.length} of ${list.length} videos were saved.` : '';
    e.name === 'AbortError' ? say('Export cancelled.' + before) : say('Could not make the video: ' + e.message + '.' + before, true);
  }
  exporting = false;
  document.body.classList.remove('exporting');
  for(const el of lockedForExport)el.disabled=false;
  showTicks();
  showStems(); historyButtons(); showStyles($('style').value);
}

// ---------- stems ----------
function showFeel() {                              // only what this MIDI really has
  const notes = (song?.notes || []).filter(n => !n.drum);
  $('feel').hidden = !notes.some(n => n.force); $('slide').hidden = !notes.some(n => n.from !== undefined);
  $('solo').hidden = !song?.midi || !solosOf(song.midi).length;
  $('feelRow').hidden = $('feel').hidden && $('slide').hidden && $('solo').hidden;
  for (const [id, name, on] of [['feel', 'Velocity', feel], ['slide', 'Glides', sliding], ['solo', 'Solos', solos]]) { $(id).textContent = `${name} ${on ? 'on' : 'off'}`; $(id).className = on ? 'on' : 'off'; $(id).setAttribute('aria-pressed', on); }
}

function showStems() {
  const parts = song.midi?.parts || [];
  showFeel();
  $('stems').replaceChildren(...parts.map((part, i) => {
    const input = document.createElement('input');
    input.value = part.name;
    input.maxLength = 24;
    input.setAttribute('aria-label', 'Name of stem ' + (i + 1));
    input.oninput = () => { part.name = input.value.trim() || part.original; replan(); showTargets(); };
    const row = document.createElement('div'), gone = part.hidden && part.muted;
    const onlyOne = !part.hidden && parts.filter(p => !p.hidden).length === 1;      // something has to be in the picture
    const button = (text, label, change, disabled = false) => {
      const el = document.createElement('button');
      el.textContent = text;
      el.setAttribute('aria-label', `${label} ${part.name}`);
      el.disabled = disabled;
      if (disabled) el.title = 'One stem has to stay visible';
      el.onclick = () => changeStem(i, change, el);
      return el;
    };
    const visual = button(part.hidden ? 'Visual off' : 'Visual on', part.hidden ? 'Show' : 'Hide', { hidden: !part.hidden }, onlyOne);
    const sound = button(part.muted ? 'Sound off' : 'Sound on', part.muted ? 'Unmute' : 'Mute', { muted: !part.muted });
    visual.classList.add(part.hidden ? 'off' : 'on');
    sound.classList.add(part.muted ? 'off' : 'on');
    row.className = gone ? 'stem gone' : 'stem';
    const who = document.createElement('div'), color = document.createElement('input');
    who.className = 'who';
    color.type = 'color'; color.dataset.part = i; color.title = 'Colour';
    color.setAttribute('aria-label', 'Colour of ' + part.name);
    color.oninput = () => pickColor(part, color.value);
    who.append(color, input);
    row.append(who, visual, sound, button(gone ? 'Add back' : 'Remove', gone ? 'Add back' : 'Remove', { hidden: !gone, muted: !gone }, onlyOne));
    return row;
  }));
  const changed = parts.some(p => p.name !== p.original);
  $('traces').hidden = song.synth || !parts.some(p => p.muted);
  $('rename').hidden = !!song.midi.heard;                   // parts heard in a recording already have the right names
  $('restore').disabled = !changed;
  showTargets(); showColors();
}

// ---------- colours and styles: the same in every theme ----------
// A colour belongs to a place (busiest stem, second busiest..., drums), so a saved style fits every song.
const inkOf = part => part.drum ? 'drums' : part.tint % 8;
function pickColor(part, color) {
  const next = { ...inks, [inkOf(part)]: color };
  if (!part.drum && song.midi.parts.filter(p => !p.drum).length === 1) Object.assign(next, { 0: color, 1: mix(color, '#ffffff', 0.35), 2: mix(color, '#000000', 0.3) });      // a solo part is drawn as high, middle and low
  recolor(next);
}
function recolor(next) { setInks(next); replan(); showColors(); save(); }
function showColors() {
  if (!song) return;
  const own = scene.looks[lookOf(scene)];
  for (const el of $('stems').querySelectorAll('[type=color]')) { const part = song.midi.parts[el.dataset.part]; el.value = inks[inkOf(part)] ?? (part.drum ? own.DRUMS ?? own.CIRCLE : own.COLORS[part.tint % 8]); }
  $('plain').hidden = !Object.keys(inks).length;
}

let styles = [];                                   // [{ name, inks, looks, mode, shots }]
const styleNow = name => structuredClone({ name, inks, looks: Object.fromEntries(SCENES.map(s => [s.id, lookOf(s)])), mode: camera.mode, shots });
function wearStyle(style) {
  const { inks: colors, looks: worn, mode, shots: sliders } = structuredClone(style);
  for (const s of SCENES) if (worn[s.id]) looks[s.id] = worn[s.id];
  for (const id in shots) Object.assign(shots[id], sliders?.[id]);
  camera.mode = shots[mode] ? mode : 'whole'; Object.assign(camera, shots[camera.mode]);
  recolor(colors); showLook(); showCamera();
}
function showStyles(chosen = '') {
  $('style').replaceChildren(new Option('Saved styles', ''), ...styles.map(s => new Option(s.name, s.name)));
  $('style').value = chosen; $('keptStyles').hidden = !styles.length; $('forget').disabled = !chosen;
}
$('style').onchange = e => { const style = styles.find(s => s.name === e.target.value); if (style) wearStyle(style); $('forget').disabled = !style; };
$('keep').onclick = () => {
  let name = $('styleName').value.trim();
  for (let n = styles.length + 1; !name; n++) if (!styles.some(s => s.name === 'Style ' + n)) name = 'Style ' + n;
  styles = [...styles.filter(s => s.name !== name), styleNow(name)];
  $('styleName').value = '';
  showStyles(name); save(); say(`Saved the style "${name}".`);
};
$('styleName').onkeydown = e => { if (e.key === 'Enter') $('keep').click(); };
$('forget').onclick = () => { styles = styles.filter(s => s.name !== $('style').value); showStyles(); save(); };
$('plain').onclick = () => { recolor({}); showStyles(); };

// A locked category is left alone by Surprise me
const LOCKS = { theme: 'the theme', look: 'light or dark', colors: 'the colours', camera: 'the camera' }, locked = new Set();
const LOCK = open => `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="${open ? 'M8 11V7a4 4 0 0 1 7.700-1.500' : 'M8 11V7a4 4 0 0 1 8 0v4'}"/></svg>`;
function showLocks() {
  for (const el of document.querySelectorAll('.lock')) {
    const id = el.dataset.lock, on = locked.has(id);
    el.innerHTML = LOCK(!on); el.setAttribute('aria-pressed', on);
    el.title = on ? `Locked: Surprise me keeps ${LOCKS[id]}` : `Lock ${LOCKS[id]}, so Surprise me keeps it`;
    el.setAttribute('aria-label', el.title);
  }
}
for (const el of document.querySelectorAll('.lock')) el.onclick = () => { const id = el.dataset.lock; locked.has(id) ? locked.delete(id) : locked.add(id); showLocks(); save(); };

// A random theme, look, shot and set of colours that go together
$('surprise').onclick = () => {
  if (!song || exporting) return;
  if (Object.keys(LOCKS).every(id => locked.has(id))) return say('Everything is locked. Open a lock first.');
  const any = list => list[Math.floor(Math.random() * list.length)], picked = locked.has('theme') ? scene : any(SCENES.filter(s => s !== scene));
  const look = locked.has('look') ? lookOf(picked) : any(['light', 'dark']), base = Math.random() * 360;
  const hues = any([[0, 180, 35, 215, 320, 140, 70, 260], [0, 120, 240, 40, 160, 280, 80, 200], [0, 28, 56, 200, 330, 228, 84, 170], [0, 150, 210, 60, 270, 100, 320, 30]]);
  const paint = (h, s, l) => { const a = s * Math.min(l, 1 - l); return '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join(''); };
  const color = (hue, i) => paint((base + hue) % 360, 0.62 + 0.2 * (i % 2), look === 'light' ? 0.42 + 0.05 * (i % 3) : 0.64 + 0.05 * (i % 3));
  const mode = any(Object.keys(CAMERA_MODES));
  looks[picked.id] = look;
  if (!locked.has('camera')) { camera.mode = mode; Object.assign(camera, shots[mode]); camera.target = 'auto'; }
  if (!locked.has('colors')) setInks({ ...hues.map(color), drums: color(hues[3] + 15, 1) }); replan();
  showCamera(); showStyles();
  if (screen !== 'themes') resume = playing;
  openControls(picked);
};

function showTargets() {
  const parts = shown().midi?.parts || [], chosen = camera.target;
  $('target').replaceChildren(new Option('Busiest stem', 'auto'), ...parts.flatMap((p, i) => p.hidden ? [] : new Option(p.name, i)));
  $('target').value = parts[chosen] && !parts[chosen].hidden ? chosen : 'auto';
  camera.target = $('target').value;
}

// Takes a stem out of the picture (hidden), out of the sound (muted), or both, in every theme.
async function changeStem(i, change, button) {
  const s = song, { parts } = s.midi, part = parts[i], wasMuted = !!part.muted, place = button && [...button.parentNode.children].indexOf(button);
  Object.assign(part, change);
  s.midi = { ...s.midi, notes: s.notes.filter(n => !parts[n.part].hidden) };
  replan();
  showStems();
  drawOverview();
  if (button) $('stems').children[i].children[place].focus({ focusVisible: false });
  if (wasMuted !== !!part.muted) await remix(s);
}

// The sound without the muted stems: MIDI alone is played again without them, a recording has them taken out.
let mixes = 0;
async function remix(s) {
  stopAudition();
  const id = ++mixes, stale = () => song !== s || id !== mixes;      // another song, or another change since
  const all = { ...s.midi, notes: s.notes }, { parts } = all, any = parts.some(p => p.muted);
  const job = s.ready = !any ? Promise.resolve(s.recording)
    : s.synth ? playToBuffer({ ...all, notes: s.notes.filter(n => !parts[n.part].muted) }, s.duration, ctx.sampleRate)
    : unmix(s.recording, all, stale);
  if (any && !s.synth) say('Taking out the sound…');
  const audio = await job;
  if (stale()) return;
  say('');
  const resume = playing;
  pause();
  s.audio = audio;
  song.spectrum=null; replan(); if (screen === 'controls') drawOverview();
  if (resume) play();
}

function renameStems(names) {
  song.midi.parts.forEach((p, i) => { p.name = names[i]; });
  replan();
  showStems();
}

// ---------- whole-song overview behind the seek bar ----------
let overviewOf = [];
function drawOverview() {
  const canvas = $('overview'), c = canvas.getContext('2d');
  fit(canvas);
  const same = [song?.audio, song?.midi, canvas.width, canvas.height];      // switching themes does not change it
  if (same.every((v, i) => v === overviewOf[i]) && overviewOf.length) return;
  overviewOf = same;
  c.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  c.clearRect(0, 0, w, h);
  if (!song || !w) return;
  const data = song.audio.getChannelData(0), perPx = data.length / w;
  c.fillStyle = '#526982';
  for (let x = 0; x < w; x++) {
    let peak = 0;
    const end = Math.min(data.length, (x + 1) * perPx), step = Math.max(1, Math.floor(perPx / 200));
    for (let i = Math.floor(x * perPx); i < end; i += step) peak = Math.max(peak, Math.abs(data[i]));
    c.fillRect(x, h / 2 - peak * h / 2, 1, Math.max(1, peak * h));
  }
  if (!song.midi) return;
  const { notes, low, high } = song.midi;
  c.fillStyle = '#a0caff';
  for (const n of notes) c.fillRect(n.start / song.duration * w, (high - n.pitch) / (high - low) * (h - 2), Math.max(1, (n.end - n.start) / song.duration * w - 1), 2);
}

// ---------- controls ----------
let scrubbing = false;

function say(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

$('play').onclick = () => playing ? pause() : play();
$('back').onclick = $('home').onclick = goBack;
$('theme').onclick = () => openThemes();
for (const id of ['light', 'dark']) $(id).onclick = () => { for (const s of screen === 'themes' ? SCENES : [scene]) looks[s.id] = id; showLook(); save(); };
$('shuffle').onclick = () => {                      // half light, half dark, and never the same twice in a row
  const now = () => SCENES.map(lookOf).join(), before = now();
  do {
    const order = [...SCENES];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    order.forEach((s, i) => { looks[s.id] = i < order.length / 2 ? 'light' : 'dark'; });
  } while (now() === before);
  showLook(); save();
};
$('pick').onclick = () => $('file').click();
$('file').onchange = e => { loadFiles(e.target.files); e.target.value = ''; };
$('seek').oninput = e => { scrubbing = true; if (!playing) position = clamp(+e.target.value,clip.start,clip.end); };
$('seek').onchange = e => { scrubbing = false; seek(+e.target.value); };
$('restart').onclick=()=>{if(!exporting)seek(clip.start)};
let lastVolume=0.8;
function updateVolume(){
  const v=+$('volume').value;
  if(v)lastVolume=v;
  master.gain.value=v*v;
  $('mute').setAttribute('aria-pressed',!v);
  $('mute').title=v?'Mute preview':'Unmute preview';
  $('mute').setAttribute('aria-label',$('mute').title);
  $('volume').title='Preview volume '+Math.round(v*100)+'%';
}
$('volume').oninput=()=>{updateVolume();save()};
$('mute').onclick=()=>{$('volume').value=+$('volume').value?0:lastVolume;updateVolume();save()};
for (const id of ['title', 'credit', 'bpm', 'key']) $(id).oninput = e => { if (song) song.info[id] = e.target.value.trim(); if (id === 'credit') save(); };
$('detect').onclick=async()=>{await detect();recordEdit($('detect'))};
$('feel').onclick = () => { feel = !feel; showFeel(); replan(); save(); };
$('slide').onclick = () => { sliding = !sliding; showFeel(); replan(); save(); };
$('solo').onclick = () => { solos = !solos; showFeel(); save(); };
function showKind() {
  $('modeHelp').textContent=freq?'The mix drives the picture, from bass to highs.':hybrid?'Notes with movement driven by the recording.':'Each note triggers an object in the scene.';
  $('response').hidden=!(freq||hybrid);
  document.body.classList.toggle('frequency',freq);
  for (const [id, on] of [['asNotes', !freq&&!hybrid], ['asFreq', freq], ['hybrid',hybrid]]) { $(id).className = on ? 'on' : 'off'; $(id).setAttribute('aria-pressed', on); }
  $('words').textContent = bare ? 'Text hidden' : 'Text shown'; $('words').className = bare ? 'off wide' : 'on wide'; $('words').setAttribute('aria-pressed', !bare);
}
for (const id of ['asNotes','asFreq','hybrid']) $(id).onclick = () => { freq = id === 'asFreq'; hybrid=id==='hybrid'; camera.target = 'auto'; replan(); showKind(); if (song) showTargets(); save(); };
$('words').onclick = () => { bare = !bare; replan(); showKind(); save(); };
$('rename').onclick = () => renameStems(guessStems({ ...song.midi, notes: song.notes }));
$('restore').onclick = () => renameStems(song.midi.parts.map(p => p.original));
$('export').onclick = ()=>exporting?exportVideo():exportDialog();
if (window.showDirectoryPicker) {
  $('saveTo').hidden = false;
  $('folder').onclick = chooseFolder;
  $('noFolder').onclick = () => { setFolder(null); shelf(s => s.delete('folder')).catch(() => {}); };
  setFolder(null);
  shelf(s => s.get('folder')).then(kept => { if (kept && !folder) setFolder(kept); }).catch(() => {});
}
for (const [id, name] of Object.entries(CAMERA_MODES)) $('mode').add(new Option(name, id));
$('mode').onchange = e => { camera.mode = e.target.value; Object.assign(camera, shots[camera.mode]); showCamera(); save(); };
$('target').onchange = e => { camera.target = e.target.value; };
for (const id of ['closeness', 'speed', 'punch', 'sway']) $(id).oninput = e => { shots[camera.mode][id] = camera[id] = +e.target.value; if (id === 'speed') showSpeed(); save(); };
function showSpeed() { $('speedValue').textContent = Math.round(camera.speed * 100) + '%'; }

function showCamera() {
  for (const id of ['mode', 'closeness', 'speed', 'punch', 'sway']) $(id).value = camera[id];
  showSpeed();
  $('targetRow').hidden = camera.mode !== 'close';
  $('closenessRow').hidden = camera.mode === 'whole';
}

// Settings are remembered between visits
function save() {
  try { localStorage.setItem('settings2', JSON.stringify({ theme: scene.id, looks, mode: camera.mode, shots, volume: $('volume').value, credit: $('credit').value, inks, styles, feel, sliding, solos, freq, hybrid,response,bare, locked: [...locked], unticked: [...unticked] })); } catch {}
}
try {
  const kept = JSON.parse(localStorage.getItem('settings2'));
  if (kept) {
    for (const id in shots) Object.assign(shots[id], kept.shots[id]);
    if (shots[kept.mode]) camera.mode = kept.mode;
    Object.assign(camera, shots[camera.mode]);
    scene = SCENES.find(s => s.id === kept.theme) || scene;
    Object.assign(looks, kept.looks);
    $('volume').value = kept.volume; $('credit').value = kept.credit;
    setInks(kept.inks); styles = kept.styles || []; feel = kept.feel !== false; sliding = kept.sliding !== false; solos = kept.solos !== false; freq = !!kept.freq;hybrid=!!kept.hybrid;Object.assign(response,kept.response); bare = !!kept.bare;
    for (const id of kept.locked || []) if (LOCKS[id]) locked.add(id);
    for (const id of kept.unticked || []) if (SCENES.some(s => s.id === id)) unticked.add(id);
  }
} catch {}
addEventListener('keydown', e => {
  if (screen !== 'controls'||exporting||$('output').open) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input:not([type=range], [type=checkbox])')) return;
  if (e.code === 'Space' && !e.target.closest('button, select, [type=checkbox]')) { e.preventDefault(); playing ? pause() : play(); }
  if (e.target.matches('input, select')) return;                   // sliders use the arrows themselves
  if (e.code === 'ArrowLeft') seek(now() - 1);
  if (e.code === 'ArrowRight') seek(now() + 1);
});
// A mouse click should not leave focus on a control, or Space would press it again.
addEventListener('click', e => { if (e.detail) e.target.closest('button, input:is([type=range], [type=checkbox])')?.blur(); });

let dragDepth = 0;
const dragging = on => document.body.classList.toggle('dragging', on);
addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; dragging(true); });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; dragging(false); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  dragDepth = 0; dragging(false);
  loadFiles(e.dataTransfer.files);
});
addEventListener('resize', drawOverview);
addEventListener('beforeunload', e => { if (exporting) e.preventDefault(); });

updateVolume();
showCamera(); showStyles(); showLocks(); showKind();
tick();
