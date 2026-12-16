scoreScene('watch','Mechanical Watch','Engineering','dark',[
  'dcc59b 321e10 922e1c 8c481f 336368 99524b 65548b 9e7120 397449 416292 6b3135',
  '121a20 f1deb2 f67155 e6b761 8dc7d7 d97d58 adb9ed bdd88b e992ad 75ceb6 fac891'
],'Georgia',m=>{
  const cols=m.lines.length<2?1:m.lines.length<=4?2:3;
  const rows=Math.ceil(m.lines.length/cols);
  m.r=Math.min(402,449/cols,485/Math.max(1,rows));
  m.period=m.step*8;
  m.lines.forEach((l,i)=>{
    const row=rows-1-Math.floor(i/cols),count=Math.min(cols,m.lines.length-(rows-1-row)*cols);
    l.cx=540+(i%cols-(count-1)/2)*m.r*2.15;
    l.cy=670+(row-(rows-1)/2)*m.r*2.15;
    l.spots.forEach(p=>{
      p.r=m.r*(.32+.51*(p.k+.5)/l.spots.length);
      p.x=l.cx;p.y=l.cy-p.r;
      p.box=[l.cx-m.r*1.08,l.cy-m.r*1.08,l.cx+m.r*1.08,l.cy+m.r*1.08];      // the camera keeps the whole wheel in view
    });
  });
},({born,lineBorn,g,f,m,t,lines,each,voice,vc,beat,drum,accent,low,mid,high,band,bg,ink,rng,seq,tau,sin,cos,box,shape,dot,at,label,noteFace,pitch,tag,glow,litSpot,nearby})=>{
  const brass=f.look==='dark'?'#bc9148':'#b59151';
  const rim=mix(brass,ink,.44);
  function wheel(x,y,r,u,c,teeth){
    at(x,y,u,()=>{
      const q=seq(teeth*4,i=>{const theta=i*tau/(teeth*4),size=i%4<2?r:r*.91;return [size*cos(theta),size*sin(theta)]});
      shape(q,litX(g,-r,r,c,.36));shape(q,rim,2,true);
      dot(0,0,r*.84,bg);
      for(let j=0;j<6;j++)at(0,0,j*tau/6,()=>box(-r*.055,-r*.85,r*.11,r*.86,c));
      dot(0,0,r*.21,brass);dot(0,0,r*.13,orb(g,0,0,r*.13,rim));box(-r*.07,-2,r*.14,4,bg);
    });
  }
  // The small gears are set in one after another as the music begins
  const first=lines.length?Math.min(...lines.map(l=>l.opens)):0;
  for(const s of [-1,1])for(let i=0;i<3;i++){
    const x=540+s*(i%2?421:324),y=266+i*407,b=born({opens:first+.08*(i*2+(s>0))});
    if(!b)continue;
    g.save();g.translate(x,y);g.scale(b,b);g.translate(-x,-y);
    wheel(x,y,128,-t*.54*s-(1-b)*1.5,mix(bg,brass,.34),19);
    g.restore();
  }
  // The screws turn in, the dial is ticked round from twelve o'clock
  [[68,145],[1012,145],[1012,1188],[68,1188]].forEach(([x,y],i)=>{const b=born({opens:first+.06*i});if(b)at(x,y,0,()=>{g.scale(b,b);dot(0,0,23,orb(g,0,0,23,rim));at(0,0,-.6-(1-b)*2.5,()=>box(-14,-3,28,6,bg))})});
  for(let i=0;i<72;i++){const b=born({opens:first+.3*i/72});if(!b)continue;const u=i*tau/72;g.globalAlpha=b;at(540+489*sin(u),680-588*cos(u),u,()=>box(-2,0,i%6?3:7,(9+(i%6?7:29)+band(i%6)*29)*b,rim));g.globalAlpha=1}
  each(l=>{
    const lb=lineBorn(l);if(!lb)return;
    g.save();g.translate(l.cx,l.cy);g.scale(lb,lb);g.rotate((lb-1)*1.2);g.translate(-l.cx,-l.cy);
    const {cx,cy,color:c}=l,r=m.r,dir=l.i%2?-1:1,period=m.period;
    wheel(cx,cy,r,dir*t*tau/period,c,36);
    dot(cx,cy,r*.84,mix(bg,brass,.14));
    for(const p of l.spots){const b=born(p);if(b)dot(cx,cy,p.r,mix(bg,brass,.56),1.6*b)}
    const latest=nearby(l,Math.max(period/2,f.midi.longest),period/2);
    for(const e of latest){
      const theta=dir*(e.t-t)*tau/period-Math.PI/2,R=e.spot.r;
      const age=t-e.t,k=age>=0&&t<e.end;
      const len=Math.min(tau*.87,e.span*tau/period);
      const fade=clamp((.5-Math.abs(age)/period)*8,0,1);
      g.save();g.globalAlpha=k?1:fade;
      shape(seq(30,j=>[cx+R*cos(theta+dir*len*j/29),cy+R*sin(theta+dir*len*j/29)]),k?c:mix(c,bg,.32),Math.min(11,r*.052));
      const x=cx+R*cos(theta),y=cy+R*sin(theta);
      dot(x,y,r*.064,orb(g,x,y,r*.064,c));g.restore();
    }
    for(let i=0;i<24;i++)at(cx,cy,i*tau/24,()=>box(-1,-r*.82,3,i%6?6:15,rim));
    const hit=Math.max(0,...l.spots.map(litSpot));
    at(cx,cy,.055*hit,()=>shape([[0,0],[0,-r*.86]],rim,5));
    for(const p of l.spots){
      const k=litSpot(p);
      if(!k)continue;
      glow(cx,p.y,51,c,k);dot(cx,p.y,10+7*k,c);
      if(f.look==='light')dot(cx,p.y,7*k,'#fff4c2');
      
    }
    dot(cx,cy,r*.205,litX(g,cx-r*.2,cx+r*.2,brass));dot(cx,cy,r*.13,bg);
    // The engraved centre dial doubles as the pitch readout.
    const names=[...new Set(l.spots.filter(p=>litSpot(p)>.11).map(p=>p.name))];
    if(names.length){
      const radius=Math.min(.29*r,Math.max(25,13+names.length*10));
      dot(cx,cy,radius,bg);dot(cx,cy,radius,brass,2);
      const rows=names.length>2?[names.slice(0,Math.ceil(names.length/2)),names.slice(Math.ceil(names.length/2))]:[names];
      rows.forEach((row,j)=>label(row.join(' '),cx,cy+(j-(rows.length-1)/2)*22,rows.length>1?21:27,ink,radius*1.75,noteFace));
    }else label(['I','II','III','IV','V','VI','VII','VIII'][l.i],cx,cy,Math.min(28,r*.15),ink,r*.22);
    g.restore();
  });
  if(!lines.length)wheel(540,666,314,t*.83,brass,32);
  const balance=born({opens:first+.1});
  if(balance)at(540,1152,.38*(drum-.5),()=>{g.scale(balance,balance);shape([[-143,0],[0,38],[143,0]],brass,14);dot(0,38,19,accent)});
  if(balance)beat.forEach(({v},i)=>dot(397+i*143,1152,(9+16*v)*balance,accent));
  voice.forEach((v,i)=>box(364+16*i,1280-v*68,9,7+68*v,vc));
});
