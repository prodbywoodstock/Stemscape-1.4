// Glyph — a font editor that draws one letter per bar. On the canvas the
// current bar is the letter's width and the pitches are its guide lines. Each
// attack sets an on-curve point, its handle is pulled out for as long as the
// note is held, and each stem's points join into a contour that closes on the
// baseline. Drums are anchors and the voice is a stroke-weight sample. Every
// point is copied into its bar's cell in the glyph set below, so the finished
// loop is a whole alphabet drawn by the song.
(() => {
  const LOOKS = {
    light:{
      PAPER:'#efe6d3', PANEL:'#efe6d3', INK:'#17120c', QUIET:'#8a7d68', GUIDE:'#dccfb6',
      METRIC:'#d11f2c', SELECT:'#d11f2c', DRUMS:'#a8580a',
      COLORS:['#d11f2c','#1d4fb8','#0f7a4d','#b8620a','#6a35b5','#0a7684','#b02e6e','#5b6b0c']
    },
    dark:{
      PAPER:'#110e0a', PANEL:'#110e0a', INK:'#efe6d3', QUIET:'#8f846f', GUIDE:'#2c261d',
      METRIC:'#ff4a3a', SELECT:'#ff4a3a', DRUMS:'#ffad4a',
      COLORS:['#ff4a3a','#6f9dff','#3fd19a','#ffa040','#b08cff','#3fcfe0','#ff7ab4','#c4d84a']
    }
  };
  const ui='"Segoe UI", Arial, sans-serif', serif='Georgia, "Times New Roman", serif', mono='Consolas, monospace';
  const CX0=196, CX1=958, CT=168, CB=772;
  const letter=i=>i<26?String.fromCharCode(65+i):i<52?String.fromCharCode(97+i-26):String(i-51);

  function layout(m) {
    const pitched=m.spots.filter(p=>p.line.kind==='pitch').sort((a,b)=>b.pitch-a.pitch||a.line.i-b.line.i);
    const step=(CB-CT)/Math.max(1,pitched.length-1||1);
    pitched.forEach((p,i)=>{p.y=pitched.length===1?(CT+CB)/2:CT+i*step;});
    m.pitched=pitched;
    m.barCount=Math.max(1,Math.ceil(m.total-1e-6));
    m.per=Math.ceil(m.barCount/24);
    m.cells=Math.ceil(m.barCount/m.per);
    m.done=Array.from({length:m.cells},(_,i)=>Math.max(-1,...m.events.filter(e=>e.line.kind==='pitch'&&Math.floor(Math.floor(e.pos)/m.per)===i).map(e=>e.arrival)));
    m.full=m.done.map((_,i)=>painted(240,270,g=>letterOf(g,m,i,0,0,240,270,Infinity,m.palette.INK)));
    for(const p of m.spots){
      if(p.line.kind==='drum')p.y=CB+44;
      if(p.line.kind==='voice')p.y=CT-38;
      p.place=t=>{const now=m.barPos(t);return [CX0+(now-Math.floor(now))*(CX1-CX0),p.y];};
      p.x=(CX0+CX1)/2;
    }
  }
  // One stem's contour in one bar, as points: [x, y, event]
  function contour(l,b,until,X) {
    const pts=[];
    for(const e of l.events){
      if(e.pos<b)continue;
      if(e.pos>=b+1||e.start>until)break;
      pts.push([X(e.pos-b),e.p.y,e]);
    }
    return pts;
  }
  function trace(g,pts,closeY) {
    g.beginPath();
    pts.forEach(([x,y],i)=>{
      if(!i){g.moveTo(x,y);return;}
      const [px,py]=pts[i-1], mid=(px+x)/2;
      if(x-px<1)g.lineTo(x,y); else g.bezierCurveTo(mid,py,mid,y,x,y);
    });
    if(closeY!==undefined&&pts.length){g.lineTo(pts.at(-1)[0],closeY);g.lineTo(pts[0][0],closeY);g.closePath();}
  }

  // One glyph cell: the bars it holds, every stem's arrived points closed on the baseline
  function letterOf(g,m,i,x0,cy,w,ch,until,ink) {
    const ix=w*.05, iy=ch*.05, sx=u=>x0+ix+u*(w-2*ix), sy=y=>cy+iy+(y-CT)/(CB-CT)*(ch-2*iy);
    g.beginPath();
    for(let bar=i*m.per;bar<Math.min(m.barCount,(i+1)*m.per);bar++){
      for(const l of m.channels){
        if(l.kind!=='pitch')continue;
        const pts=contour(l,bar,until,v=>v).filter(q=>q[2].arrival<=until);
        if(!pts.length)continue;
        const k=(bar-i*m.per)/m.per, wpx=1/m.per;
        pts.forEach(([v,y],j)=>{const xx=sx(k+v*wpx),yy=sy(y);j?g.lineTo(xx,yy):g.moveTo(xx,yy);});
        g.lineTo(sx(k+pts.at(-1)[0]*wpx),sy(CB));g.lineTo(sx(k+pts[0][0]*wpx),sy(CB));g.closePath();
      }
    }
    g.fillStyle=ink;g.fill('evenodd');
  }

  function paint({g,m,c,t,f,now,text,rect,oval,path,drawChannel,moving,flight,played,voices}) {
    const {INK,QUIET,GUIDE,METRIC,SELECT}=c;
    const b=Math.floor(now), X=u=>CX0+u*(CX1-CX0), cellOf=bar=>Math.floor(bar/m.per), u=now-b;
    const latest=techGroup(m,played)[0];
    const family=(f.info?.title||'Song').split(/\s+/)[0];

    // ---- a type specimen: the family name, set big ----
    text(family+' Sans',22,44,58,INK,700,serif,'left');
    text('REGULAR · BAR '+String(b+1).padStart(2,'0'),1060,50,18,QUIET,340,serif,'right','normal');
    rect(22,92,1036,2,INK);

    // ---- the letter of this bar, filled in ink: the giant thing on the page ----
    const name=letter(cellOf(b));
    text(name,100,CT+92,190,METRIC,190,serif,'center','normal');
    rect(CX0,CB,CX1-CX0,2,METRIC);
    rect(CX0,CT-1,CX1-CX0,1,METRIC);
    text('baseline',CX1+8,CB+16,15,METRIC,110,serif,'left','italic');
    text('ascender',CX1+8,CT-14,15,METRIC,110,serif,'left','italic');
    const labelled=m.pitched.length<=26;
    m.pitched.forEach((p,i)=>{
      if(i&&i<m.pitched.length-1)rect(CX0,p.y,CX1-CX0,1,GUIDE);
      if(labelled)text(p.label,CX1+8,p.y,13,QUIET,100,mono,'left','normal');
    });
    for(let q=1;q<4;q++)rect(X(q/4),CT,1,CB-CT,GUIDE);
    g.beginPath();
    for(const l of m.channels){
      if(l.kind!=='pitch')continue;
      const pts=contour(l,b,t,X);
      if(!pts.length)continue;
      pts.forEach(([x,y],j)=>{if(!j){g.moveTo(x,y);return;}const [px,py]=pts[j-1],mid=(px+x)/2;x-px<1?g.lineTo(x,y):g.bezierCurveTo(mid,py,mid,y,x,y);});
      g.lineTo(pts.at(-1)[0],CB);g.lineTo(pts[0][0],CB);g.closePath();
    }
    g.fillStyle=INK;g.fill('evenodd');
    rect(X(u)-1,CT-30,2,CB-CT+60,SELECT);
    // The outlines on top, in each stem's colour, with their points and handles
    drawChannel(l=>{
      const col=l.color;
      if(l.kind==='drum'){
        for(const e of l.events){
          if(e.pos<b)continue;
          if(e.pos>=b+1)break;
          const x=X(e.pos-b), future=t<e.start, pop=future?0:Math.exp(-12*(t-e.start));
          techShape(g,e.p.name,x,CB+40-(e.p.name==='Hat'?16:e.p.name==='Snare'?6:-4),(6+4*pop)*(future?.7:1),future?mix(c.PAPER,col,.35):col);
        }
        return;
      }
      if(l.kind==='voice'){
        voices.forEach((v,i)=>rect(X(u)-voices.length*7+i*14,CT-24-v*30,9,Math.max(2,v*30),col));
        return;
      }
      const all=contour(l,b,Infinity,X), done=all.filter(q=>q[2].start<=t);
      for(const [x,y,e] of all)if(e.start>t){g.setLineDash([3,3]);rect(x-6,y-6,12,12,null,0,mix(c.PAPER,col,.5),1.4);g.setLineDash([]);}
      if(!done.length)return;
      trace(g,done);g.strokeStyle=col;g.lineWidth=3;g.stroke();
      for(const [x,y,e] of done){
        const held=t<e.end, hx=X(Math.min(held?u:e.stop-b,1));
        if(hx-x>3){path([[x,y],[hx,y]],col,1.6);oval(hx,y,6,held?col:c.PAPER,col,2);}
        const pop=Math.exp(-12*(t-e.start)), s=6+3*e.n.vel+5*pop;
        rect(x-s,y-s,2*s,2*s,col,0,c.PAPER,2);
      }
    });
    if(latest&&latest.line.kind==='pitch'&&latest.pos>=b){
      const x=X(latest.pos-b), y=latest.p.y;
      rect(x-14,y-14,28,28,null,0,SELECT,2.5);
    }

    // ---- the point, as one specimen caption ----
    rect(22,852,1036,1,INK);
    if(latest){
      const parts=[[latest.line.name.toUpperCase(),latest.line.color],['  X ',QUIET],[techAt(latest.pos),INK],['  Y ',QUIET],[latest.line.kind==='pitch'?latest.p.label:latest.p.name,INK],
        ['  HANDLE ',QUIET],[latest.line.kind==='pitch'?techLength(latest):'—',INK],['  WEIGHT ',QUIET],[String(techVel(latest)),INK]];
      g.font='22px '+serif;g.textAlign='left';
      let x=22;
      for(const [s_,col] of parts){g.fillStyle=col;g.fillText(s_,x,882);x+=g.measureText(s_).width;}
    }
    rect(22,908,1036,1,INK);

    // ---- the alphabet so far ----
    const cols=Math.min(m.cells,8), rows=Math.ceil(m.cells/cols);
    const cw=1036/cols, ch=Math.min(cw*1.3,(380-rows*56)/rows), here=cellOf(b), cellPos=new Map();
    for(let i=0;i<m.cells;i++){
      const x0=22+(i%cols)*cw+cw*.1, w=cw*.8, cy=930+Math.floor(i/cols)*(ch+56);
      cellPos.set(i,[x0,cy,w,ch]);
      rect(x0,cy+ch*.95,w,1,i===here?METRIC:GUIDE);
      text(letter(i),x0+w/2,cy+ch+28,Math.min(40,cw*.32),i===here?METRIC:i>here?GUIDE:INK,w,serif,'center','normal');
      if(i>here)continue;
      if(t>=m.done[i])g.drawImage(m.full[i],x0,cy,w,ch);
      else letterOf(g,m,i,x0,cy,w,ch,t,INK);
    }
    // Each point is copied into its letter
    for(const e of moving){
      if(e.line.kind!=='pitch')continue;
      const cell=cellPos.get(cellOf(Math.floor(e.pos)));
      if(!cell)continue;
      const [x0,cy,w,chh]=cell, q=easeInOut(flight(e));
      const xa=X(clamp(e.pos-b,0,1)), ya=e.p.y, xb=x0+w*(.05+.9*((e.pos/m.per)%1)), yb=cy+chh*.05+(e.p.y-CT)/(CB-CT)*chh*.9;
      const x=lerp(xa,xb,q), y=lerp(ya,yb,q)-Math.sin(q*Math.PI)*60;
      rect(x-6,y-6,12,12,e.line.color,0,c.PAPER,1.5);
    }
  }
  technicalScene({id:'glyph',name:'Glyph',starts:'light',looks:LOOKS,font:serif,delay:.38,layout,paint});
})();
