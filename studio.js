// The studio owns interaction and export settings. No frame depends on UI time.
const categories={};
for(const scene of SCENES)(categories[scene.category]??=[]).push(scene.id);
for(const label of ['All',...Object.keys(categories),'Favourites']){
  const button=document.createElement('button');button.textContent=label;$('categories').append(button);
}
$('batch').onclick=()=>{
  const on=document.body.classList.toggle('batch');
  $('batch').textContent=on?'Done':'Batch export';
  $('batch').setAttribute('aria-pressed',on);
};
const favourites=new Set();
try{for(const id of JSON.parse(localStorage.stemStars||'[]'))favourites.add(id)}catch{}
let category='All';
function filterCards(){
  const cards=[...$('boxes').children];
  cards.forEach((card,i)=>{
    const {id,name}=SCENES[i];
    let fav=card.querySelector('.fav');
    if(!fav){
      fav=document.createElement('button');fav.className='fav';
      fav.setAttribute('aria-label','Favourite '+name);
      fav.onclick=()=>{
        if(favourites.has(id))favourites.delete(id);else favourites.add(id);
        try{localStorage.stemStars=JSON.stringify([...favourites])}catch{}
        filterCards();
      };
      card.append(fav);
    }
    fav.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 15 8.6 22 9.5 17 14.5 18.2 21.5 12 18.2 5.8 21.5 7 14.5 2 9.5 9 8.6Z"/></svg>';fav.setAttribute('aria-pressed',favourites.has(id));
    card.hidden=category==='Favourites'?!favourites.has(id):category!=='All'&&!categories[category].includes(id);
  });
  if(previewCard?.hidden)updatePreview(null);
  $('boxes').dataset.empty=cards.every(c=>c.hidden);
  for(const b of $('categories').children)b.classList.toggle('on',b.textContent===category);
}
for(const button of $('categories').children)button.onclick=()=>{category=button.textContent;filterCards()};
for(const h of document.querySelectorAll('aside h2')){
  const section=h.closest('section'),button=document.createElement('button');
  button.className='disclosure';button.textContent=h.textContent;
  const show=on=>{section.classList.toggle('closed',!on);button.setAttribute('aria-expanded',on)};
  button.onclick=()=>show(section.classList.contains('closed'));
  show(!['Style','Text','Camera'].includes(h.textContent));h.replaceChildren(button);
}
const settings={sensitivity:['Sensitivity',.3,2.5,.05,'×'],attack:['Attack',1,95,1,'ms'],decay:['Decay',45,550,5,'ms'],smoothing:['Smoothing',0,170,5,'ms']};
function responsePanel(){
  $('response').replaceChildren();
  const tip=document.createElement('p');tip.className='tip';
  tip.textContent='Frequencies follows the audible mix. Use Sound to remove a part. Visual switches apply to Notes and Hybrid.';
  $('response').append(tip);
  for(const [key,[name,min,max,step,unit]] of Object.entries(settings)){
    const row=document.createElement('label'),range=document.createElement('input'),out=document.createElement('output');
    row.className='row';row.innerHTML='<span>'+name+'</span>';
    Object.assign(range,{type:'range',min,max,step,value:response[key],id:key});
    range.oninput=()=>out.value=range.value+unit;
    range.onchange=()=>{response[key]=+range.value;song.spectrum=null;replan();showTargets();save()};
    range.oninput();row.append(range,out);$('response').append(row);
  }
}
responsePanel();

