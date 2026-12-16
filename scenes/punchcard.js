// Punchcard — a continuous paper form. The die punches each sounding row
// under the fixed rule. The verifier reads the last group of punches and
// files a miniature of the finished strip, one section per bar.
(() => {
  const LOOKS = {
    light:{
      PAPER:'#e8edf2', CARD:'#fffef9', INK:'#151a23', QUIET:'#495869', RULE:'#c9d1da',
      STRIPE:'#eef3f6', MARK:'#d43820', SELECT:'#ffdf77', DRUMS:'#87460f',
      COLORS:['#da3923','#2355c2','#00715d','#962c89','#623abc','#006a89','#a04916','#5d6822']
    },
    dark:{
      PAPER:'#171c24', CARD:'#212834', INK:'#f8f6e8', QUIET:'#b2c2d0', RULE:'#485564',
      STRIPE:'#28313e', MARK:'#ff906c', SELECT:'#78602c', DRUMS:'#ffb766',
      COLORS:['#ff835f','#7facff','#59dec5','#eb86d7','#bcabff','#90e3ff','#f8c271','#a8e68b']
    }
  };
  const face='Consolas, "Courier New", monospace', ui='Arial, sans-serif';
  const left=130, right=1010, reader=626, top=176, bottom=760;
  const pad=(n,w=2)=>String(n).padStart(w,'0');
  function layout(m) {
    // Separate addresses even when two stems play the same pitch.
    m.step=(bottom-top)/m.spots.length;
    for(const p of m.spots){
      p.x=reader;
      p.y=top+m.step*(p.row+.5);
    }
    m.scale=16*32;
    m.bars=Math.max(1,Math.ceil(m.total-.0001));
    m.group=Math.ceil(m.bars/8);
    m.cards=Array.from({length:Math.ceil(m.bars/m.group)},()=>[]);
    // The deck shows a bounded number of ink impressions on each slip.
    const filled=new Set();
    for(const e of m.events){
      const index=clamp(Math.floor(e.pos/m.group),0,m.cards.length-1);
      const u=e.pos/m.group-index;
      const key=index+':'+Math.floor(42*u)+':'+Math.floor(e.p.row*17/m.spots.length);
      if(filled.has(key))continue;
      filled.add(key);
      m.cards[index].push({e,u});
    }
  }
  function base({m,g,c,rect,text,path,oval}) {
    const {CARD,STRIPE,QUIET,INK,RULE,MARK}=c;
    // Clipped corner, continuous-feed perforations and registration marks.
    path([[6,7],[1017,7],[1074,64],[1074,882],[6,882]],CARD);
    path([[6,7],[1017,7],[1074,64],[1074,882],[6,882]],RULE,2,true);
    for(const x of [30,1050]){
      for(let y=37;y<880;y+=43)oval(x,y,9,c.PAPER,RULE,1);
      rect(x<540?53:1025,24,1,837,RULE);
    }
    text('PUNCH  /  '+pad(m.spots.length)+' ROWS',74,57,32,INK,420,face,'left');
    text('READ',reader,57,25,MARK,133,face);
    rect(70,98,939,3,INK);
    for(const p of m.spots){
      const y=p.y;
      if(p.row%2===0)rect(70,y-m.step/2,940,m.step,STRIPE);
      if(m.step>=22)text(p.label,118,y,Math.min(25,m.step*.78),QUIET,55,face,'right','normal');
    }
    rect(left,top,1,bottom-top,RULE);
    rect(70,793,939,2,INK);
    for(let i=0;i<4;i++){
      const x=75+i*20;
      rect(x,826,12,i===3?19:29,INK);
    }
    text('FEED',169,841,26,QUIET,120,face,'left');
    path([[236,841],[306,841]],INK,2);
    path([[236,841],[248,833],[248,849]],INK);
    rect(6,908,1068,170,CARD);
    rect(6,908,1068,3,INK);
    for(const [x,w,s] of [[37,253,'SELECTED'],[331,194,asHz?'HZ':'MARK'],[559,220,'LENGTH'],[802,206,'VELOCITY']]){
      text(s,x,953,26,QUIET,w,face,'left');
    }
    text('CARD FILE',19,1120,28,INK,285,face,'left');
    rect(15,1144,1050,2,INK);
  }
  function paint({g,m,c,now,t,text,rect,oval,path,windowOf,clipRect,flight,moving,drawChannel,played,arrived,voices,state,flash,energy}) {
    const {INK,CARD,MARK,RULE,QUIET}=c;
    const px=pos=>reader+(pos-now)*m.scale;
    const lo=now-(reader-left)/m.scale,hi=now+(right-reader)/m.scale;
    text('BAR  '+pad(Math.floor(now)+1,3),993,57,31,INK,258,face,'right');
    clipRect(left,106,right-left,bottom-80,()=>{
      for(let k=Math.floor(lo*16);k<=hi*16;k++){
        if(k<0||k>m.total*16+.001)continue;
        const x=px(k/16);
        rect(x,top,k%16===0?2:1,bottom-top,k%16===0?QUIET:k%4===0?RULE:RULE+'75');
        if(k%4===0&&x>left&&x<right-90)text(pad(Math.floor(k/16)+1)+'.'+(k/4%4+1),x+6,137,24,QUIET,82,face,'left','normal');
        rect(x,bottom+1,2,k%4===0?20:9,QUIET);
      }
      rect(reader-4,top-12,8,bottom-top+28,c.SELECT);
      rect(reader,top-15,2,bottom-top+30,MARK);
      drawChannel(l=>{
        const color=l.color;
        for(const e of windowOf(l,lo-.08,hi)){
          const {p}=e,y=p.y,x=px(e.pos);
          const next=p.visits[countUntil(p.visits,e.start,'start')];
          const stop=l.kind==='drum'?e.pos+.043:e.stop;
          const span=Math.min(stop,next?.pos??Infinity)-e.pos;
          const w=Math.max(5,span*m.scale-4);
          const future=t<e.start, held=!future&&t<e.end&&t<(next?.start??Infinity);
          const h=Math.min(Math.max(1,m.step-9),48,Math.min(35,m.step*.63)*weight(e.n)*(held?1.12+.25*energy(l):1));
          const y0=y-h/2, tip=clamp(reader-x,0,w);
          if(future||held) {
            g.setLineDash([5,4]);
            rect(x,y0,w,h,null,1,mix(CARD,color,.52),2);
            g.setLineDash([]);
          }
          if(future)continue;
          if(l.kind==='drum'){
            const r=h/2;
            if(p.name==='Kick')oval(x+r,y,r,color);
            else if(p.name==='Snare')path([[x,y+r],[x+r,y-r],[x+2*r,y+r]],color);
            else{rect(x,y-2,r*2,4,color);rect(x+r-2,y-r,4,r*2,color)}
          }else if(l.kind==='voice'){
            for(let i=0;i<14;i++){
              const ht=h*(held?voices[i]:.45*e.n.vel);
              rect(x+i*w/14,y-ht/2,Math.max(1,w/18),ht,color);
            }
          }else{
            // The dark lip is the cut. Unplayed lengths stay as outlines.
            const ink=held?Math.min(w,Math.max(7,tip)):w;
            rect(x,y0,ink,h,color,1);
            rect(x,y0,Math.min(4,ink),h,INK);
            if(ink>27)rect(x+7,y0+3,ink-11,2,CARD+'77');
          }
          if(m.step>=16&&(held||t-e.start<.075)){
            rect(x-3,y0-4,w+6,h+8,null,1,INK,2);
            rect(x+w-2,y0+h,7,7,INK);
          }
        }
      });
    });
    path([[reader-13,151],[reader+13,151],[reader,170]],MARK);
    path([[reader-13,786],[reader+13,786],[reader,767]],MARK);
    for(const p of m.spots){
      const {hit,power}=state(p);
      if(power<.12||m.step<16)continue;
      rect(65,p.y-m.step*.45,63,m.step*.9,p.line.color);
      text(p.label,96,p.y,Math.min(m.step*.72,25),wordsOn(p.line.color,CARD,INK),57,face);
      oval(reader,p.y,4+10*hit,INK,CARD,2);
    }
    for(const e of moving){
      const u=flight(e);
      const y=lerp(e.p.y,903,u),x=reader+12*(e.line.i-(m.channels.length-1)/2);
      if(y<803||y>877)rect(x-5,y-7,10,14,e.line.color,1,CARD,1.5);
    }
    text(pad(arrived,4)+' / '+pad(m.events.length,4),995,841,25,INK,304,face,'right');
    text(moving.length?'PUNCHING':'REGISTERED',reader,841,22,moving.length?MARK:QUIET,215,face);
    // Inspect the newest attack. The rest of the chord stays selected on the sheet.
    const e=m.events[played-1];
    if(e){
      const l=e.line;
      const chord=l.kind==='pitch'?l.events.slice(countUntil(l.events,e.start-.015,'start'),countUntil(l.events,t,'start')):[e];
      const mark=chord.length>1 ? e.p.label+' +'+(chord.length-1) : e.p.label;
      rect(8,911,9,167,l.color);
      rect(310,975,216,93,mix(CARD,l.color,.08+flash*.17));
      text(l.name,36,1017,36,INK,253,ui,'left');
      text(mark,319,1021,mark.length>4?34:52,l.color,196,face,'left');
      text(Math.round((e.end-e.start)*1000)+' ms',558,1018,34,INK,220,face,'left');
      const vel=clamp(Math.round(e.n.vel*127),0,127);
      text(vel,803,1018,44,INK,90,face,'left');
      for(let j=0;j<10;j++)rect(892+j*13,995,9,39,j<Math.round(vel*10/127)?l.color:RULE);
    }
    text('BARS  01 – '+pad(m.bars),1050,1120,23,QUIET,450,face,'right');
    const dx=1050/m.cards.length;
    m.cards.forEach((card,i)=>{
      const x=16+i*dx,w=dx-9,k=now/m.group-i;
      const visited=card.length&&card[0].e.arrival<=t;
      if(visited)rect(x,1163,w,130,CARD);
      path([[x,1163],[x+w-15,1163],[x+w,1178],[x+w,1293],[x,1293]],k>=0&&k<1?MARK:RULE,2,true);
      text(pad(i*m.group+1),x+9,1183,19,k>=0&&k<1?MARK:QUIET,w-20,face,'left');
      for(const {e,u} of card){
        if(t<e.arrival)break;
        const y=1203+e.p.row*76/m.spots.length;
        rect(x+7+u*(w-20),y,6,Math.min(9,74/m.spots.length),e.line.color);
      }
    });
  }
  technicalScene({id:'punchcard',name:'Punchcard',starts:'light',looks:LOOKS,font:face,delay:.24,layout,base,paint});
})();
