scoreScene('solar','Solar System','Nature','dark',[
  'c4bfdf 17143b 983e19 95380f 124477 115540 993e50 675493 326a71 9d5916 8a4349',
  '090e23 e4edff ffc064 63ceff e99872 b2abff f4cf85 7ae2bb fc92be 84a6ff e2ee99'
],'Georgia, serif',m=>{
  const count=m.lines.length;
  m.top=112;
  const random=chance(875);
  m.stars=Array.from({length:460},(_,i)=>({x:random()*1770-340,y:random()*2050-340,r:random()**4*2.3+.45,i}));
  for(const l of m.lines){
    l.radius=count===1?312:155+271*l.i/(count-1);
    l.size=Math.min(42,151/Math.max(1,count),2.6*l.radius/l.spots.length);
    // Each pitch is a planet. Low registers orbit near the sun.
    const period=7.6+3.45*l.i;
    l.spots.forEach((p,i)=>{
      const phase=i*Math.PI*2/l.spots.length+l.i*2.39-.7;
      p.angle=t=>phase+t*2*Math.PI/period;
      p.place=t=>[540+l.radius*Math.cos(p.angle(t)),670+l.radius*Math.sin(p.angle(t))];
      [p.x,p.y]=p.place(p.opens);
    });
  }
},({born,lineBorn,g,f,m,t,lines,each,voice,vc,beat,drum,accent,low,mid,high,band,bg,ink,rng,seq,tau,sin,cos,box,shape,dot,at,label,pitch,tag,glow,litSpot,nearby})=>{
  const sun='#ffad3f',light='#fff9bf',dark=f.look==='dark';
  glow(540,670,803,dark?'#39489f':'#ffe6d8',dark?.43:.23);
  g.save();
  for(const {x,y,r,i} of m.stars){
    g.globalAlpha=.16+.55*(.5+.5*sin(t*2+i));
    dot(x,y,r,ink);
    if(i%30===0){g.globalAlpha=1;glow(x,y,18,ink,.26+high*.5)}
  }
  g.restore();
  const R=88+drum*23+low*18;
  for(const l of lines){const lb=lineBorn(l);if(lb)dot(540,670,lerp(R,l.radius,lb),mix(bg,l.color,dark?.43:.63),(dark?2:2.8)*Math.min(1,lb*2))}
  glow(540,670,320+90*low,sun,dark?.69:.36);
  for(let j=0;j<68;j++)at(540,670,j*tau/68+t*.08,()=>box(-1.5,-R-8,3,-(7+7*sin(j*9+t*3)+23*drum),sun));
  dot(540,670,R,orb(g,540,670,R,sun,.48));dot(540,670,R,dark?light:"#ac410e",4);
  for(let j=0;j<64;j++){
    const u=j*2.4+t*.16,r=R*.85*rng();dot(540+r*cos(u),670+r*sin(u),rng()*7,'#fff78c44');
  }
  beat.forEach(({v},i)=>{if(v>.04)dot(540,670,R+8+(1-v)*42,accent+'99',v*6)});
  voice.forEach((v,i)=>at(540,670,i*tau/voice.length,()=>box(-3,-R-13,6,-6-v*68,vc,3)));
  each(l=>{
    for(const p of l.spots){
      const b=born(p);if(!b)continue;
      const [x,y]=p.place(t),k=litSpot(p),u=p.angle(t),r=b*l.size*(.74+.12*(p.k%3)+.27*k);
      const c=mix(l.color,p.k%2?'#ffffff':'#35204c',.06+.06*(p.k%3));
      if(k>.01){
        shape([[540+(R+9)*cos(u),670+(R+9)*sin(u)],[x,y]],mix(bg,l.color,.24+.4*k),1+k*2);
        glow(x,y,r*3.55,l.color,dark?k:.45*k);
        dot(x,y,r+10,l.color,k*4);
      }
      at(x,y,u,()=>{
        dot(0,0,r,orb(g,0,0,r,c,.46));
        g.save();g.clip();
        for(let j=-3;j<=3;j++)box(-r,j*r*.31,r*2,r*.125,'#ffffff28');
        dot(r*.86,0,r*1.17,'#0a14284c');
        g.restore();dot(0,0,r,mix(c,ink,.43),1.6);
      });
      if(p.k%4===0)at(x,y,-.35,()=>dot(0,0,r*1.58,c,3,r*.39));
      if(b>.6&&(k>.08||r>=22)){
        if(r<17)tag(p.name,x,y-r-23,c);
        else{
          const lens=dark?'#09142c':mix(c,'#ffffff',.90+.10*k);
          dot(x,y,r*.74,lens+'ef');
          g.globalAlpha=.35+.65*clamp(k*4,0,1);pitch(p.name,x,y,Math.min(27,r*1.1),lens,r*1.38);g.globalAlpha=1;      // a name is faint until its note plays
        }
      }
    }
  });
  if(!lines.length)for(let j=0;j<4;j++){
    const r=174+j*90,u=t/(j+1)+j*2;dot(540,670,r,mix(bg,ink,.29),2);
    dot(540+cos(u)*r,670+sin(u)*r,14+drum*12,accent);
  }
});
