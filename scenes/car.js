scoreScene('car','Car Blueprint','Engineering','dark',[
  'accce4 062648 ac242d ac233c 126343 86368a 914300 134789 942369 285127 145e73',
  '0b3467 d0eeff ff845e ffba54 58eddb ff8f99 aed1ff c4f375 f5aaff 81e9ff ffe499'
],'Consolas, monospace',m=>{
  // Numbered inspection points across the plan, sorted nose to tail by pitch.
  const points=m.lines.flatMap(l=>l.spots).sort((a,b)=>b.pitch-a.pitch||a.line.i-b.line.i);
  const cols=Math.max(2,Math.min(7,Math.ceil(Math.sqrt(points.length*.5))));
  const rows=Math.ceil(points.length/cols);
  m.radius=Math.min(36,186/cols,450/Math.max(1,rows));
  points.forEach((p,i)=>{
    const row=Math.floor(i/cols),count=Math.min(cols,points.length-row*cols);
    const y=rows===1?676:186+966*row/(rows-1);
    p.x=540+(i%cols-(count-1)/2)*Math.min(264,440/count)*(row%2?-1:1);
    p.y=y+(i%cols-(count-1)/2)*Math.min(24,245/rows/cols);
  });
},({born,lineBorn,g,f,m,t,lines,each,voice,vc,beat,drum,accent,low,mid,high,band,bg,ink,rng,seq,tau,sin,cos,box,shape,dot,at,label,pitch,tag,glow,litSpot,nearby})=>{
  const day=f.look==='light';
  const wire=mix(bg,ink,day?.93:.74),fine=mix(bg,ink,day?.57:.36),glass=mix(bg,ink,day?.23:.12);
  for(let i=-16;i<=56;i++){
    const c=mix(bg,ink,i%5?.072:.16);
    box(i*36,-560,1,2600,c);box(-620,i*36,2250,1,c);
  }
  const trace=(d,w=3,c=wire,fill=null)=>{
    const p=new Path2D(d);
    if(fill){g.fillStyle=fill;g.fill(p)}
    g.lineWidth=w;g.strokeStyle=c;g.stroke(p);
  };
  if(day){
    for(const s of [-1,1])at(540,0,0,()=>{
      g.scale(s,1);g.fillStyle='#d0e4f2';
      g.fill(new Path2D('M0 94 Q162 94 218 151 Q256 190 259 294 L245 512 Q227 698 260 885 Q284 1028 256 1158 Q243 1238 184 1250 L0 1260Z'));
    });
  }
  // Mirrored coupe body, glasshouse, cooling ducts and suspension.
  for(const s of [-1,1])at(540,0,0,()=>{
    g.scale(s,1);
    for(const y of [327,1029]){
      box(213,y-106,69,212,glass,16);
      for(let j=-9;j<=9;j++)shape([[217,y+j*10],[251,y+j*10+6],[278,y+j*10]],fine,2);
      shape([[44,y-63],[237,y],[44,y+63]],wire,4);
      box(0,y-3,260,6,fine);dot(236,y,15,wire,3);
      g.setLineDash([17,9]);shape([[0,y],[376,y]],fine,2);g.setLineDash([]);
    }
    trace('M0 94 Q162 94 218 151 Q256 190 259 294 L245 512 Q227 698 260 885 Q284 1028 256 1158 Q243 1238 184 1250 L0 1260',6,ink);
    trace('M0 127 Q142 126 197 160 L228 250 L212 473 L193 651 L228 966 L224 1163 L186 1219 L0 1228',2);
    trace('M0 438 Q108 438 203 494 L149 615 Q74 582 0 584 M0 874 Q87 877 151 855 L193 1020 Q112 1065 0 1067',4,ink,glass);
    trace('M208 526 Q196 735 224 956 L163 839 L165 624 Z',3,wire,glass);
    trace('M149 616 L151 854 M177 516 L198 758 L217 759 M192 492 L289 476 Q335 483 298 510 L213 525',4);
    trace('M0 178 L100 181 L156 445 M155 437 Q221 265 203 204 L156 178 L126 190 Z',2);
    trace('M116 154 L193 170 L218 208 L164 191 Z',4,ink,mix(bg,accent,drum));
    if(drum)glow(175,160,119,accent,drum);
    for(let i=0;i<7;i++)shape([[37,226+i*15],[102+i*2,234+i*15]],wire,4);
    for(let i=0;i<10;i++)box(9,1089+i*9,155-i*3,3,wire);
    trace('M0 1181 H225 V1214 H0 M106 1165 L121 1246',4);
    for(const y of [94,1260])box(22,y,367,1,fine);
    shape([[366,94],[366,1260]],wire,2);
    for(const y of [94,1260])dot(366,y,6,ink);
    if(low)glow(169,1227,90,accent,low,37);
  });
  g.setLineDash([24,9,4,9]);shape([[540,54],[540,1304]],fine,2);g.setLineDash([]);
  at(906,678,-Math.PI/2,()=>{box(-93,-21,186,42,bg);label('4 480 mm',0,0,26,ink)});
  each(l=>{
    const c=l.color;
    for(const p of l.spots){
      const k=litSpot(p),r=m.radius*(.88+.23*k),{x,y}=p,b=born(p);
      if(!b)continue;
      g.save();g.translate(x,y);g.scale(b,b);g.translate(-x,-y);
      const side=x<540?-1:1,edge=540+side*(317+9*l.i);
      shape([[x,y],[edge-side*32,y],[edge,y-32]],mix(fine,c,k),2+3*k);
      dot(edge,y-32,4+4*k,c);
      if(k)glow(x,y,r*3.1,c,k);
      dot(x,y,r+4,bg);dot(x,y,r,mix(bg,c,k));dot(x,y,r,c,3);
      if(r<16&&k>.12)tag(p.name,x,y-r-23,c);else{g.globalAlpha=.35+.65*clamp(k*4,0,1);pitch(p.name,x,y,Math.min(30,r*1.08),mix(bg,c,k),r*1.68);g.globalAlpha=1}      // a name is faint until its note plays
      if(k>.2){
        if(day)dot(x,y,r+5,'#fffbea',4*k);
        dot(x,y,r+10,c,2);
      }
      g.restore();
    }
  });
  beat.forEach(({v},i)=>box(417+i*83,1190,72,17,mix(wire,accent,v),4));
  voice.forEach((v,i)=>box(393+i*13,120-v*35,9,3+v*70,vc));
});