// In and out points are rounded to the source sample grid. Both the encoder and transport use them.
function rangeUI(){
  for(const [id,value] of [['inMark',clip.start],['outMark',clip.end]]){
    $(id).max=song.duration;$(id).value=value;$(id).setAttribute('aria-valuetext',clock(value));
    $('timeline').style.setProperty(id==='inMark'?'--left':'--right',100*value/song.duration+'%');
  }
  $('rangeReset').hidden=clip.start===0&&clip.end===song.audio.duration;
  $('region').textContent=$('rangeReset').hidden?'':clock(clip.start)+' – '+clock(clip.end);
}
function resetRange(){clip.start=0;clip.end=song.audio.duration;rangeUI()}
let resumeMark=false;
for(const id of ['inMark','outMark']){
  $(id).oninput=()=>{
    if(exporting)return;
    resumeMark ||= playing;pause();
    const rate=song.audio.sampleRate,point=Math.round(+$(id).value*rate)/rate,gap=Math.min(song.audio.duration,.25);
    if(id==='inMark')clip.start=clamp(point,0,clip.end-gap);
    else clip.end=clamp(point,clip.start+gap,song.audio.duration);
    position=id==='inMark'?clip.start:Math.max(clip.start,clip.end-.06);
    rangeUI();
  };
  $(id).onchange=()=>{position=clip.start;if(resumeMark)play();resumeMark=false};
}
$('rangeReset').onclick=()=>{const was=playing;pause();resetRange();if(was)play()};
function clipAudio(){
  const a=song.audio,r=a.sampleRate,i=Math.round(clip.start*r),end=Math.round(clip.end*r);
  if(!i&&end===a.length)return a;
  const out=ctx.createBuffer(a.numberOfChannels,end-i,r);
  for(let ch=0;ch<a.numberOfChannels;ch++)out.copyToChannel(a.getChannelData(ch).subarray(i,end),ch);
  return out;
}
function exportDialog(){
  updatePreview(null);
  const d=$('output'),count=screen==='themes'?tickedThemes().length:1;
  const duration=clip.end-clip.start;
  $('summary').textContent=(screen==='themes'?count+' selected themes':scene.name)+' · '+clock(duration)+(count>1?' each':'')+'\n'+($('promo').checked?'Promotional outro included':'No promotional outro');
  const estimate=()=>$('estimate').textContent='About '+(count*duration*(+$('quality').value+.192)/8).toFixed(1)+' MB total · H.264 + AAC';
  $('quality').onchange=estimate;estimate();
  d.returnValue='';d.showModal();
}
$('output').onclose=()=>{if($('output').returnValue==='render')exportVideo()};
$('full').onclick=async()=>{
  if(screen!=='controls'||exporting)return;
  try{if(document.fullscreenElement)await document.exitFullscreen();else await stage.requestFullscreen()}
  catch{say('Fullscreen is unavailable in this browser.',true)}
};
stage.ondblclick=()=>$('full').click();
stage.onclick=e=>{if(e.detail===1&&document.fullscreenElement&&!exporting)playing?pause():play()};

// One reusable end card for all themes. The seam fade still takes the last fraction of a second.
let endCard;
function drawPromo(g,f,s){
  const length=Math.min(2.5,(clip.end-clip.start)*.35);
  const u=(f.t-clip.end+length)/length;
  if(u<=0)return;
  endCard??=painted(WIDTH,HEIGHT,c=>{
    const wash=c.createLinearGradient(0,0,WIDTH,HEIGHT);
    wash.addColorStop(0,'#263b53');wash.addColorStop(.55,'#192330');wash.addColorStop(1,'#141b29');
    c.fillStyle=wash;c.fillRect(0,0,WIDTH,HEIGHT);
    c.save();c.translate(451,648);c.scale(178/512,178/512);
    c.fillStyle='#f4f6f4';c.beginPath();c.roundRect(0,0,512,512,104);c.fill();
    c.lineCap=c.lineJoin='round';
    for(const [path,col] of [['M136 400V232l112-112','#d9322e'],['M376 112v168L264 392','#1f5fb8']]){
      c.strokeStyle=col;c.lineWidth=34;c.stroke(new Path2D(path));
    }
    for(const [x,y,col] of [[136,392],[248,120],[264,392],[376,120],[136,240,'#d9322e'],[376,272,'#1f5fb8']]){
      c.fillStyle=col||'#fff';c.strokeStyle='#1b2430';c.lineWidth=16;c.beginPath();c.arc(x,y,col?50:36,0,7);c.fill();c.stroke();
    }
    c.restore();c.textAlign='center';
    function line(text,y,font,col='#e5ebf1'){
      c.fillStyle=col;c.font=font;c.fillText(text,540,y,684);
    }
    line('Visuals made with',914,'500 43px "Segoe UI"','#b7c8db');
    line('Stemscape',1040,'132px "Berlin Sans FB", "Gill Sans MT", sans-serif');
    line('by prodbywoodstock',1118,'600 43px "Segoe UI"','#b7c8db');
    line('Free & open source  ·  Link in bio',1240,'600 43px "Segoe UI"','#90bcff');
  });
  const enter=easeInOut(clamp(u/.215,0,1));
  g.save();g.globalAlpha=enter;
  g.translate(540,960);g.scale(1.065-.065*enter,1.065-.065*enter);
  g.drawImage(endCard,-540,-960);g.restore();
}

