// Shared time, projection and drawing tools for the technical instruments.
// Artwork uses a 1080 x 1320 work surface centred in the available view.
// Each channel has one address per pitch, drum kind or vocal input.
// A stroke leaves the address at start and registers in the history at arrival.
function technicalScene({id, name, starts, looks, font, delay, layout, paint, base}) {
  function prepare(song, w, h, look) {
    const { midi, duration } = song, palette = tinted(looks[look]);
    const { lines, voice, drums } = toLines(midi);
    const keys = lines.map(l => ({
      name:l.name, opens:l.notes[0].start, color:palette.COLORS[l.tint], board:boardOf(l.notes)
    })).concat(extraKeys(midi, voice, drums, palette.COLORS, palette.DRUMS));
    const head = headerSize(keys.length), view = viewOf(head,w,h);
    const channels = lines.map(l => ({...l, color:palette.COLORS[l.tint], kind:'pitch'}));
    if (voice) channels.push({...voice, kind:'voice', color:palette.COLORS[voice.tint],
      notes:voice.hits.map(hit => ({...hit, start:hit.t}))});
    if (drums.length) channels.unshift({notes:drums, name:'Drums', part:'drums', kind:'drum', color:palette.DRUMS});
    const events = [], spots = [];
    const barPos = t => {
      const {bar,phase} = barAt(midi.bars,t);
      return bar+phase;
    };
    const total = Math.max(.001,barPos(duration));
    const m = {channels, keys, voice, events, spots, palette, head, view, barPos, total,
      duration, delay, bars:midi.bars, beats:beatsOf(midi), offset:view.h/2-660};
    const drumsByPitch = ['Kick','Snare','Hat'];
    const rank = (l,n) => l.kind==='pitch' ? n.pitch :
      l.kind==='voice' ? 140 : -4+drumsByPitch.indexOf(drumName(n));
    for (const [i,l] of channels.entries()) {
      l.i = i;
      const pitches = [...new Set(l.notes.map(n=>rank(l,n)))].sort((a,b)=>a-b);
      l.at = new Map(pitches.map((p,k)=>[p,k]));
      l.spots = pitches.map((pitch,k) => {
        const name = l.kind==='pitch' ? noteName({pitch}) : l.kind==='voice' ? 'VOX' : drumsByPitch[pitch+4];
        return {pitch, name, k, line:l, visits:[], fraction:pitches.length===1 ? .5 :
          .64*k/(pitches.length-1)+.36*(pitch-pitches[0])/(pitches.at(-1)-pitches[0])};
      });
      l.events = l.notes.map((n,j) => {
        const p = l.spots[l.at.get(rank(l,n))];
        const e = {n, j, p, line:l, start:n.start, end:n.end,
          arrival:n.start+Math.min(delay,Math.max(0,duration-n.start)*.45),
          pos:barPos(n.start), stop:barPos(n.end)};
        p.visits.push(e);
        return e;
      });
      l.opens = l.events[0].start;
      for (const e of l.events) events.push(e);
      spots.push(...l.spots);
    }
    events.sort((a,b)=>a.start-b.start);
    spots.sort((a,b)=>b.pitch-a.pitch || a.line.i-b.line.i);
    spots.forEach((p,i)=>{ p.row=i; p.opens=p.visits[0].start; });
    // Follow the same events at three scales: a local view, a travelling
    // impulse, and a whole-song record. Limit long records to print resolution.
    for(const l of channels){
      let tail=-Infinity;
      for(const e of l.events){
        e.through=tail=Math.max(tail,e.stop);
        e.p.label=l.kind==='pitch'&&!asHz ? e.p.name+(Math.floor(e.p.pitch/12)-1) : e.p.name;
      }
    }
    layout(m,song);
    // Keep an entire instrument readable while leaning toward the playing mechanism.
    const targets = channels.map(l=>{
      const spot = n=>l.spots[l.at.get(rank(l,n))];
      const groups = onsets(l.notes).map(notes=>{
        const mean = axis=>notes.reduce((s,n)=>s+spot(n)[axis],0)/notes.length;
        return {t:notes[0].start,x:mean('x'),y:mean('y')};
      });
      return {part:l.part, notes:l.notes,
        position:n=>[lerp(540,spot(n).x,.15),m.offset+lerp(660,spot(n).y,.31)],
        at:t=>{
          const a=groups[countUntil(groups,t,'t')-1];
          return a ? [lerp(540,a.x,.30),m.offset+lerp(660,a.y,.51)] : null;
        }};
    });
    const grow = [{t:0,box:[96,m.offset+75,984,m.offset+1245]},
      ...channels.map(l=>({t:l.opens,box:[30,m.offset+10,1050,m.offset+1310]}))];
    m.camera=planCamera({view,top:m.offset+10,grow,targets,bars:midi.bars,duration,
      home:[540,view.h/2,.9],maxScale:1.55});
    if(base) m.base = painted(1080,1320,g=>base(instrumentTools(g,m)));
    return m;
  }

  function draw(g,w,h,f,m) {
    const {t}=f, {view,palette,offset}=m;
    // Close has a shorter focal range on a fixed instrument. Preserve the controls
    // and shared shot path while leaving adjacent channels visible.
    const shot=f.camera.mode==='close' ? {...f.camera,closeness:(f.camera.closeness??.5)*.30} : f.camera;
    const cam=cameraAt(m.camera,shot,t,m.beats);
    g.fillStyle=palette.PAPER;
    g.fillRect(0,0,w,h);
    g.save();
    g.translate(view.x+view.w/2,view.y+view.h/2);
    g.rotate(cam.turn);
    g.scale(cam.zoom,cam.zoom);
    g.translate(-cam.x,offset-cam.y);
    if(m.base) g.drawImage(m.base,0,0);
    const tools=instrumentTools(g,m);
    const energy=new Map(m.channels.map(l=>[l,clamp(l.kind==='voice' ? l.level(t) : (l.energy?.(t) || 0),0,1)]));
    const voices=m.voice ? voiceBars(f,m.voice,14) : [];
    function state(p) {
      const i=countUntil(p.visits,t,'start'), e=p.visits[i-1];
      if(!e) return {count:0,hit:0,power:0,held:false};
      const age=t-e.start, held=t<e.end;
      const hit=Math.exp(-12*age);
      const sustain=p.line.kind==='drum' ? hit : Math.exp(-13*Math.max(0,t-e.end));
      const presence=p.line.stage ? p.line.stage(t) : 1;
      const power=clamp((.50*sustain+.60*hit)*weight(e.n)+(.13*presence+.35*energy.get(p.line))*sustain,0,1);
      return {e,count:i,hit,power,held};
    }
    const arrived=countUntil(m.events,t,'arrival'), played=countUntil(m.events,t,'start');
    const moving=m.events.slice(arrived,played);
    const flight=e=>clamp((t-e.start)/Math.max(.0001,e.arrival-e.start),0,1);
    const recent=m.events[arrived-1];
    const flash=recent ? Math.exp(-14*(t-recent.arrival)) : 0;
    // Prefix maximum keeps tied notes crossing the left edge in view.
    const windowOf=(l,lo,hi)=>l.events.slice(countUntil(l.events,lo,'through'),countUntil(l.events,hi,'pos'));
    const drawChannel=fn=>{
      for(const l of m.channels) {
        g.save();
        g.globalAlpha*=beside(l.part);
        fn(l);
        g.restore();
      }
    };
    paint({...tools,f,t,cam,state,moving,flight,flash,arrived,played,voices,drawChannel,windowOf,
      now:m.barPos(t),energy:l=>energy.get(l)});
    for(const l of m.channels) if(l.kind==='pitch') drawScoreGlides(g,l,t);
    g.restore();
    drawHeader(g,w,f,{...m.head, keys:m.keys, ink:palette.INK,quiet:palette.QUIET,paper:palette.PAPER,font,
      type:{title:'700 65px '+font, note:'700 34px '+font,name:'500 27px '+font}});
  }
  SCENES.push({id,name,category:'Technical',starts,looks,prepare,draw});
}

