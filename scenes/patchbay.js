// Patchbay — a colour-coded routing sheet. Watch each note run from the
// input trace through its pitch jack to the output bus. The pulse is then
// printed in the bar record. Every two bars the busiest row gets more room.
(() => {
  const LOOKS = {
    dark:{
      PAPER:'#09090d', INK:'#f8f8ef', QUIET:'#b9b9c9', PANEL:'#0e0e15', RULE:'#32323d',
      DRUMS:'#ff9355', COLORS:['#ff5db9','#43e1fd','#ccf554','#ac99ff','#ff9955','#c1eff1','#f5e488','#89f5bd']
    },
    light:{
      PAPER:'#d5d3eb', INK:'#18142a', QUIET:'#493f63', PANEL:'#f6f4ff', RULE:'#c7c1d9',
      DRUMS:'#a4370f', COLORS:['#b50f62','#025bb6','#407106','#6924b4','#b8410a','#01695c','#7e4f00','#ae2f30']
    }
  };
  const face='Arial, Helvetica, sans-serif', mono='Consolas, monospace';
  const pin=492, out=948, bottom=963;
  function layout(m) {
    const n=m.channels.length;
    const bands=Array.from({length:Math.max(1,Math.ceil(m.total/2))},(_,j)=>{
      const counts=m.channels.map(l=>countUntil(l.events,2*j+2-1e-6,'pos')-countUntil(l.events,2*j-1e-6,'pos'));
      const peak=Math.max(...counts), lead=counts.indexOf(peak);
      const extra=n>1&&peak ? Math.min(163, Math.max(0,900-n*118)):0;
      const row=(bottom-55-extra)/n;
      let y=55;
      const boxes=[];
      for(let i=n-1;i>=0;i--){
        const h=row+(i===lead?extra:0);
        boxes[i]={y,h:h-10};
        y+=h;
      }
      return boxes;
    });
    m.box=(l,t)=>{
      const pos=m.barPos(t)/2;
      const j=clamp(Math.floor(pos),0,bands.length-1);
      const a=bands[Math.max(0,j-1)][l.i],b=bands[j][l.i];
      const k=easeInOut((pos-j)*18);
      const y=lerp(a.y,b.y,k),h=lerp(a.h,b.h,k);
      const cap=Math.min(48,h*.32), mid=y+(cap+h)/2;
      return {y,h,cap,mid,range:Math.max(1,(h-cap)-Math.min(50,(h-cap)*.32))};
    };
    for(const l of m.channels){
      for(const p of l.spots){
        p.place=t=>{
          const {mid,range}=m.box(l,t);
          return [pin,mid+range*(.5-p.fraction)];
        };
        [p.x,p.y]=p.place(0);
      }
    }
    const seen=new Set();
    m.print=[];
    for(const e of m.events){
      const key=Math.floor(e.p.fraction*23)+':'+e.line.i+':'+Math.floor(e.pos/m.total*465);
      if(seen.has(key))continue;
      m.print.push(e);seen.add(key);
    }
  }
  function paint({g,m,t,c,text,path,rect,oval,clipRect,now,windowOf,state,drawChannel,flight,arrived,energy,voices}){
    const {INK,QUIET,PANEL,RULE}=c;
    text('PATCHBAY',16,19,32,INK,258,face,'left');
    text('IN',pin,20,23,QUIET,97,mono);
    text('OUT',out,20,23,QUIET,103,mono);
    const cursor=now/m.total, speed=528;
    drawChannel(l=>{
      const {y,h,cap,mid,range}=m.box(l,t), col=l.color;
      const a=countUntil(l.events,t,'arrival'), i=countUntil(l.events,t,'start');
      const latest=l.events[i-1], pulse=Math.exp(-13*(t-(l.events[a-1]?.arrival??-10)));
      const active=l.spots.filter(p=>state(p).power>.17).reverse();
      const names=active.filter(p=>{
        const {held,hit}=state(p);
        return (held&&l.kind!=='drum')||hit>.25;
      }).map(p=>p.label).join('  ');
      const lit=wordsOn(col,c.PAPER,INK);
      const small=cap<40;
      rect(15,y,1050,h,PANEL,0,col,2.4);
      rect(15,y,1050,cap,col);
      text(String(l.i+1).padStart(2,'0'),35,y+cap/2+1,cap*.6,lit,55,mono,'left');
      text(l.name.toUpperCase(),103,y+cap/2+1,cap*.68,lit,314,face,'left');
      text(l.kind==='voice'?(names?'VOICE':'—'):names||'—',461,y+cap/2+1,cap*.66,lit,339,mono,'left');
      text(a+' / '+l.events.length,1038,y+cap/2+1,cap*.56,lit,215,mono,'right');
      const sy=p=>mid+range*(.5-p.fraction);
      // A scrolling input trace puts duration, pitch and rhythm on the same axis.
      clipRect(18,y+cap,1044,h-cap-1,()=>{
        for(let b=Math.floor(now*4);b>=now*4-4;b--){
          const x=pin+(b/4-now)*speed;
          rect(x,y+cap,1.8,h-cap,b%4===0?QUIET:RULE);
        }
        const dy=Math.min(32,range/Math.max(1,l.spots.length)*.8);
        const hr=Math.max(3,Math.min(14,dy*.39));
        for(const p of l.spots)rect(22,sy(p),pin-21,1,RULE);
        if(l.kind==='voice'){
          voices.forEach((v,k)=>rect(25+k*32,mid-v*range/2,24,Math.max(2,v*range),col));
        }else for(const e of windowOf(l,now-1.08,now)){
          const v=sy(e.p),x=pin+(e.pos-now)*speed;
          const len=Math.max(5,(Math.min(now,e.stop)-e.pos)*speed-3);
          const height=hr*weight(e.n)*(1+.20*energy(l));
          if(l.kind==='drum'){
            const r=Math.min(14,height);
            if(e.p.name==='Kick')oval(x,v,r,col);
            else if(e.p.name==='Snare')path([[x,v-r],[x+r,v+r],[x-r,v+r]],col);
            else{rect(x-r,v-2,r*2,4,col);rect(x-2,v-r,4,r*2,col)}
          }else{
            rect(x,v-height,len,height*2,t<e.end?col:mix(PANEL,col,.67));
            rect(x,v-height,3,height*2,INK);
          }
        }
        // Orthogonal traces from each jack converge at a shared output.
        const radius=Math.min(12,(h-cap)*.07,Math.max(3,dy*.46));
        const route=p=>{
          const v=sy(p), bend=pin+147+Math.abs(.5-p.fraction)*311;
          return [[pin,v],[bend,v],[bend,mid],[out,mid]];
        };
        for(const p of l.spots){
          const v=sy(p);
          path(route(p),mix(PANEL,col,.26),2);
          oval(pin,v,radius,PANEL,col,2);
        }
        for(const p of active){
          const {hit,power}=state(p);
          const v=sy(p);
          path(route(p),col,2+power*3);
          oval(pin,v,radius*(1+.45*hit),col,INK,2);
          if(!small&&dy>=28&&Math.abs(v-mid)<(h-cap)*.5-14){
            rect(pin+24,v-13,78,26,PANEL);
            text(p.label,pin+63,v,22,col,76,mono);
          }
        }
        const strength=active.length?1:Math.exp(-14*(t-(latest?.start??-10)));
        const r=Math.min(28,(h-cap)*.24);
        oval(out,mid,r,PANEL,col,2+6*pulse);
        oval(out,mid,r*(.24+.56*pulse+.12*strength),col);
        path([[out+r,mid],[1036,mid]],col,2);
        path([[1029,mid-6],[1042,mid],[1029,mid+6]],col);
        for(let k=a;k<i;k++){
          const e=l.events[k], pts=route(e.p);
          let distance=flight(e)*(out-pin+Math.abs(mid-pts[0][1]));
          for(let q=1;q<4;q++){
            const [x0,y0]=pts[q-1],[x1,y1]=pts[q],len=Math.abs(x1-x0)+Math.abs(y1-y0);
            if(!len)continue;
            if(distance>len){distance-=len;continue}
            oval(lerp(x0,x1,distance/len),lerp(y0,y1,distance/len),9,INK,PANEL,2);
            break;
          }
        }
      });
    });
    // The full strip never changes scale when the patch rows trade places.
    text('OUTPUT  /  '+arrived+' HITS',15,997,25,INK,440,mono,'left');
    text('BAR  '+(Math.floor(now)+1)+' / '+Math.max(1,Math.ceil(m.total-.00001)),1044,997,25,QUIET,472,mono,'right');
    const x0=92,w=950,dh=244/m.channels.length;
    const row=l=>1037+(m.channels.length-1-l.i)*dh;
    rect(15,1035,1050,248,PANEL);
    for(let b=0;b<m.total;b+=Math.max(1,Math.ceil(m.total/32)))rect(x0+b*w/m.total,1035,1.4,248,RULE);
    for(const l of m.channels){
      rect(15,row(l),1050,1.4,RULE);
      text(String(l.i+1).padStart(2,'0'),50,row(l)+dh/2,22,l.color,54,mono);
    }
    for(const e of m.print){
      if(e.arrival>t)break;
      const range=dh*.74, cy=row(e.line)+dh/2+range*(.5-e.p.fraction);
      const h=Math.max(2,Math.min(dh*.21,range/e.line.spots.length)*(.75+.46*e.n.vel));
      const len=clamp(w*(e.stop-e.pos)/m.total-3,3,35);
      rect(x0+w*e.pos/m.total,cy-h/2,Math.min(len,(1-e.pos/m.total)*w+1),h,e.line.color);
      rect(x0+w*e.pos/m.total,cy-h*.65,2,h*1.3,INK);
    }
    rect(x0+cursor*w,1035,3,248,INK);
  }
  technicalScene({id:'patchbay',name:'Patchbay',starts:'dark',looks:LOOKS,font:face,delay:.32,layout,paint});
})();
