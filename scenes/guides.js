// Smart Guides — a design tool laying out the song two bars to a frame. Notes
// are rectangles on the frame: across is time, up is pitch, width is length and
// opacity is velocity. The newest attack is selected with its handles and size,
// and red measuring guides snap out to the note before it: the gap in time and
// the interval in semitones. Every note becomes a layer in the panel on the
// left, and every frame is kept as a page, so the pages strip is the whole song.
(() => {
  const LOOKS = {
    light:{
      PAPER:'#ffc9a6', PANEL:'#ffffff', CANVAS:'#ffc9a6', BOARD:'#ffffff', EDGE:'#f3dccd', INK:'#2a170e', QUIET:'#9a7562',
      SELECT:'#0d99ff', MEASURE:'#ff2d55', DRUMS:'#9747ff',
      COLORS:['#f24822','#0d99ff','#14ae5c','#ffa629','#9747ff','#00b5c4','#ff24bd','#8d9a00']
    },
    dark:{
      PAPER:'#3d1c12', PANEL:'#22110c', CANVAS:'#3d1c12', BOARD:'#170c08', EDGE:'#5c3223', INK:'#fff0e6', QUIET:'#c99a84',
      SELECT:'#2aa4ff', MEASURE:'#ff4d6d', DRUMS:'#b285ff',
      COLORS:['#ff6a47','#2aa4ff','#3dd68c','#ffb84d','#b285ff','#2fd2e0','#ff5ccf','#c2d040']
    }
  };
  const ui='"Segoe UI", Inter, Arial, sans-serif';
  const LW=262, AX0=296, AX1=1058, AY0=110, AY1=930;

  function layout(m) {
    const rows=m.spots.length, rh=(AY1-AY0-36)/rows;
    m.rh=rh;
    for(const p of m.spots){
      p.y=AY0+18+rh*(p.row+.5);
      p.place=t=>[xOf(m.barPos(t),m.barPos(t)),p.y];
      p.x=(AX0+AX1)/2;
    }
    m.phrases=Math.max(1,Math.ceil(m.total/2-1e-6));
    m.pages=Array.from({length:m.phrases},(_,i)=>painted(200,120,g=>{
      for(const e of m.events){
        if(e.pos<2*i||e.pos>=2*i+2)continue;
        g.fillStyle=e.line.color;
        g.fillRect((e.pos/2-i)*200,(e.p.y-AY0)/(AY1-AY0)*120,Math.max(2,(e.stop-e.pos)/2*200),Math.max(2,120/m.spots.length*.7));
      }
    }));
  }
  const xOf=(pos,now)=>{const ph=Math.floor(now/2)*2;return AX0+20+(pos-ph)/2*(AX1-AX0-40);};

  function base({g,c}) {
    g.fillStyle=mix(c.CANVAS,c.INK,.14);
    for(let y=8;y<1320;y+=24)for(let x=8;x<1080;x+=24)g.fillRect(x,y,2.5,2.5);
  }

  function paint({g,m,c,t,f,now,text,rect,oval,path,clipRect,drawChannel,state,moving,flight,played,arrived,voices}) {
    const {PANEL,CANVAS,BOARD,EDGE,INK,QUIET,SELECT,MEASURE}=c;
    const ph=Math.floor(now/2), X=pos=>xOf(pos,now), group=techGroup(m,played), latest=group[0];
    const h=Math.min(m.rh*.82,40);

    // ---- toolbar ----
    // A floating toolbar
    rect(286,4,508,52,PANEL,26);
    [['▲',0],['#',1],['▢',2],['✎',3],['T',4]].forEach(([s,i])=>{
      if(i===0)rect(298,10,40,40,SELECT,20);
      text(s,318+i*48,31,21,i===0?'#ffffff':INK,30,ui);
    });
    text(fitText(g,'Frame '+(ph+1),200),770,31,20,INK,200,ui,'right','600');

    // ---- the canvas and this phrase's frame ----
    const flip=now/2-ph, cut=flip<.05?1-flip/.05:0;
    text('Bars '+(2*ph+1)+'–'+(2*ph+2),AX0,AY0-14,16,cut?SELECT:QUIET,300,ui,'left','normal');
    rect(AX0+8,AY0+10,AX1-AX0,AY1-AY0,mix(CANVAS,INK,.16),6);
    rect(AX0,AY0,AX1-AX0,AY1-AY0,BOARD,6);
    if(cut)rect(AX0-2,AY0-2,AX1-AX0+4,AY1-AY0+4,null,2,SELECT,2*cut);
    // Layout grid: beats
    for(let k=0;k<=8;k++)rect(X(2*ph+k/4),AY0,1,AY1-AY0,k%4?EDGE+'88':EDGE);
    clipRect(AX0,AY0,AX1-AX0,AY1-AY0,()=>drawChannel(l=>{
      const col=l.color;
      for(const e of l.events){
        if(e.stop<2*ph||e.pos>=2*ph+2)continue;
        const x0=X(e.pos), future=t<e.start, held=!future&&t<e.end, y=e.p.y;
        if(l.kind==='drum'){
          const s=Math.min(h*.5,12)*(future?.7:1+.5*Math.exp(-12*(t-e.start)));
          if(future){g.globalAlpha*=.35;techShape(g,e.p.name,x0,y,s,col);g.globalAlpha/=.35;}
          else techShape(g,e.p.name,x0,y,s,col);
          continue;
        }
        const x1=Math.max(x0+6,X(e.stop)-2), y0=y-h/2;
        if(future){g.setLineDash([4,3]);rect(x0,y0,x1-x0,h,null,h/2,mix(BOARD,col,.5),1.3);g.setLineDash([]);continue;}
        if(l.kind==='voice'){
          for(let i=0;i<voices.length;i++){const v=held?voices[i]:.3;rect(x0+i*(x1-x0)/voices.length,y-v*h/2,Math.max(2,(x1-x0)/voices.length-2),Math.max(2,v*h),col,1);}
          continue;
        }
        rect(x0,y0,x1-x0,h,mix(BOARD,col,held?1:.3+.5*e.n.vel),h/2,held?mix(col,INK,.2):mix(BOARD,col,.8),held?2:1);
        const size=Math.min(15,h*.6), name=e.p.label;
        g.font='600 '+size+'px '+ui;
        if(size>=9&&g.measureText(name).width+12<x1-x0)text(name,x0+6,y+.5,size,held?wordsOn(col,'#ffffff',INK):mix(col,INK,.45),x1-x0,ui,'left','600');
      }
    }));

    // ---- the selection, its size, and the measuring guides ----
    if(latest&&latest.pos>=2*ph){
      const pitched=group.filter(e=>e.line.kind!=='drum');
      if(pitched.length>1){
        const xs=pitched.map(e=>X(e.pos)), ys=pitched.map(e=>e.p.y);
        g.setLineDash([5,4]);
        rect(Math.min(...xs)-8,Math.min(...ys)-h/2-8,Math.max(...pitched.map(e=>X(e.stop)))-Math.min(...xs)+14,Math.max(...ys)-Math.min(...ys)+h+16,null,3,SELECT,1.2);
        g.setLineDash([]);
      }
      const e=latest, x0=X(e.pos), x1=e.line.kind==='drum'?x0+14:Math.max(x0+6,X(e.stop)-2), y0=e.p.y-h/2-(e.line.kind==='drum'?3:0), hh=e.line.kind==='drum'?h+6:h;
      const bx=e.line.kind==='drum'?x0-7:x0;
      rect(bx,y0,x1-bx,hh,null,0,SELECT,2);
      for(const [hx,hy] of [[bx,y0],[x1,y0],[bx,y0+hh],[x1,y0+hh],[(bx+x1)/2,y0],[(bx+x1)/2,y0+hh]])rect(hx-4,hy-4,8,8,'#ffffff',0,SELECT,1.5);
      const label=e.line.kind==='pitch'?techLength(e)+' × '+e.p.label:e.line.kind==='drum'?e.p.name:'Vocals';
      g.font='600 14px '+ui;
      const w=g.measureText(label).width+14, ly=y0+hh+16<AY1-6?y0+hh+16:y0-16;
      rect(clamp((bx+x1)/2-w/2,AX0,AX1-w),ly-11,w,22,SELECT,4);
      text(label,clamp((bx+x1)/2,AX0+w/2,AX1-w/2),ly,14,'#ffffff',w,ui,'center','600');
      // Guides grow out after the attack, then fade
      const before=e.line.events[e.j-1], age=t-e.start, grow=easeOut(clamp(age/.22,0,1)), fade=clamp(1-(age-.9)/.4,0,1);
      if(before&&before.start<e.start-.02&&fade>0&&e.line.kind==='pitch'){
        const xb=X(before.pos), semis=e.n.pitch-before.n.pitch;
        g.globalAlpha=fade;
        if(xb>=AX0){
          const y=e.p.y, xs=lerp(x0,xb,grow);
          path([[x0,y],[xs,y]],MEASURE,3);
          path([[xb,before.p.y],[xb,y]],MEASURE+'88',1);
          if(grow>.95){
            const gap=techLength({pos:before.pos,stop:e.pos});
            g.font='700 18px '+ui;
            const w2=g.measureText(gap).width+12;
            rect((x0+xb)/2-w2/2,y-h/2-34,w2,28,MEASURE,14);
            text(gap,(x0+xb)/2,y-h/2-20,18,'#ffffff',w2,ui,'center','700');
          }
        }
        if(semis){
          const ya=before.p.y, yb=e.p.y, ym=lerp(yb,ya,grow), xg=x0-10;
          path([[xg,yb],[xg,ym]],MEASURE,3);
          path([[xg-7,ya],[xg+7,ya]],MEASURE,3);
          if(grow>.95){
            const iv=(semis>0?'+':'−')+Math.abs(semis)+' st';
            g.font='700 18px '+ui;
            const w2=g.measureText(iv).width+12;
            rect(xg-w2-8,(ya+yb)/2-14,w2,28,MEASURE,14);
            text(iv,xg-w2/2-8,(ya+yb)/2,18,'#ffffff',w2,ui,'center','700');
          }
        }
        g.globalAlpha=1;
      }
    }

    // ---- layers ----
    rect(10,70,LW-14,866,PANEL,18);
    text('Layers',28,96,18,INK,200,ui,'left','700');
    const order=[...m.channels].reverse(), per=(860)/order.length;
    const kids=clamp(Math.floor((per-38)/26),0,4), layerPos=new Map();
    order.forEach((l,k)=>{
      const y=104+k*per, n=countUntil(l.events,t,'arrival');
      layerPos.set(l,[200,y+14]);
      g.save();g.globalAlpha*=beside(l.part);
      text('▾',14,y+14,13,QUIET,14,ui,'left','normal');
      rect(32,y+6,16,16,null,2,l.color,1.8);
      text(l.name,56,y+14,16,INK,130,ui,'left','600');
      text(String(n),LW-14,y+14,15,QUIET,60,ui,'right','normal');
      for(let i=0;i<kids;i++){
        const e=l.events[n-1-i];
        if(!e)break;
        const yy=y+40+i*26, sel=group.includes(e);
        if(sel)rect(4,yy-12,LW-8,24,mix(PANEL,SELECT,.18),3);
        rect(44,yy-6,12,12,mix(PANEL,l.color,.5+.5*e.n.vel),2);
        text((l.kind==='pitch'?e.p.label:l.kind==='drum'?e.p.name:'Voice')+'  ·  '+techAt(e.pos),64,yy,14,sel?INK:QUIET,LW-74,ui,'left','normal');
      }
      g.restore();
    });

    // ---- design panel and pages ----
    rect(10,956,1060,356,PANEL,18);
    text('Design',28,984,18,INK,200,ui,'left','700');
    const fields=latest?[['X',techAt(latest.pos)],['Y',latest.line.kind==='pitch'?latest.p.label:latest.p.name],
      ['W',latest.line.kind==='pitch'?techLength(latest):'—'],['Opacity',Math.round(latest.n.vel*100)+'%']]:[];
    fields.forEach(([k,v],i)=>{
      const x=16+(i%2)*200, y=1010+Math.floor(i/2)*56;
      rect(x,y,186,44,mix(PANEL,c.PAPER,.6),5);
      text(k,x+12,y+22,14,QUIET,60,ui,'left','normal');
      text(v,x+176,y+22,19,INK,120,ui,'right','600');
    });
    if(latest){
      rect(16,1130,386,44,mix(PANEL,c.PAPER,.6),5);
      rect(28,1142,20,20,latest.line.color,3);
      text('Fill  ·  '+latest.line.name,58,1152,16,INK,330,ui,'left','normal');
    }
    text('Pages',430,984,18,INK,200,ui,'left','700');
    const cols=Math.min(m.phrases,6), rows=Math.ceil(m.phrases/cols), pw=(640-(cols-1)*10)/cols, phh=Math.min(pw*.62,(300-rows*24)/rows);
    const pagePos=new Map();
    for(let i=0;i<m.phrases;i++){
      const x=430+(i%cols)*(pw+10), y=1000+Math.floor(i/cols)*(phh+24);
      pagePos.set(i,[x,y,pw,phh]);
      rect(x,y,pw,phh,i>ph?mix(PANEL,c.PAPER,.4):BOARD,2,i===ph?SELECT:EDGE,i===ph?2:1);
      text(String(i+1),x+4,y+phh+11,12,i===ph?SELECT:QUIET,40,ui,'left','normal');
    }
    // Each page is drawn once; a page shows the notes that have arrived on it
    const next=m.events[arrived], upto=next?next.pos:Infinity;
    for(let i=0;i<m.phrases&&2*i<upto;i++){
      const [x,y,w,hh]=pagePos.get(i), img=m.pages[i], part=clamp((upto-2*i)/2,0,1);
      if(part>0)g.drawImage(img,0,0,img.width*part,img.height,x+3,y+3,(w-6)*part,hh-6);
    }
    // Each note travels into its layer
    for(const e of moving){
      const [lx,ly]=layerPos.get(e.line)||[100,500], u=easeInOut(flight(e));
      const x=lerp(X(e.pos),lx,u), y=lerp(e.p.y,ly,u);
      rect(x-7,y-5,14,10,e.line.color,2,PANEL,1.2);
    }
  }
  technicalScene({id:'guides',name:'Smart Guides',starts:'light',looks:LOOKS,font:ui,delay:.32,layout,base,paint});
})();