function instrumentTools(g,m) {
  const tau=Math.PI*2;
  g.lineJoin='round';
  g.lineCap='round';
  g.textBaseline='middle';
  function rect(x,y,w,h,fill,r=0,stroke,width=1) {
    if(!stroke&&!r) { g.fillStyle=fill;g.fillRect(x,y,w,h);return; }
    g.beginPath(); g.roundRect(x,y,w,h,r);
    if(fill){g.fillStyle=fill;g.fill();}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke();}
  }
  function oval(x,y,r,fill,stroke,width=1,ry=r) {
    g.beginPath();g.ellipse(x,y,r,ry,0,0,tau);
    if(fill){g.fillStyle=fill;g.fill();}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke();}
  }
  function path(points,color,width=0,closed=false) {
    g.beginPath();
    for(const [x,y] of points)g.lineTo(x,y);
    if(closed)g.closePath();
    if(width){g.strokeStyle=color;g.lineWidth=width;g.stroke();}
    else{g.fillStyle=color;g.fill();}
  }
  function text(value,x,y,size,color,limit,face='Consolas, monospace',align='center',style='bold') {
    let str=String(value);
    if(!str||limit<7)return;
    g.font=style+' '+size+'px '+face;
    const width=g.measureText(str).width;
    if(width>limit){
      const adjusted=Math.max(Math.min(size,13),size*limit/width);
      g.font=style+' '+adjusted+'px '+face;
      str=fitText(g,str,limit);
    }
    g.fillStyle=color;
    g.textAlign=align;
    g.fillText(str,x,y,limit);
  }
  function local(x,y,angle,fn) {
    g.save();g.translate(x,y);g.rotate(angle);fn();g.restore();
  }
  function clipRect(x,y,w,h,fn) {
    g.save();g.beginPath();g.rect(x,y,w,h);g.clip();fn();g.restore();
  }
  return {g,m,c:m.palette,tau,rect,oval,path,text,local,clipRect};
}

