// Commit Graph — the song as version history. Every attack is a commit on its
// stem's branch, placed at its pitch, and a chord is a merge of several commits.
// The diff shows what the newest commit changed: + the notes that started, − the
// notes that ended since the commit before. Each commit then drops into the
// activity grid, one column per bar and one row per beat.
(() => {
  const LOOKS = {
    dark:{
      PAPER:'#170e33', PANEL:'#221650', RULE:'#3a2b70', INK:'#f3eeff', QUIET:'#a397d6',
      ADD:'#53ffb0', DEL:'#ff5d8f', ADDBG:'#173f45', DELBG:'#3f1640', HEAD:'#ffd166', DRUMS:'#ffd166',
      LEVEL:['#2a1d5c','#45309a','#6c4fe0','#a487ff','#e0d4ff'],
      COLORS:['#4fd6ff','#ff6ad5','#53ffb0','#ffb057','#b69cff','#ff6b6b','#e8ff5a','#7affea']
    },
    light:{
      PAPER:'#e9e1ff', PANEL:'#f8f5ff', RULE:'#cfc2f5', INK:'#1c1240', QUIET:'#6a5ca6',
      ADD:'#0b8a55', DEL:'#c8174f', ADDBG:'#d4f5e6', DELBG:'#fbdbe6', HEAD:'#a86b00', DRUMS:'#a86b00',
      LEVEL:['#ddd3fb','#bba8f6','#8f72ec','#6343d4','#3a1fa0'],
      COLORS:['#0a7fc2','#c2189c','#0b8a55','#c46a00','#6a3fd6','#c8323a','#6f7f00','#00857a']
    }
  };
  const ui='"Segoe UI", Arial, sans-serif', mono='Consolas, "Courier New", monospace';
  const G0=176, G1=1062, HEAD=790, SCALE=330, TOP=104, BOT=700, GT=TOP-14, GH=BOT-TOP+28;
  const hash=e=>((((e.j+1)*2654435761)^((e.line.i+3)*40503)^(Math.round(e.start*1000)*97))>>>0).toString(16).padStart(8,'0').slice(0,7);

  function layout(m) {
    const order=[...m.channels].reverse(), lh=(BOT-TOP)/order.length;
    order.forEach((l,k)=>{
      l.y0=TOP+k*lh; l.lh=lh; l.mid=l.y0+lh/2;
      const pad=Math.min(18,lh*.2);
      for(const p of l.spots){
        p.x=HEAD;
        p.y=l.kind==='voice' ? l.mid : l.y0+pad+(1-p.fraction)*(lh-2*pad);
      }
      // A chord is one merge: the attacks of a stem that start together
      l.groups=[];
      for(const e of l.events){
        const last=l.groups.at(-1);
        if(last&&e.start-last[0].start<.03)last.push(e); else l.groups.push([e]);
        e.group=l.groups.at(-1);
      }
    });
    const B=Math.max(1,Math.ceil(m.total-1e-6));
    m.per=Math.ceil(B/36); m.cols=Math.ceil(B/m.per); m.barCount=B;
    const counts=new Map();
    for(const e of m.events){
      e.cell=Math.floor(Math.floor(e.pos)/m.per)*4+clamp(Math.floor(e.pos%1*4),0,3);
      counts.set(e.cell,(counts.get(e.cell)||0)+1);
    }
    m.most=Math.max(1,...counts.values());
  }

  function paint({g,m,c,t,f,now,text,rect,oval,path,clipRect,windowOf,drawChannel,moving,flight,played,arrived,voices}) {
    const {PANEL,RULE,INK,QUIET,ADD,DEL,ADDBG,DELBG,HEAD:HC,LEVEL}=c;
    const px=pos=>HEAD+(pos-now)*SCALE, lo=now-(HEAD-G0)/SCALE, hi=now+(G1-HEAD)/SCALE;
    const group=techGroup(m,played), latest=group[0];

    // ---- the branch graph ----
    text('⎇ main',18,34,34,INK,220,ui,'left');
    text(fitText(g,(f.info?.title||'song')+'.mid',360),18,70,20,QUIET,380,mono,'left','normal');
    text(String(arrived),1062,40,78,HC,320,ui,'right');
    g.font='bold 78px '+ui;
    text('commits',1062-g.measureText(String(arrived)).width-14,56,20,QUIET,160,ui,'right','normal');
    for(const l of m.channels){
      g.setLineDash([2,6]);rect(18,l.y0+l.lh,1044,1,RULE);g.setLineDash([]);
      const pill=Math.min(28,l.lh*.42), y=l.mid-(l.lh>56?10:0);
      rect(20,y-pill/2,148,pill,mix(PANEL,l.color,.16),pill/2,l.color,1.5);
      text(l.name.toLowerCase(),94,y+1,Math.min(19,pill*.7),l.color,128,mono);
      if(l.lh>56)text(countUntil(l.events,t,'start')+' commits',94,y+pill/2+12,15,QUIET,140,mono,'center','normal');
    }
    clipRect(G0,GT,G1-G0,GH,()=>{
      for(let k=Math.floor(lo*4);k<=hi*4;k++){
        if(k<0)continue;
        const x=px(k/4);
        rect(x,GT,1,GH,k%4?RULE+'66':RULE);
        if(k%4===0)text(String(k/4+1).padStart(2,'0'),x+6,GT+12,15,QUIET,40,mono,'left','normal');
      }
      drawChannel(l=>{
        const col=l.color, seen=windowOf(l,lo-.4,hi+.05);
        const first=seen[0]?l.events[seen[0].j-1]:null, list=first?[first,...seen]:seen;
        // Links between commits, git style: out flat, then curve into the next pitch
        if(l.kind==='pitch')for(let i=1;i<list.length;i++){
          const a=list[i-1].group[0], b=list[i];
          if(b.group[0]!==b||a===b)continue;
          const xa=px(a.pos), xb=px(b.pos), future=t<b.start;
          g.beginPath();
          g.moveTo(xa,a.p.y);
          g.bezierCurveTo(lerp(xa,xb,.55),a.p.y,lerp(xa,xb,.45),b.p.y,xb,b.p.y);
          if(future){g.strokeStyle=mix(c.PAPER,col,.35);g.lineWidth=1.5;g.setLineDash([4,5]);g.stroke();g.setLineDash([]);}
          else{g.strokeStyle=col;g.globalAlpha*=.2;g.lineWidth=12;g.stroke();g.globalAlpha/=.2;g.lineWidth=4;g.stroke();}
        }
        for(const e of seen){
          const x=px(e.pos), y=e.p.y, future=t<e.start, held=!future&&t<e.end;
          if(l.kind==='drum'){
            techShape(g,e.p.name,x,y,Math.min(9,l.lh*.12)*(future?.7:1)*(1+.6*Math.exp(-12*(t-e.start))*!future),future?mix(PANEL,col,.35):col);
            continue;
          }
          if(l.kind==='voice'){
            const w=Math.max(6,(e.stop-e.pos)*SCALE-3);
            for(let i=0;i<10;i++){
              const ht=Math.min(l.lh*.6,30)*(held?voices[i]:.4*e.n.vel);
              rect(x+i*w/10,y-ht/2,Math.max(2,w/14),Math.max(2,ht),future?mix(PANEL,col,.3):col);
            }
            continue;
          }
          // The note's life: a slim bar for its length, bright up to now while it is held
          const w=Math.max(4,(e.stop-e.pos)*SCALE);
          rect(x,y-2,w,4,mix(c.PAPER,col,future?.18:.42));
          if(held)rect(x,y-3.5,Math.min(w,px(now)-x),7,col,3);
          const r=(6+5*e.n.vel)*(1+.5*Math.exp(-12*Math.max(0,t-e.start))*!future);
          if(future){g.setLineDash([3,3]);oval(x,y,r,c.PAPER,mix(c.PAPER,col,.55),1.5);g.setLineDash([]);}
          else oval(x,y,r,col,c.PAPER,2.5);
          // A merge: the chord's commits joined into one node
          if(e.group.length>1&&e.group[0]===e){
            const ys=e.group.map(q=>q.p.y), y0=Math.min(...ys), y1=Math.max(...ys);
            rect(x-1.5,y0,3,y1-y0,future?mix(PANEL,col,.35):col);
            if(!future)oval(x,y0,r+5,null,col,2);
          }
          if(l.lh>=60&&!future&&t-e.start<.6){
            const name=e.p.label;
            g.font='bold 15px '+mono;
            if(g.measureText(name).width+10<Math.max(30,w))text(name,x+10,y-12,15,col,w,mono,'left');
          }
        }
      });
      rect(HEAD-1,GT,2,GH,HC);
    });
    path([[HEAD-9,GT],[HEAD+9,GT],[HEAD,GT+12]],HC);
    if(latest&&t-latest.start<1.2){
      const x=px(latest.pos)+14, y=Math.max(90,latest.p.y-24), label=hash(latest)+' '+latest.line.name.toLowerCase();
      g.font='bold 15px '+mono;
      const w=Math.min(250,g.measureText(label).width+16);
      if(x+w<G1){rect(x,y-12,w,24,mix(PANEL,HC,.2),4,HC,1);text(label,x+8,y,15,INK,w-12,mono,'left');}
    }

    // ---- the diff of the newest commit ----
    rect(10,676,1060,330,PANEL,18);
    if(!latest){text('nothing to commit, working tree clean',30,840,22,QUIET,1000,mono,'left','normal');}
    else{
      const before=m.events[played-1-group.length], since=before?before.start:-1;
      const dels=[];
      for(let i=played-1;i>=0&&i>played-160;i--){
        const e=m.events[i];
        if(e.line.kind!=='drum'&&e.end>since&&e.end<=latest.start+.03)dels.push(e);
      }
      dels.sort((a,b)=>b.p.pitch-a.p.pitch);
      text('commit '+hash(latest),28,698,20,HC,240,mono,'left');
      text('bar '+techAt(latest.pos),300,698,20,QUIET,200,mono,'left','normal');
      text('+'+group.length,960,700,34,ADD,110,ui,'right');
      text('−'+dels.length,1052,700,34,DEL,90,ui,'right');
      const lines=[{hunk:true},...group.map(e=>({e,add:true})),...dels.map(e=>({e,add:false}))];
      const rows=Math.min(lines.length,8), age=t-latest.start;
      for(let i=0;i<rows;i++){
        const L=lines[i], y=726+i*34, slide=(1-easeOut(clamp(age/.18,0,1)))*24;
        if(i===7&&lines.length>8){text('… '+(lines.length-7)+' more',30,y+17,18,QUIET,400,mono,'left','normal');break;}
        if(L.hunk){text('@@ '+techAt(latest.pos)+' @@  '+group.map(e=>e.line.name).filter((v,k,a)=>a.indexOf(v)===k).join(', '),30,y+17,18,mix(QUIET,HC,.4),1000,mono,'left','normal');continue;}
        const {e}=L, bg=L.add?ADDBG:DELBG, fg=L.add?ADD:DEL;
        rect(12,y,1056,32,bg);
        if(L.add&&age<.3){g.globalAlpha=.5*(1-age/.3);rect(12,y,1056,32,fg);g.globalAlpha=1;}
        rect(12,y,5,32,e.line.color);
        text(L.add?'+':'−',36+slide,y+16,22,fg,24,mono);
        const name=e.line.name.padEnd(9).slice(0,9);
        const body=e.line.kind==='drum' ? `${name} ${e.p.name.padEnd(6)} vel ${techVel(e)}`
          : e.line.kind==='voice' ? `${name} ${L.add?'sings':'rests'}  vel ${techVel(e)}`
          : L.add ? `${name} ${e.p.label.padEnd(5)} vel ${String(techVel(e)).padStart(3)}  ${techLength(e)}`
          : `${name} ${e.p.label.padEnd(5)} held ${techLength(e)}`;
        text(body,62+slide,y+16,20,INK,980,mono,'left','normal');
      }
    }

    // ---- commit activity: one column per bar, one row per beat ----
    const top=1030, x0=78, cell=Math.min(50,(1048-x0)/m.cols-4), stepX=cell+4;
    text('commit activity',20,top,20,INK,300,ui,'left');
    text('bars 1–'+m.barCount+(m.per>1?'  ('+m.per+' per column)':''),1060,top,16,QUIET,500,mono,'right','normal');
    for(let r=0;r<4;r++)text(String(r+1),56,top+34+r*stepX+cell/2,15,QUIET,30,mono,'right','normal');
    const counts=new Map();
    for(let i=0;i<arrived;i++){const k=m.events[i].cell;counts.set(k,(counts.get(k)||0)+1);}
    const here=Math.floor(Math.floor(now)/m.per)*4+clamp(Math.floor(now%1*4),0,3);
    for(let col=0;col<m.cols;col++)for(let r=0;r<4;r++){
      const k=col*4+r, n=counts.get(k)||0, x=x0+col*stepX, y=top+34+r*stepX;
      const level=n?1+Math.min(3,Math.floor(n/m.most*4-1e-9)):0;
      rect(x,y,cell,cell,LEVEL[level],cell*.22);
      if(k===here)rect(x-3,y-3,cell+6,cell+6,null,cell*.26,HC,2.5);
    }
    const ly=top+34+4*stepX+18;
    text('Less',880,ly,15,QUIET,60,mono,'right','normal');
    LEVEL.forEach((v,i)=>rect(890+i*20,ly-8,16,16,v,4));
    text('More',1000,ly,15,QUIET,60,mono,'left','normal');
    // Each commit travels from its node to its cell
    for(const e of moving){
      const u=easeInOut(flight(e)), k=e.cell, col=Math.floor(k/4), r=k%4;
      const xa=clamp(px(e.pos),G0,G1), ya=e.p.y, xb=x0+col*stepX+cell/2, yb=top+34+r*stepX+cell/2;
      const x=lerp(xa,xb,u), y=lerp(ya,yb,u)-Math.sin(u*Math.PI)*40;
      oval(x,y,6,e.line.color,PANEL,2);
    }
  }
  technicalScene({id:'commit',name:'Commit Graph',starts:'dark',looks:LOOKS,font:ui,delay:.34,layout,paint});
})();