// History stores edits only. Audio buffers, caches, navigation and playback never enter it.
let past=[],future=[],lastEdit='',lastControl=null,editTime=0;
function snapshot(){
  return JSON.stringify({scene:scene.id,looks,camera,shots,inks,styles,feel,sliding,solos,freq,hybrid,response,bare,
    locked:[...locked],unticked:[...unticked],info:song.info,clip,promo:$('promo').checked,
    stems:song.midi.parts.map(p=>[p.name,!!p.hidden,!!p.muted])});
}
function historyButtons(){
  $('undo').disabled=!past.length;$('redo').disabled=!future.length;
  $('full').hidden=screen!=='controls';$('activeTheme').textContent=screen==='controls'?scene.name:'All themes';
}
function resetHistory(){past=[];future=[];lastControl=null;lastEdit=snapshot();historyButtons()}
function recordEdit(el){
  if(!song||exporting||!lastEdit)return;
  const next=snapshot();
  if(next!==lastEdit){
    const time=performance.now();
    if(el!==lastControl||time-editTime>650||!el?.matches('input:not([type=checkbox])'))past.push(lastEdit);
    if(past.length>80)past.shift();
    editTime=time;lastControl=el;future=[];lastEdit=next;
  }
  historyButtons();
}
function travel(redo){
  const src=redo?future:past;if(!song||exporting||!src.length)return;
  (redo?past:future).push(lastEdit);
  const q=JSON.parse(src.pop()),was=playing;pause();
  scene=SCENES.find(s=>s.id===q.scene)||scene;Object.assign(camera,q.camera);Object.assign(shots,q.shots);
  for(const id in looks)delete looks[id];Object.assign(looks,q.looks);
  setInks(q.inks);({styles,feel,sliding,solos,freq,hybrid,bare}=q);
  Object.assign(response,q.response);song.spectrum=null;
  locked.clear();unticked.clear();q.locked.forEach(k=>locked.add(k));q.unticked.forEach(k=>unticked.add(k));
  for(const [k,v] of Object.entries(q.info))$(k).value=v;
  song.info=q.info;Object.assign(clip,q.clip);position=clamp(position,clip.start,clip.end);
  $('promo').checked=q.promo;rangeUI();
  let changed=false;
  q.stems.forEach(([name,hidden,muted],i)=>{
    const p=song.midi.parts[i];changed ||= muted!==!!p.muted;Object.assign(p,{name,hidden,muted});
  });
  song.midi={...song.midi,notes:song.notes.filter(n=>!song.midi.parts[n.part].hidden)};
  replan();responsePanel();showStyles();showLocks();showKind();showCamera();
  if(screen==='themes'){const playAfter=resume;openThemes();resume=playAfter}
  else{showLook();showStems();drawOverview()}
  if(changed)remix(song);if(was)play();
  lastControl=null;lastEdit=snapshot();historyButtons();save();
}
$('undo').onclick=()=>travel(false);$('redo').onclick=()=>travel(true);
for(const type of ['click','input','change'])document.addEventListener(type,e=>{
  if(!song||!e.target.closest('aside,#themes,footer')||e.target.closest('#undo,#redo'))return;
  const el=e.target;setTimeout(()=>recordEdit(el),0);
},true);
addEventListener('keydown',e=>{
  if(!song||exporting||$('output').open||screen==='drop')return;
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();travel(e.altKey||e.shiftKey);return}
  if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.code==='KeyF'&&!e.target.matches('input,select'))$('full').click();
});


// Interface preference stays separate from scene colours, project history and video export.
function setInterface(dark){
  const button=$('interfaceMode');
  document.body.classList.toggle('nightUI',dark);
  button.setAttribute('aria-pressed',String(dark));
  button.title=dark?'Switch interface to light':'Switch interface to dark';
  button.innerHTML=(dark?MOON:SUN)+'<span>'+(dark?'Dark':'Light')+'</span>';
}
let darkUI=false;
try{darkUI=localStorage.getItem('stemscape-interface')==='dark'}catch{}
setInterface(darkUI);
$('interfaceMode').onclick=()=>{
  darkUI=!darkUI;setInterface(darkUI);
  try{localStorage.setItem('stemscape-interface',darkUI?'dark':'light')}catch{}
};