// Truthful readouts shared by the instruments. Positions are in bars from the
// song clock (16 sixteenths a bar), lengths are written as note values.
function techAt(pos) {
  const s=Math.max(0,Math.floor(pos*16+1e-6));
  return String(Math.floor(s/16)+1).padStart(2,'0')+'.'+(Math.floor(s%16/4)+1)+'.'+(s%4+1);
}
function techLength(e) {
  const s=(e.stop-e.pos)*16, q=Math.max(1,Math.round(s));
  const gcd=(a,b)=>b?gcd(b,a%b):a, d=gcd(q,16);
  return (Math.abs(s-q)>.2?'≈':'')+(q%16===0?String(q/16):(q/d)+'/'+(16/d));
}
function techVel(e) { return clamp(Math.round((e.n.vel??.7)*127),0,127); }
// The events of the newest attack, across every stem.
function techGroup(m,played) {
  const last=m.events[played-1];
  if(!last)return [];
  const out=[];
  for(let i=played-1;i>=0&&m.events[i].start>=last.start-.03;i--)out.push(m.events[i]);
  return out.sort((a,b)=>b.p.pitch-a.p.pitch);
}
// The real mix as a bounded peak envelope.
function techEnvelope(audio,bins=256) {
  if(!audio)return Array(bins).fill(0);
  const pcm=audio.getChannelData(0);
  return Array.from({length:bins},(_,i)=>{
    const a=Math.floor(i*pcm.length/bins), b=Math.floor((i+1)*pcm.length/bins);
    let peak=0;
    for(let j=a;j<b;j+=Math.max(1,Math.floor((b-a)/1024)))peak=Math.max(peak,Math.abs(pcm[j]));
    return Math.min(1,peak);
  });
}
function techShape(g,kind,x,y,r,color) {
  g.fillStyle=g.strokeStyle=color;
  g.beginPath();
  if(kind==='Kick'){g.arc(x,y,r,0,7);g.fill();}
  else if(kind==='Snare'){g.moveTo(x,y-r);g.lineTo(x+r,y+r*.8);g.lineTo(x-r,y+r*.8);g.closePath();g.fill();}
  else{g.lineWidth=Math.max(2,r*.4);g.moveTo(x-r,y);g.lineTo(x+r,y);g.moveTo(x,y-r);g.lineTo(x,y+r);g.stroke();}
}
