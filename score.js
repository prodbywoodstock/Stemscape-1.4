// A score is planned once. Every event retains the source note and its own landing time.
// Painters choose physical targets; no random calls or simulation state survive a seek.
function scoreScene(id,name,category,starts,palettes,font,layout,paint){
  const palette=spec=>{
    const [PAPER,INK,DRUMS,...COLORS]=spec.split(' ').map(s=>'#'+s);
    return {PAPER,INK,DRUMS,COLORS,QUIET:mix(PAPER,INK,.74)};
  };
  const looks={light:palette(palettes[0]),dark:palette(palettes[1])};
  function prepare(song,w,h,look){
    const {midi,duration}=song,{COLORS,DRUMS}=tinted(looks[look]);
    const {lines:stems,drums,voice}=toLines(midi);
    const head=headerSize(stems.length+!!voice+!!drums.length),view=viewOf(head,w,h);
    const lines=stems.map((l,i)=>{
      const line={...spreadPitches(l,stems,{high:213,low:1080}),i,color:COLORS[l.tint],opens:l.notes[0].start,board:boardOf(l.notes)};
      line.x=540+(i-(stems.length-1)/2)*Math.min(290,940/stems.length);
      line.spots=spotsOf(line).map(p=>({...p,x:line.x,line}));
      line.events=line.notes.map((n,j)=>({n,j,line,t:n.start,end:n.end,span:n.end-n.start,spot:line.spots[line.at.get(n.pitch)],name:noteName(n)}));
      // Separate overlapping notes into independent moving objects, including unisons.
      line.voices=[];
      for(const ev of line.events){
        let track=line.voices.find(v=>v.at(-1).end<=ev.t+.002);
        if(!track){track=[];line.voices.push(track)}
        ev.slot=line.voices.indexOf(track);ev.prev=track.at(-1);
        if(ev.prev)ev.prev.next=ev;
        track.push(ev);
      }
      return line;
    });
    const m={head,view,lines,voice,kit:drumKit(drums),beats:beatsOf(midi),bars:midi.bars,duration,
      keys:[...lines,...extraKeys(midi,voice,drums,COLORS,DRUMS)],step:clamp(barAt(midi.bars,0).length/4,.24,.92)};
    layout(m);
    const offset=view.h/2-680;
    const grow=[{t:0,box:[230,320+offset,850,1020+offset]}];
    for(const l of lines)for(const p of l.spots){const [a,b,c,d]=p.box||[p.x-84,p.y-90,p.x+84,p.y+90];grow.push({t:p.opens,box:[a,b+offset,c,d+offset]})}      // a part can say how big it really is
    const routes=rideAlong(lines,p=>[p.x,p.y+offset]);
    lines.forEach((l,i)=>{
      if(!l.spots[0]?.place)return;
      routes[i].at=t=>{
        const ev=l.events[countUntil(l.events,t,'t')-1];
        if(!ev)return null;
        const [x,y]=ev.spot.place(t);
        return [x,y+offset];
      };
    });
    routes.forEach((route,i)=>{
      const l=lines[i];
      route.position=(n,t)=>{const p=l.spots[l.at.get(n.pitch)],xy=p.place?.(t)??[p.x,p.y];return [xy[0],xy[1]+offset]};
    });
    m.camera=planCamera({view,top:m.top===undefined?undefined:m.top+offset,bars:midi.bars,duration,home:[540,view.h/2,1],grow,
      targets:[...routes,...stayPut(voice,540,1210+offset)]});
    return m;
  }
  function draw(g,w,h,f,m){
    const {t}=f,{view,lines}=m,{PAPER:bg,INK:ink,QUIET,DRUMS:accent,COLORS}=tinted(looks[f.look]);
    const cam=cameraAt(m.camera,f.camera,t,m.beats);
    const beat=m.kit.map(k=>({...k,v:struck(k.hits,t)})),drum=Math.max(0,...beat.map(b=>b.v));
    const voice=m.voice?voiceBars(f,m.voice,22):[],vc=m.voice?COLORS[m.voice.tint]:ink;
    const band=i=>f.signal?.[i]?.level||0;
    const low=Math.max(band(0),band(1)),high=Math.max(band(4),band(5)),mid=(band(2)+band(3))/2;
    const {sin,cos}=Math,tau=Math.PI*2;
    const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
    function shape(points,color,width=0,close=false){
      g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(close)g.closePath();
      if(width){g.lineWidth=width;g.strokeStyle=color;g.stroke()}else{g.fillStyle=color;g.fill()}
    }
    function box(x,y,w,h,c,r=0){g.fillStyle=c;if(!r)g.fillRect(x,y,w,h);else{g.beginPath();g.roundRect(x,y,w,h,r);g.fill()}}
    function dot(x,y,r,c,width=0,ry=r){
      g.beginPath();g.ellipse(x,y,Math.max(0,r),Math.max(0,ry),0,0,tau);
      if(width){g.strokeStyle=c;g.lineWidth=width;g.stroke()}else{g.fillStyle=c;g.fill()}
    }
    function at(x,y,u,fn){g.save();g.translate(x,y);g.rotate(u);fn();g.restore()}
    function label(value,x,y,size,color,width=140,face=font){
      g.fillStyle=color;g.textAlign='center';g.textBaseline='middle';g.font='700 '+size+'px '+face;g.fillText(value,x,y,width);
    }
    // Match the instrument, including the header readout and tiny pitch tags.
    const noteFace=({
      watch:'"Baskerville Old Face", Baskerville, "Palatino Linotype", Palatino, serif',
      solar:'"Century Gothic", Futura, "Trebuchet MS", sans-serif',
      circuit:'"Lucida Console", Monaco, monospace',
      car:'"Courier New", Courier, monospace'
    })[id] || font;
    function pitch(value,x,y,size,fill,width){
      // Reduce the point size uniformly instead of squeezing wide names.
      const fontSize=Math.min(size,width/(value.length===1 ? .83:value.length===2?1.39:2.08));
      g.font='700 '+fontSize+'px '+noteFace;
      g.textBaseline='middle';g.textAlign='center';
      g.fillStyle=contrast(fill,'#101623')>contrast(fill,'#ffffff')?'#101623':'#ffffff';
      g.fillText(value,x,y);
    }
    function litSpot(p){
      const n=p.visits[countUntil(p.visits,t,'t')-1]?.note;
      if(!n||t>Math.max(n.end,n.start+.12)+.2)return 0;
      return clamp(notePulse(n,t).swell*1.35+.55*Math.exp(-12*(t-n.start)),0,1);
    }
    function nearby(line,back,ahead=0){
      const list=line.events;
      return list.slice(countUntil(list,t-back-.001,'t'),countUntil(list,t+ahead,'t'));
    }
    // Tags are painted last. A chord can light neighbouring positions at once.
    const tags=[];
    function tag(value,x,y,color){
      if(value)tags.push({value,x,y,color});
    }
    function drawTags(){
      if(!tags.length)return;
      const paper=f.look==='dark'?'#101829':'#fffdf7';
      const placed=[];
      for(const {value,x,y,color} of tags){
        const w=value.length===1?36:value.length===2?49:65;
        const xx=clamp(x,34+w/2,1046-w/2);
        let yy=y;
        for(let i=0;i<tags.length;i++){
          if(!placed.some(p=>Math.abs(p.x-xx)<(p.w+w)/2+3&&Math.abs(p.y-yy)<37))break;
          yy-=38;
        }
        placed.push({x:xx,y:yy,w});
        if(yy!==y)shape([[xx,y+4],[xx,yy+15]],color,2);
        box(xx-w/2-2,yy-19,w+4,38,color,11);
        box(xx-w/2,yy-17,w,34,paper,9);
        pitch(value,xx,yy,25,paper,w-7);
      }
    }
    const glow=(x,y,r,c,k=.55,ry=r)=>haze(g,x,y,r,ry,c,k);
    // The picture starts empty and a part arrives in the 0.3 s before its first note, finished as the note sounds; a part
    // that plays at once grows in the first 0.18 s. At the very end everything leaves again, so the loop closes on the empty first frame.
    const born=p=>{const o=p.opens,from=Math.max(0,o-.3);return stays(t)*easeOut((t-from)/Math.max(.18,o-from))};
    const lineBorn=l=>born({opens:l.opens});
    const rng=chance(875);
    g.save();box(0,0,w,h,bg);
    g.translate(view.x+view.w/2,view.y+view.h/2);g.rotate(cam.turn);g.scale(cam.zoom,cam.zoom);
    g.translate(-cam.x,view.h/2-680-cam.y);g.lineCap=g.lineJoin='round';
    const each=fn=>spotlight(g,lines,fn);
    paint({born,lineBorn,g,f,m,t,lines,each,voice,vc,beat,drum,accent,low,mid,high,band,bg,ink,rng,seq,tau,sin,cos,box,shape,dot,at,label,noteFace,pitch,tag,glow,litSpot,nearby});
    for(const l of lines)drawScoreGlides(g,l,t);
    drawTags();
    g.restore();
    drawHeader(g,w,f,{...m.head,keys:m.keys,ink,quiet:QUIET,paper:bg,font,
      type:{note:'700 36px '+noteFace,name:'600 28px '+font}});
  }
  SCENES.push({id,name,category,starts,looks,prepare,draw});
}
