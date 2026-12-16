// Logic Analyzer — a capture of the song's signals. Each stem is a channel:
// an analog trace that steps up to the pitch while a note is held, and a bus
// row that decodes it (G4, or a chord). The trigger sits on now; cursors A and
// B measure the time between the last two attacks. Every captured event is
// counted into the measurements table, and the overview strip at the top is
// the whole capture.
(() => {
  const LOOKS = {
    dark:{
      PAPER:'#030604', PANEL:'#021209', GRID:'#0d3b20', INK:'#c8ffd9', QUIET:'#4f9b6c', BEZEL:'#171b19', GLOW:1,
      TRIG:'#f4ff6a', CURSOR:'#ff4d7a', DRUMS:'#ffb347',
      COLORS:['#45ff9a','#4fd0ff','#f4ff6a','#ff5f8a','#c39bff','#7affea','#ff9f4a','#d6ff4f']
    },
    light:{
      PAPER:'#a7c2ba', PANEL:'#fbf8ec', GRID:'#cfe2db', INK:'#13241d', QUIET:'#5c7a6e', BEZEL:'#a7c2ba', GLOW:0,
      TRIG:'#b04a00', CURSOR:'#c2185b', DRUMS:'#a15c00',
      COLORS:['#00875a','#0a5fb0','#8a6d00','#c0294d','#6a3fc2','#00777a','#b4520f','#5c7a00']
    }
  };
  const mono='"Lucida Console", Consolas, monospace', ui='Arial, Helvetica, sans-serif';
  const L0=210, L1=1004, TX=700, SCALE=400, TOP=150, BOT=896;

  function layout(m) {
    const order=[...m.channels].reverse(), rh=(BOT-TOP)/order.length;
    order.forEach((l,k)=>{
      l.y0=TOP+k*rh; l.rh=rh;
      const bus=l.kind==='pitch'?Math.max(20,Math.min(34,rh*.3)):0;
      l.busY=l.y0+rh-bus-5; l.busH=bus;
      l.t0=l.y0+8; l.t1=l.busY-(bus?6:8);
      for(const p of l.spots){
        p.x=TX;
        p.y=l.kind==='drum' ? lerp(l.t1-4,l.t0+4,p.fraction) : l.kind==='voice' ? (l.t0+l.t1)/2 : lerp(l.t1-6,l.t0+6,p.fraction);
      }
      // The decoded bus: one segment per attack group
      l.segs=[];
      if(l.kind==='pitch')for(const g of onsets(l.events.map(e=>e.n))){
        const evs=g.map(n=>l.events.find(e=>e.n===n));
        l.segs.push({pos:evs[0].pos,start:evs[0].start,stop:Math.max(...evs.map(e=>e.stop)),label:evs.sort((a,b)=>b.p.pitch-a.p.pitch).map(e=>e.p.label).join(' ')});
      }
      l.segs.forEach((s,i)=>{s.stop=Math.min(s.stop,l.segs[i+1]?.pos??Infinity);});
      // Running shortest and longest, so the table only knows what was captured
      let lo=Infinity,hi=0;
      l.minLen=[];l.maxLen=[];
      for(const e of l.events){const s=e.stop-e.pos;lo=Math.min(lo,s);hi=Math.max(hi,s);l.minLen.push(lo);l.maxLen.push(hi);}
    });
    m.barCount=Math.max(1,Math.ceil(m.total-1e-6));
    m.overview=painted(870,60,g=>{
      const rowH=60/m.channels.length;
      for(const e of m.events){
        g.fillStyle=e.line.color;
        g.fillRect(870*e.pos/m.total,(m.channels.length-1-e.line.i)*rowH,Math.max(1.5,870*(e.stop-e.pos)/m.total),Math.max(2,rowH-2));
      }
    });
    m.starts=onsets(m.events.map(e=>e.n)).map(g=>g[0].start);
    m.posOf=new Map(m.events.map(e=>[e.start,e.pos]));
  }
  const len=s=>techLength({pos:0,stop:s});
  function base({g,m,c,rect,oval}) {
    if(c.GLOW){
      rect(0,0,1080,1320,c.BEZEL,46);
      const gr=g.createRadialGradient(540,640,120,540,640,820);
      gr.addColorStop(0,mix(c.PANEL,c.COLORS[0],.08));gr.addColorStop(1,c.PANEL);
      g.beginPath();g.roundRect(20,20,1040,1280,32);g.fillStyle=gr;g.fill();
    }else{
      rect(26,0,1028,1320,c.PANEL);
      for(let y=0;y<1320;y+=20)rect(26,y,1028,1,c.GRID);
      for(let y=20;y<1320;y+=44){oval(46,y,8,c.PAPER);oval(1034,y,8,c.PAPER);}
      rect(66,0,1.5,1320,mix(c.PANEL,c.CURSOR,.5));rect(1012,0,1.5,1320,mix(c.PANEL,c.CURSOR,.5));
    }
  }

  function paint({g,m,c,t,now,text,rect,oval,path,clipRect,windowOf,drawChannel,state,moving,flight,played,arrived,voices}) {
    const {PANEL,GRID,INK,QUIET,TRIG,CURSOR}=c;
    const px=pos=>TX+(pos-now)*SCALE, lo=now-(TX-L0)/SCALE, hi=now+(L1-TX)/SCALE;

    // ---- status and the whole capture ----
    text('CAPTURE',86,44,24,INK,200,mono,'left');
    text('TRIG ▲ EDGE',300,44,18,TRIG,200,mono,'left','normal');
    text(techAt(now),1000,46,40,TRIG,300,mono,'right');
    const ox0=130, ox1=1000, ow=ox1-ox0, rowH=60/m.channels.length;
    text('ALL',96,94,16,QUIET,70,mono);
    // The whole capture is drawn once; only what has arrived is shown
    const next=m.events[arrived], edge=next?ow*next.pos/m.total:ow;
    if(edge>0)g.drawImage(m.overview,0,0,edge,60,ox0,64,edge,60);
    rect(ox0+ow*Math.max(0,lo)/m.total,60,ow*(hi-Math.max(0,lo))/m.total,74,null,2,INK,1.5);
    rect(ox0+ow*now/m.total-1,60,2,74,TRIG);

    // ---- the channels ----
    clipRect(L0,TOP-4,L1-L0,BOT-TOP+8,()=>{
      for(let k=Math.floor(lo*16);k<=hi*16;k++){
        if(k<0)continue;
        rect(px(k/16),TOP-4,1,BOT-TOP+8,k%4?GRID+'88':GRID);
      }
    });
    for(const l of m.channels){
      rect(70,l.y0+l.rh,940,1,GRID);
      const on=l.spots.some(p=>state(p).held);
      rect(76,l.y0+6,8,l.rh-12,l.color,2);
      text('D'+(l.i),96,l.y0+20,16,QUIET,40,mono,'left','normal');
      text(l.name.toUpperCase(),96,l.y0+l.rh/2+(l.rh>70?6:0),Math.min(20,l.rh*.32),on?l.color:INK,108,mono,'left');
    }
    clipRect(L0,TOP-4,L1-L0,BOT-TOP+8,()=>drawChannel(l=>{
      const col=l.color, dim=mix(PANEL,col,.3), base=l.t1;
      const seen=windowOf(l,lo-.1,hi+.05);
      rect(L0,base,L1-L0,1.5,mix(PANEL,col,.35));
      for(const e of seen){
        const x0=px(e.pos), future=t<e.start;
        if(l.kind==='drum'){
          const y=e.p.y, w=Math.max(4,SCALE/32), r=Math.min(8,(l.t1-l.t0)/8);
          g.globalAlpha*=future?.35:1;
          path([[x0,base],[x0,y],[x0+w,y],[x0+w,base]],col,2);
          techShape(g,e.p.name,x0+w/2,y-r-4,r*(future?.8:1+.5*Math.exp(-12*(t-e.start))),col);
          g.globalAlpha/=future?.35:1;
          continue;
        }
        const x1=Math.max(x0+3,px(e.stop)), y=l.kind==='voice'?lerp(base,l.t0+4,.3+.6*e.n.vel):e.p.y;
        if(future){g.setLineDash([4,4]);path([[x0,base],[x0,y],[x1,y],[x1,base]],dim,1.5);g.setLineDash([]);continue;}
        const cut=Math.min(x1,px(now));
        path([[x0,base],[x0,y],[x1,y],[x1,base]],t<e.end?dim:mix(PANEL,col,.7),2);
        const pts=[[x0,base],[x0,y],[cut,y],...(cut<x1?[]:[[x1,base]])];
        if(c.GLOW){g.globalAlpha*=.22;path(pts,col,12);g.globalAlpha/=.22;}
        path(pts,col,t<e.end?3.4:2.6);
        if(t-e.start<.12)oval(x0,y,5+30*(t-e.start),null,col,2);
      }
      if(l.kind==='voice'){
        const h=l.t1-l.t0;
        voices.forEach((v,i)=>rect(TX-140+i*10,base-v*h,7,Math.max(1,v*h),col));
      }
      // Decoded values on the bus, hexagon segments like a protocol decoder
      if(l.busH)for(const s of l.segs){
        if(s.stop<lo||s.pos>hi)continue;
        const x0=px(s.pos), x1=px(s.stop)-2, y=l.busY, h=l.busH, k=Math.min(8,(x1-x0)/3), future=t<s.start;
        const held=!future&&now<s.stop;
        if(x1-x0<4)continue;
        path([[x0,y+h/2],[x0+k,y],[x1-k,y],[x1,y+h/2],[x1-k,y+h],[x0+k,y+h]],future?PANEL:held?col:mix(PANEL,col,.25),0,true);
        if(future)g.setLineDash([3,3]);
        path([[x0,y+h/2],[x0+k,y],[x1-k,y],[x1,y+h/2],[x1-k,y+h],[x0+k,y+h]],future?dim:col,1.5,true);
        g.setLineDash([]);
        g.font='bold '+Math.min(17,h*.66)+'px '+mono;
        if(g.measureText(s.label).width<x1-x0-2*k-4)text(s.label,(x0+x1)/2,y+h/2+1,Math.min(17,h*.66),held?wordsOn(col,PANEL,INK):future?dim:col,x1-x0,mono);
      }
    }));
    // The trigger, and cursors A and B on the last two attacks
    rect(TX-1,TOP-4,2,BOT-TOP+8,TRIG);
    path([[TX-9,TOP-6],[TX+9,TOP-6],[TX,TOP+6]],TRIG);
    const k2=(()=>{let lo2=0,hi2=m.starts.length;while(lo2<hi2){const mid=(lo2+hi2)>>1;m.starts[mid]<=t?lo2=mid+1:hi2=mid;}return lo2;})();
    if(k2>=2){
      const a=m.starts[k2-2], b=m.starts[k2-1], pa=m.posOf.get(a), pb=m.posOf.get(b);
      const xa=px(pa), xb=px(pb), age=t-b;
      for(const [x,name] of [[xa,'A'],[xb,'B']]){
        if(x<L0||x>L1)continue;
        g.setLineDash([6,5]);rect(x-.75,TOP-4,1.5,BOT-TOP+8,CURSOR);g.setLineDash([]);
        rect(x-12,BOT+8,24,22,CURSOR,3);
        text(name,x,BOT+19,16,PANEL,20,mono);
      }
      const label='Δ '+len(pb-pa)+'   '+Math.round((b-a)*1000)+' ms';
      g.font='bold 26px '+mono;
      const w=g.measureText(label).width+22, cx=clamp((xa+xb)/2,L0+w/2,L1-w/2);
      rect(cx-w/2,BOT+34,w,40,mix(PANEL,CURSOR,.15+.25*Math.exp(-8*age)),4,CURSOR,2);
      text(label,cx,BOT+54,26,INK,w,mono);
    }

    // ---- measurements ----
    const T0=986, cols=[74,170,430,560,710,860];
    rect(60,T0,960,2,GRID);
    ['CH','NAME','COUNT','SHORTEST','LONGEST','LAST'].forEach((s,i)=>text(s,cols[i]+10,T0+20,15,QUIET,150,mono,'left'));
    rect(60,T0+38,960,1,GRID);
    const order=[...m.channels].reverse(), rh=Math.min(40,(316-82)/order.length);
    const counts=new Map();
    order.forEach((l,i)=>{
      const y=T0+58+i*rh, n=countUntil(l.events,t,'arrival'), last=l.events[n-1];
      counts.set(l,y);
      const flash=last?Math.exp(-7*(t-last.arrival)):0;
      if(flash>.03){g.globalAlpha=.3*flash;rect(cols[2],y-rh/2+2,1004-cols[2],rh-4,l.color);g.globalAlpha=1;}
      g.save();g.globalAlpha*=beside(l.part);
      rect(cols[0]+10,y-7,14,14,l.color,2);
      text('D'+l.i,cols[0]+48,y,16,INK,60,mono,'left','normal');
      text(l.name,cols[1]+10,y,18,INK,260,ui,'left');
      text(String(n),cols[2]+10,y,19,INK,130,mono,'left');
      const timed=l.kind==='pitch'&&n;
      text(timed?len(l.minLen[n-1]):'—',cols[3]+10,y,17,INK,150,mono,'left','normal');
      text(timed?len(l.maxLen[n-1]):'—',cols[4]+10,y,17,INK,150,mono,'left','normal');
      text(last?(l.kind==='pitch'?last.p.label:l.kind==='drum'?last.p.name:'VOX'):'—',cols[5]+10,y,17,last?l.color:QUIET,200,mono,'left');
      g.restore();
    });
    const perBar=new Map();
    for(let i=0;i<arrived;i++){const b=Math.floor(m.events[i].pos);perBar.set(b,(perBar.get(b)||0)+1);}
    let best=-1,most=0;
    for(const [b,n] of perBar)if(n>most){most=n;best=b;}
    text(best<0?'BUSIEST BAR  —':'BUSIEST BAR  '+String(best+1).padStart(2,'0')+'  ('+most+' events)',74,T0+292,16,QUIET,600,mono,'left','normal');
    text(arrived+' / '+m.events.length+' CAPTURED',1000,T0+292,16,QUIET,400,mono,'right','normal');
    // Each event travels from the trigger to its row's count
    for(const e of moving){
      const u=easeInOut(flight(e)), y0=e.p.y, y1=counts.get(e.line);
      const x=lerp(TX,cols[2]+30,u), y=lerp(y0,y1,u);
      rect(x-9,y-5,18,10,e.line.color,2);
    }
  }
  technicalScene({id:'logic',name:'Logic Analyzer',starts:'dark',looks:LOOKS,font:mono,delay:.3,layout,base,paint:(a)=>{paint(a);if(a.c.GLOW)a.g.drawImage(scan(),20,20);}});
  // Scanlines over the phosphor screen
  let lines=null;
  function scan(){return lines??=painted(1040,1280,g=>{g.fillStyle='rgba(0,0,0,.16)';for(let y=0;y<1280;y+=4)g.fillRect(0,y,1040,2);});}
})();
