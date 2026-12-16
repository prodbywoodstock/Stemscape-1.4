// Inspector Wall — a wall of instrument modules that re-tiles every two bars.
// Each phrase the wall is laid out again around its busiest stem: that stem
// gets the big ROLL module, the next busiest gets KEYS. INSPECT reads the
// newest note like dev tools would, HITS is the bar's step grid, SCOPE is the
// real mix and LOG prints every note as it arrives. A title strip takes the
// colour of the stem its module is watching; the footer's progress line takes
// the colour of the top-left module and fills over the two bars.
(() => {
  const LOOKS = {
    dark:{
      PAPER:'#030303', PANEL:'#0d0d0f', INK:'#f4f4f0', QUIET:'#8c8c94', RULE:'#26262c', NEUTRAL:'#e9e9e2', DRUMS:'#ff8a3d',
      COLORS:['#ff4fa3','#3ee0ff','#c8f53c','#a98bff','#ff9a3c','#58f0b4','#ffe14d','#ff6b6b']
    },
    light:{
      PAPER:'#e9e7e1', PANEL:'#fbfaf7', INK:'#141418', QUIET:'#66666f', RULE:'#dcd9d0', NEUTRAL:'#26262c', DRUMS:'#c25200',
      COLORS:['#d1006a','#0083b8','#5a8a00','#6a3fd6','#d06000','#00936a','#a07a00','#d02c2c']
    }
  };
  const face='"Arial Black", Arial, Helvetica, sans-serif', ui='Arial, Helvetica, sans-serif', mono='Consolas, monospace';
  const STRIP=36, H=1236;
  // Three ways to tile the wall. [type, x, y, w, h]; ROLL is the big slot.
  const TILES=[
    [['ROLL',0,0,1080,560],['INSPECT',0,575,532,312],['KEYS',548,575,532,312],['HITS',0,903,532,333],['LOG',548,903,532,333]],
    [['INSPECT',0,0,532,300],['SCOPE',548,0,532,300],['ROLL',0,316,1080,520],['LOG',0,852,350,384],['KEYS',365,852,350,384],['HITS',730,852,350,384]],
    [['KEYS',0,0,350,600],['ROLL',365,0,715,600],['SCOPE',0,616,1080,230],['HITS',0,862,532,374],['INSPECT',548,862,532,374]]
  ];

  function layout(m,song) {
    m.envelope=techEnvelope(song.audio,320);
    const pitched=m.channels.filter(l=>l.kind==='pitch');
    m.pitched=pitched;
    m.phrases=Math.max(1,Math.ceil(m.total/2-1e-6));
    m.plan=Array.from({length:m.phrases},(_,j)=>{
      const busy=[...(pitched.length?pitched:m.channels)].map(l=>({l,n:countUntil(l.events,2*j+2-1e-6,'pos')-countUntil(l.events,2*j-1e-6,'pos')}))
        .sort((a,b)=>b.n-a.n||b.l.i-a.l.i);
      const roll=busy[0].l, keys=(busy[1]||busy[0]).l;
      return {tile:TILES[j%TILES.length],roll,keys};
    });
    for(const l of m.channels){
      const lo=Math.min(...l.spots.map(p=>p.pitch)), hi=Math.max(...l.spots.map(p=>p.pitch));
      l.lo=lo; l.hi=hi;
      for(const p of l.spots){
        p.place=t=>{
          const j=clamp(Math.floor(m.barPos(t)/2),0,m.phrases-1), plan=m.plan[j];
          const mod=plan.tile.find(q=>q[0]==='ROLL');
          if(plan.roll===l)return [mod[1]+mod[3]*.82,mod[2]+STRIP+12+(mod[4]-STRIP-24)*(1-p.fraction)];
          const k=plan.tile.find(q=>q[0]==='KEYS');
          if(plan.keys===l)return [k[1]+k[3]/2,k[2]+STRIP+12+(k[4]-STRIP-24)*(11-p.pitch%12)/11];
          return [540,H/2];
        };
        [p.x,p.y]=p.place(0);
      }
    }
  }

  function paint({g,m,c,t,f,now,text,rect,oval,path,clipRect,drawChannel,state,moving,flight,played,arrived,voices}) {
    const {PANEL,INK,QUIET,RULE,NEUTRAL}=c;
    const j=clamp(Math.floor(now/2),0,m.phrases-1), plan=m.plan[j], latest=techGroup(m,played)[0];
    const bar=String(Math.floor(now)+1).padStart(2,'0');
    const colourOf=type=>type==='ROLL'?plan.roll.color:type==='KEYS'?plan.keys.color:type==='INSPECT'?(latest?.line.color||NEUTRAL):type==='HITS'?(m.channels[0].kind==='drum'?c.DRUMS:NEUTRAL):NEUTRAL;
    const where=new Map();
    for(const [type,x,y,w,h] of plan.tile){
      const col=colourOf(type), lit=wordsOn(col,PANEL,INK);
      where.set(type,[x,y,w,h]);
      rect(x,y,w,h,PANEL,0,col,2);
      rect(x,y,w,STRIP,col);
      const watched=type==='ROLL'?plan.roll.name:type==='KEYS'?plan.keys.name:type==='INSPECT'&&latest?latest.line.name:'';
      text(type+(watched?'  ·  '+watched.toUpperCase():''),x+12,y+STRIP/2+1,19,lit,w-120,face,'left','normal');
      text('BAR '+bar,x+w-12,y+STRIP/2+1,16,lit,110,mono,'right');
      const ix=x+10, iy=y+STRIP+10, iw=w-20, ih=h-STRIP-20;
      clipRect(x+2,y+STRIP,w-4,h-STRIP-2,()=>{
        if(type==='ROLL')roll(plan.roll,ix,iy,iw,ih);
        else if(type==='KEYS')keys(plan.keys,ix,iy,iw,ih);
        else if(type==='HITS')hits(ix,iy,iw,ih);
        else if(type==='SCOPE')scope(ix,iy,iw,ih);
        else if(type==='LOG')log(ix,iy,iw,ih);
        else inspect(ix,iy,iw,ih,col);
      });
    }

    // The last two bars of one stem, pitch up, now at the right
    function roll(l,x,y,w,h) {
      const span=l.hi-l.lo+1, rh=h/Math.max(span,1), right=x+w*.82, sc=(right-x)/2;
      for(let p=l.lo;p<=l.hi;p++)if([1,3,6,8,10].includes(p%12))rect(x,y+(l.hi-p)*rh,w,rh,mix(PANEL,RULE,.45));
      for(let k=Math.ceil((now-2)*4);k<=now*4+1;k++)rect(right+(k/4-now)*sc,y,1,h,k%4?RULE+'77':RULE);
      g.save();g.globalAlpha*=beside(l.part);
      for(const e of l.events){
        if(e.stop<now-2.2)continue;
        if(e.pos>now+.4)break;
        const x0=right+(e.pos-now)*sc, x1=right+(e.stop-now)*sc, yy=y+(l.hi-e.n.pitch)*rh, future=t<e.start, held=!future&&t<e.end;
        if(future){g.setLineDash([3,3]);rect(x0,yy+1,Math.max(3,x1-x0),Math.max(2,rh-2),null,0,mix(PANEL,l.color,.4),1);g.setLineDash([]);continue;}
        rect(x0,yy+1,Math.max(3,x1-x0),Math.max(2,rh-2),held?l.color:mix(PANEL,l.color,.55));
        if(held&&rh>=16){g.font='bold '+Math.min(16,rh*.7)+'px '+mono;if(g.measureText(e.p.label).width+8<x1-x0)text(e.p.label,x0+4,yy+rh/2,Math.min(16,rh*.7),wordsOn(l.color,PANEL,INK),x1-x0,mono,'left');}
      }
      g.restore();
      rect(right,y,2,h,INK);
      if(rh>=14)for(let p=l.lo;p<=l.hi;p++)if(l.spots.some(s=>s.pitch===p))text(noteName({pitch:p})+(asHz?'':Math.floor(p/12)-1),x+4,y+(l.hi-p+.5)*rh,Math.min(13,rh*.7),QUIET,50,mono,'left','normal');
    }
    // Twelve pitch classes, B at the top: how often each was played, lit while it sounds
    function keys(l,x,y,w,h) {
      const counts=Array(12).fill(0), on=Array(12).fill(0);
      const n=countUntil(l.events,t,'start');
      for(let i=0;i<n;i++){const e=l.events[i];counts[e.n.pitch%12]++;if(t<e.end)on[e.n.pitch%12]=1;}
      const most=Math.max(1,...counts), rh=h/12;
      g.save();g.globalAlpha*=beside(l.part);
      for(let k=0;k<12;k++){
        const pc=11-k, yy=y+k*rh, lw=Math.min(64,w*.22);
        text(NOTE_NAMES[pc],x+lw-8,yy+rh/2,Math.min(18,rh*.62),on[pc]?l.color:QUIET,lw,mono,'right');
        rect(x+lw,yy+rh*.18,(w-lw-50)*counts[pc]/most,rh*.64,on[pc]?l.color:mix(PANEL,l.color,.35));
        if(counts[pc])text(String(counts[pc]),x+w,yy+rh/2,Math.min(15,rh*.55),QUIET,46,mono,'right','normal');
      }
      g.restore();
    }
    // This bar's step grid: drums if there are any, otherwise every stem's attacks
    function hits(x,y,w,h) {
      const rows=m.channels.filter(l=>l.kind==='drum').length?['Hat','Snare','Kick'].filter(k=>m.channels[0].spots.some(p=>p.name===k)).map(k=>({k,l:m.channels[0]}))
        :[...m.channels].reverse().map(l=>({k:null,l}));
      const b=Math.floor(now), lw=Math.min(90,w*.22), cw=(w-lw)/16, rh=Math.min(56,h/rows.length);
      const step=Math.floor((now-b)*16);
      rows.forEach(({k,l},r)=>{
        const yy=y+r*rh;
        text(k?k.toUpperCase():l.name.toUpperCase(),x,yy+rh/2,Math.min(15,rh*.42),k?c.DRUMS:l.color,lw-8,mono,'left');
        g.save();g.globalAlpha*=beside(l.part);
        const inBar=l.events.slice(countUntil(l.events,b-1e-6,'pos'),countUntil(l.events,b+1-1e-6,'pos')).filter(e=>!k||e.p.name===k);
        const at=new Map();
        for(const e of inBar){const s=Math.floor((e.pos-b)*16+1e-6);if(!at.has(s))at.set(s,e);}
        for(let s=0;s<16;s++){
          const cx=x+lw+s*cw;
          const e=at.get(s);
          const done=e&&e.start<=t, col=k?c.DRUMS:l.color;
          rect(cx+2,yy+3,cw-4,rh-6,done?col:mix(PANEL,RULE,s%4?0.5:1),2);
          if(s===step)rect(cx,yy+1,cw,rh-2,null,2,INK,1.5);
          if(done&&t-e.start<.15)rect(cx+2,yy+3,cw-4,rh-6,INK+'66',2);
        }
        g.restore();
      });
    }
    // The real mix, scrolling, with the cursor on now
    function scope(x,y,w,h) {
      const env=m.envelope, n=env.length, at=t/f.duration*n, span=n/m.total*2, mid=y+h/2;
      g.beginPath();
      for(let i=0;i<=w;i+=3){
        const k=Math.floor(at-span*.8+span*i/w);
        const v=k>=0&&k<n?env[k]:0;
        g.moveTo(x+i,mid-v*h*.46);g.lineTo(x+i,mid+v*h*.46);
      }
      g.strokeStyle=NEUTRAL;g.lineWidth=2;g.stroke();
      rect(x+w*.8,y,2,h,c.COLORS[0]);
    }
    // Every note as a log line, newest at the bottom
    function log(x,y,w,h) {
      const lh=26, rows=Math.floor(h/lh), first=Math.max(0,arrived-rows);
      for(let i=first;i<arrived;i++){
        const e=m.events[i], yy=y+(i-first)*lh+lh/2, fresh=i===arrived-1?Math.exp(-6*(t-e.arrival)):0;
        if(fresh>.05){g.globalAlpha=.3*fresh;rect(x-4,yy-lh/2,w+8,lh,e.line.color);g.globalAlpha=1;}
        const what=e.line.kind==='pitch'?e.p.label:e.line.kind==='drum'?e.p.name.toLowerCase():'voice';
        text(techAt(e.pos)+'  '+e.line.name.toLowerCase().slice(0,8).padEnd(8)+' '+what.padEnd(5)+' '+techVel(e),x,yy,15,i===arrived-1?e.line.color:QUIET,w,mono,'left','normal');
      }
    }
    // The newest note, read like an element in dev tools
    function inspect(x,y,w,h,col) {
      if(!latest){text('—',x+w/2,y+h/2,40,QUIET,w,mono);return;}
      const e=latest, l=e.line, age=t-e.start;
      const big=l.kind==='pitch'?e.p.label:l.kind==='drum'?e.p.name.toUpperCase():'VOX';
      text(big,x+8,y+h*.3,Math.min(96,h*.38),col,w*.5,face,'left','normal');
      const props=[['part',l.name],['at',techAt(e.pos)],['vel',String(techVel(e))],['length',l.kind==='pitch'?techLength(e):'—']];
      const lh=Math.min(34,(h*.5)/props.length);
      props.forEach(([k,v],i)=>{
        const yy=y+h*.56+i*lh;
        text('--'+k+':',x+8,yy,Math.min(18,lh*.62),QUIET,w*.4,mono,'left','normal');
        text(v,x+w*.42,yy,Math.min(19,lh*.66),INK,w*.56,mono,'left');
      });
      if(age<.3){g.globalAlpha=.25*(1-age/.3);rect(x-8,y-8,w+16,h+16,col);g.globalAlpha=1;}
    }

    // Each note travels from its ROLL or KEYS row into the LOG, if the LOG is on the wall
    const L=where.get('LOG');
    if(L)for(const e of moving){
      const u=easeInOut(flight(e)), [sx,sy]=e.p.place?e.p.place(t):[540,600];
      const x=lerp(sx,L[0]+40,u), y=lerp(sy,L[1]+L[3]-20,u);
      rect(x-8,y-5,16,10,e.line.color,2);
    }

    // ---- footer: title, re-tile progress in the top-left module's colour ----
    const first=plan.tile.reduce((a,q)=>q[1]+q[2]<a[1]+a[2]?q:a), progress=now/2-j;
    text((f.info?.title||'song').toLowerCase()+'  ·  re-tiles every 2 bars',0,H+40,17,QUIET,760,mono,'left','normal');
    text('PHRASE '+(j+1)+' / '+m.phrases,1080,H+40,17,QUIET,300,mono,'right','normal');
    rect(0,H+62,1080,4,RULE);
    rect(0,H+62,1080*clamp(progress,0,1),4,colourOf(first[0]));
  }
  technicalScene({id:'wall',name:'Inspector Wall',starts:'dark',looks:LOOKS,font:ui,delay:.28,layout,paint});
})();
