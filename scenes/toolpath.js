// Toolpath — the song is machined into one plate. Time runs across the plate
// (the whole loop fits), pitch runs up it. Each stem is a cutter: it travels to
// its next note, plunges on the attack and cuts a slot as long as the note, as
// deep as it is loud. Drums are drilled, the voice is engraved. The program
// streams on the left, the readouts and the tool rack sit below, and by the end
// the plate is a finished part showing the whole song.
(() => {
  const LOOKS = {
    light:{
      PAPER:'#f2c200', PANEL:'#141414', EDGE:'#3a3a3a', INK:'#141414', QUIET:'#5c4a00', PINK:'#f4f4f4', PQUIET:'#8c8c8c', AMBER:'#ffb000',
      PLATE:'#c6ccd2', BRUSH:'#d3d8dd', DEEP:'#2b3138', PATH:'#0a4fd6', HAZARD:'#141414', DRUMS:'#7b3fb0',
      COLORS:['#e0402e','#1f6fe0','#14925a','#e06a00','#8a3ce0','#0d93a3','#d23c8a','#5f7a00']
    },
    dark:{
      PAPER:'#1b1c1e', PANEL:'#0b0b0c', EDGE:'#333', INK:'#f2c200', QUIET:'#9a8a4a', PINK:'#f4f4f4', PQUIET:'#8c8c8c', AMBER:'#ffb000',
      PLATE:'#3d444b', BRUSH:'#464e56', DEEP:'#0b0d10', PATH:'#5aa9ff', HAZARD:'#f2c200', DRUMS:'#c58cff',
      COLORS:['#ff6a52','#5aa9ff','#3fd08d','#ffb340','#b98cff','#3fd3e0','#ff7ab8','#b9d84a']
    }
  };
  const mono='Consolas, "Courier New", monospace', ui='Bahnschrift, "Arial Narrow", Arial, sans-serif';
  const PX0=14, PX1=1066, PL=118, PR=1026, PT=118, PB=736;
  const pad=(n,w)=>String(n).padStart(w,'0');

  function layout(m,song) {
    const x=pos=>PL+(PR-PL)*pos/m.total;
    m.x=x;
    const pitched=m.spots.filter(p=>p.line.kind==='pitch');
    const voiceH=m.voice?44:0, drumKinds=[...new Set(m.spots.filter(p=>p.line.kind==='drum').map(p=>p.name))];
    const drumH=drumKinds.length?34*drumKinds.length:0;
    const top=PT+18+voiceH, bottom=PB-14-drumH;
    m.rowStep=(bottom-top)/Math.max(1,pitched.length);
    pitched.forEach((p,i)=>{p.y=top+m.rowStep*(i+.5);});
    m.voiceY=PT+16+voiceH/2;
    for(const p of m.spots){
      if(p.line.kind==='drum')p.y=PB-12-34*(drumKinds.length-1-['Hat','Snare','Kick'].filter(k=>drumKinds.includes(k)).indexOf(p.name))-17;
      if(p.line.kind==='voice')p.y=m.voiceY;
      p.place=t=>[x(m.barPos(t)),p.y];
      p.x=PL;
    }
    m.drumKinds=drumKinds;
    // The voice's engraving, sampled once
    for(const l of m.channels)if(l.kind==='voice'){
      l.engrave=[];
      for(let i=0;i<=480;i++){const s_=m.duration*i/480;l.engrave.push({t:s_,x:x(m.barPos(s_)),y:m.voiceY-l.level(s_)*16});}
    }
    m.code=m.events.map((e,j)=>{
      const X='X'+(e.pos*16).toFixed(1), N='N'+pad((j+1)*10,4), T='T'+(e.line.i+1);
      if(e.line.kind==='drum')return [N+' '+T+' G81 '+X+' Z-'+(techVel(e)/127).toFixed(2),e.p.name.toUpperCase()];
      if(e.line.kind==='voice')return [N+' '+T+' G1 '+X+' F'+techVel(e),'ENGRAVE'];
      return [N+' '+T+' G1 '+X+' Y'+e.n.pitch+' F'+techVel(e),e.p.label+' '+techLength(e)];
    });
    m.barCount=Math.max(1,Math.ceil(m.total-1e-6));
  }

  // Where a stem's cutter is: cutting a held note, or travelling to the next one
  function toolOf(m,l,t,now) {
    const i=countUntil(l.events,t,'start'), cur=l.events[i-1], next=l.events[i];
    if(cur&&t<cur.end)return {x:m.x(Math.min(now,cur.stop)),y:cur.p.y,down:1,e:cur};
    const from=cur?[m.x(cur.stop),cur.p.y,cur.end]:[PL-40,PT-20,0];
    if(!next)return {x:from[0],y:from[1],down:0};
    const u=smoother(clamp((t-from[2])/Math.max(.05,next.start-from[2]),0,1));
    return {x:lerp(from[0],m.x(next.pos),u),y:lerp(from[1],next.p.y,u),down:0,next,u};
  }

  function base({g,m,c,rect,text,oval}) {
    const {PLATE,BRUSH,EDGE,QUIET,DEEP}=c;
    // The machine bed: a hazard-striped frame around the plate
    const fx=PX0, fy=PT-58, fw=PX1-PX0, fh=PB-PT+100;
    g.save();g.beginPath();g.rect(fx,fy,fw,fh);g.clip();
    g.fillStyle=c.PAPER;g.fillRect(fx,fy,fw,fh);
    g.fillStyle=c.HAZARD;
    for(let k=-fh;k<fw+fh;k+=56){g.beginPath();g.moveTo(fx+k,fy);g.lineTo(fx+k+28,fy);g.lineTo(fx+k+28-fh,fy+fh);g.lineTo(fx+k-fh,fy+fh);g.closePath();g.fill();}
    g.restore();
    rect(PX0+18,PT-40,PX1-PX0-36,PB-PT+64,DEEP);
    rect(PX0+24,PT-34,PX1-PX0-48,PB-PT+52,PLATE);
    for(let y=PT-32;y<PB+18;y+=3)rect(PX0+26,y,PX1-PX0-52,1,BRUSH);
    for(const [x,y] of [[PX0+34,PT-30],[PX1-62,PT-30],[PX0+34,PB+4],[PX1-62,PB+4]])rect(x,y,28,12,DEEP,2);
    for(let b=0;b<=m.barCount;b+=Math.max(1,Math.ceil(m.barCount/12))){
      const x=m.x(b);
      rect(x,PT-30,1.5,12,QUIET);
      if(b<m.barCount)text(String(b+1),x+5,PT-22,15,DEEP,40,mono,'left');
    }
    for(const p of m.spots){
      if(p.line.kind==='pitch'&&m.rowStep<15)continue;
      text(p.line.kind==='pitch'?p.label:p.line.kind==='drum'?p.name.toUpperCase():'VOX',PL-14,p.y,Math.min(15,Math.max(10,m.rowStep*.8)),QUIET,64,mono,'right','normal');
      rect(PL-6,p.y,PR-PL+12,1,EDGE+'99');
    }
  }

  function paint({g,m,c,t,f,now,text,rect,oval,path,clipRect,drawChannel,state,moving,flight,played,arrived}) {
    const {PANEL,EDGE,INK,QUIET,PLATE,DEEP,PATH}=c;
    const x=m.x, h=Math.min(m.rowStep*.72,18);
    const cutting=m.channels.filter(l=>l.kind!=='voice').map(l=>toolOf(m,l,t,now)).filter(q=>q.down).length;

    // ---- status bar ----
    text('CNC',18,30,46,INK,120,ui,'left','bold');
    text(fitText(g,(f.info?.title||'song').toLowerCase().replace(/\s+/g,'_')+'.nc',300),120,34,20,QUIET,300,mono,'left','normal');
    const status=cutting?'SPINDLE ON · '+cutting+' CUTTING':'RAPID MOVE';
    g.font='bold 22px '+ui;
    const sw=g.measureText(status).width+32;
    rect(1066-sw,10,sw,40,PANEL,20);
    text(status,1066-sw/2,31,22,cutting?c.AMBER:c.PQUIET,sw,ui,'center','bold');

    // ---- the plate ----
    // Batched: one dashed path for what is still to come, fills grouped by depth
    const LEVELS=4, depth=k=>mix(PLATE,DEEP,.35+.55*(k+.5)/LEVELS), lvl=e=>clamp(Math.floor(e.n.vel*LEVELS),0,LEVELS-1);
    drawChannel(l=>{
      if(l.kind==='voice'){
        // Engraved: a fine line that wanders with the voice's level
        const n=countUntil(l.engrave,t,'t');
        if(n>1){g.beginPath();for(let i=0;i<n;i++)g.lineTo(l.engrave[i].x,l.engrave[i].y);g.strokeStyle=mix(PLATE,DEEP,.8);g.lineWidth=2;g.stroke();}
        return;
      }
      const played_=countUntil(l.events,t,'start'), shape=(e,x0,x1,y)=>{
        if(l.kind==='drum'){const r=(e.p.name==='Kick'?9:e.p.name==='Snare'?7:4.5)*(.7+.4*e.n.vel);g.moveTo(x0+r,y);g.arc(x0,y,r,0,Math.PI*2);}
        else g.roundRect(x0,y-h/2,x1-x0,h,h/2);
      };
      g.beginPath();
      for(let i=played_;i<l.events.length;i++){const e=l.events[i],x0=x(e.pos);shape(e,x0,Math.max(x0+6,x(e.stop)),e.p.y);}
      g.setLineDash(l.kind==='drum'?[2,3]:[4,4]);g.strokeStyle=mix(PLATE,PATH,.6);g.lineWidth=1.2;g.stroke();g.setLineDash([]);
      const cutTo=e=>{const x0=x(e.pos),x1=Math.max(x0+6,x(e.stop));return l.kind==='drum'?x1:Math.min(x1,Math.max(x0+6,x(now)));};
      for(let k=0;k<LEVELS;k++){
        g.beginPath();
        for(let i=0;i<played_;i++){const e=l.events[i];if(lvl(e)===k)shape(e,x(e.pos),cutTo(e),e.p.y);}
        g.fillStyle=depth(k);g.fill();
      }
      g.beginPath();
      for(let i=0;i<played_;i++){const e=l.events[i];shape(e,x(e.pos),cutTo(e),e.p.y);}
      g.strokeStyle=l.color;g.lineWidth=l.kind==='drum'?1.5:1.6;g.stroke();
      // The newest work: still-to-cut remainders, drill rings, labels on long slots
      for(let i=Math.max(0,played_-24);i<played_;i++){
        const e=l.events[i], x0=x(e.pos), y=e.p.y, age=t-e.start;
        if(l.kind==='drum'){
          if(age<.25){const r=(e.p.name==='Kick'?9:e.p.name==='Snare'?7:4.5)*(.7+.4*e.n.vel);oval(x0,y,r+18*age/.25,null,l.color,2*(1-age/.25));}
          continue;
        }
        const x1=Math.max(x0+6,x(e.stop)), cut=cutTo(e);
        if(t<e.end)rect(cut,y-h/2,x1-cut,h,null,h/2,mix(PLATE,PATH,.5),1);
        if(h>=13&&cut-x0>34){
          g.font='bold '+Math.min(13,h*.72)+'px '+mono;
          if(g.measureText(e.p.label).width<cut-x0-14)text(e.p.label,x0+h/2+2,y+.5,Math.min(13,h*.72),wordsOn(depth(lvl(e)),PLATE,DEEP),cut-x0,mono,'left');
        }
      }
    });
    // Cutters: a rapid move is a dashed G0 line from where the tool is to where it goes next
    for(const l of m.channels){
      if(l.kind==='voice')continue;
      g.save();
      g.globalAlpha*=beside(l.part);
      const q=toolOf(m,l,t,now), r=Math.max(9,h*.75);
      if(!q.down&&q.next&&q.u<1){
        g.setLineDash([6,6]);
        path([[q.x,q.y],[x(q.next.pos),q.next.p.y]],mix(PLATE,l.color,.7),1.6);
        g.setLineDash([]);
      }
      const lift=q.down?0:7;
      oval(q.x+lift*.6,q.y+lift,r*1.05,'rgba(0,0,0,.18)');
      oval(q.x,q.y,r,q.down?l.color:PANEL,l.color,2.4);
      path([[q.x-r*.55,q.y],[q.x+r*.55,q.y]],q.down?PANEL:l.color,1.5);
      path([[q.x,q.y-r*.55],[q.x,q.y+r*.55]],q.down?PANEL:l.color,1.5);
      if(q.down){
        const age=t-q.e.start;
        if(age<.18)oval(q.x,q.y,r+30*age/.18,null,l.color,3*(1-age/.18));
        // Chips thrown off the cutter, fixed per note so the picture is the same every time
        for(let k=0;k<5;k++){
          const a=chance(q.e.j*7+k)*Math.PI*2, s=((t*9+k*.21)%1);
          oval(q.x+Math.cos(a)*(r+20*s),q.y+Math.sin(a)*(r+20*s),2*(1-s),l.color);
        }
      }
      g.restore();
    }
    rect(x(now)-.5,PT-34,1,PB-PT+52,PATH+'aa');

    // ---- the program: the line being run, big, between the last and the next ----
    rect(14,784,1052,150,PANEL,10);
    const cur=played-1;
    for(const [k,y,size,col] of [[-1,812,18,c.PQUIET],[0,858,34,c.AMBER],[1,904,18,c.PQUIET]]){
      const i=cur+k, e=m.events[i];
      if(!e||i<0)continue;
      const [code,note]=m.code[i];
      if(k===0)rect(14,834,8,48,e.line.color);
      text(code,40,y,size,col,760,mono,'left',k===0?'bold':'normal');
      text('; '+note,1050,y,size*.8,k===0?e.line.color:c.PQUIET,260,mono,'right','normal');
    }
    text(pad(arrived,4)+'/'+pad(m.events.length,4),1050,800,14,c.PQUIET,160,mono,'right','normal');

    // ---- readouts and the tool rack ----
    rect(14,950,1052,360,PANEL,10);
    const latest=techGroup(m,played)[0];
    const dro=[['X',techAt(now)],['Y',latest?latest.line.kind==='pitch'?latest.p.label+' ('+latest.n.pitch+')':latest.p.name.toUpperCase():'—'],
      ['Z',latest?'−'+(techVel(latest)/127).toFixed(2):'—'],['T',latest?String(latest.line.i+1):'—']];
    dro.forEach(([k,v],i)=>{
      const x0=22+i*264, age=latest?t-latest.start:9;
      rect(x0,966,250,96,'#000000',6);
      text(k,x0+18,1014,30,c.PQUIET,40,mono,'left');
      text(v,x0+236,1014,i===0?32:36,i&&age<.2?latest.line.color:c.AMBER,190,mono,'right');
    });
    text('TOOL RACK',30,1090,18,c.PQUIET,200,ui,'left','bold');
    const tools=m.channels.filter(l=>l.kind!=='voice'), tw=Math.min(250,1040/Math.max(1,tools.length));
    const slot=new Map();
    tools.forEach((l,i)=>{
      const x0=22+i*tw, cx=x0+tw/2, q=toolOf(m,l,t,now), n=countUntil(l.events,t,'arrival');
      slot.set(l,[cx,1160]);
      g.save();g.globalAlpha*=beside(l.part);
      oval(cx,1160,38,q.down?l.color:mix(PANEL,l.color,.15),l.color,3);
      text('T'+(l.i+1),cx,1160,26,q.down?wordsOn(l.color,PANEL,c.PINK):l.color,60,mono);
      text(l.name.toUpperCase(),cx,1220,20,c.PINK,tw-12,ui,'center','bold');
      text(n+(l.kind==='drum'?' holes':' cuts'),cx,1250,17,c.PQUIET,tw-12,mono,'center','normal');
      g.restore();
    });
    // Each finished cut is logged back to its tool
    for(const e of moving){
      if(e.line.kind==='voice'||!slot.has(e.line))continue;
      const u=easeInOut(flight(e)), [tx,ty]=slot.get(e.line);
      const x0=lerp(x(e.pos),tx,u), y0=lerp(e.p.y,ty-44,u);
      rect(x0-6,y0-6,12,12,e.line.color,2,PANEL,1.5);
    }
  }
  technicalScene({id:'toolpath',name:'Toolpath',starts:'light',looks:LOOKS,font:ui,delay:.4,layout,base,paint});
})();
