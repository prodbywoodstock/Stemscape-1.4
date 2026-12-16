// Exploded reducer. Each stem has one wheel, each pitch a keyed tooth.
// Repeated strikes press that tooth into its seat. Impulses travel inwards,
// tighten the hub and index a permanent witness mark on the output dial. A single time cursor registers
// the mix and every pitch trace against the same section of the drawing.
(() => {
  const LOOKS = {
    dark:{
      PAPER:'#0e1011', INK:'#f5f4ed', QUIET:'#b0b4b1', EDGE:'#919796',
      STEEL:'#191c1e', CUT:'#0a0c0d', DRAFT:'#ff492b', DRUMS:'#f58dae',
      COLORS:['#ff563c','#87cbfd','#ffbf63','#92dfa8','#ffa0b2','#c6b3f6','#8adfcf','#ed9678']
    },
    light:{
      PAPER:'#e0dace', INK:'#1c2021', QUIET:'#55534d', EDGE:'#78776d',
      STEEL:'#f2eee3', CUT:'#c2beaf', DRAFT:'#c83117', DRUMS:'#98274c',
      COLORS:['#bc3014','#024d85','#854b04','#1a5d34','#8f2146','#51357c','#045d52','#7b361f']
    }
  };
  const face='Arial, Helvetica, sans-serif', mono='Consolas, monospace';
  const cx=344, tau=Math.PI*2, x0=699, width=336;
  // A bounded peak envelope, sampled from the actual mix, even for MIDI alone.
  function envelope(audio) {
    const pcm=audio.getChannelData(0), bins=224;
    return Array.from({length:bins},(_,i)=>{
      const a=Math.floor(i*pcm.length/bins), b=Math.floor((i+1)*pcm.length/bins);
      let peak=0;
      for(let j=a;j<b;j+=Math.max(1,Math.floor((b-a)/1024)))peak=Math.max(peak,Math.abs(pcm[j]));
      return Math.min(1,peak);
    });
  }
  function layout(m,song) {
    const n=m.channels.length,step=784/n;
    m.envelope=envelope(song.audio);
    m.channels.forEach((l,i)=>{
      l.y=628+((n-1)/2-i)*step;
      l.r=n===1?260:186+86*(1-i/(n-1));
      l.tilt=Math.min(.435,step*.318/l.r);
      l.plot=Math.min(118,step*.45);
      l.teeth=Math.max(24,Math.ceil(l.r/9),2*l.spots.length+4);
      l.pitchAngle=Math.PI/(l.spots.length+1);
      const printed=new Set();
      l.print=l.events.filter(e=>{
        const key=Math.floor(e.start/m.duration*width)+':'+Math.floor(l.plot*e.p.fraction);
        if(printed.has(key))return false;
        printed.add(key);return true;
      });
      l.spots.forEach(p=>{
        p.u=Math.PI/2+(p.k+1)*l.pitchAngle;
        p.x=cx+l.r*Math.cos(p.u);
        p.y=l.y+l.r*l.tilt*Math.sin(p.u);
      });
    });
  }
  function base({m,g,c,rect,text,path,oval}) {
    // Projection guides, no backing grid. All readouts share the drawing scale.
    text('ASSEMBLY',44,69,38,c.INK,292,face,'left');
    text('SECTION  A–A',45,112,22,c.QUIET,260,mono,'left','normal');
    text('MIX',x0,39,22,c.QUIET,119,mono,'left');
    text(m.duration.toFixed(2)+' s',x0+width,39,22,c.QUIET,180,mono,'right');
    g.setLineDash([12,8,2,8]);
    for(const x of [cx-185,cx,cx+185])path([[x,116],[x,1178]],c.EDGE+'af',1.8);
    g.setLineDash([]);
    const frame=[[34,1128],[cx,1027],[654,1128],[cx,1230]];
    path([...frame,frame[0]].map(([x,y])=>[x,y+27]),c.INK,2);
    for(let i=0;i<4;i++){
      const [x,y]=frame[i];
      rect(x,y,2,27,c.INK);
    }
    path(frame,c.STEEL);path(frame,c.INK,2,true);
    for(let i=1;i<54;i++){
      const x=41+i*5.7,y=1128+i*1.88;
      path([[x,y+2],[x-5,y+22]],c.EDGE,1.3);
    }
    for(const [x,y] of [[135,1128],[553,1128],[cx,1201],[cx,1054]]){
      oval(x,y,20,c.CUT,c.INK,1.6,8);oval(x,y-2,12,c.PAPER,c.EDGE,1,5);
    }
    rect(x0,1081,width,176,null,0,c.INK,2);
    rect(x0,1144,width,2,c.INK);
    rect(x0+170,1144,2,112,c.INK);
    text('OUTPUT',x0+16,1114,30,c.INK,232,face,'left');
    text('STRIKES',x0+17,1172,20,c.QUIET,135,mono,'left');
    text('BAR',x0+187,1172,20,c.QUIET,130,mono,'left');
    // Motor shaft, centreline and locknut.
    rect(cx-25,143,50,948,c.STEEL,0,c.INK,2);
    for(let i=0;i<5;i++)rect(cx-19+i*4,143,1,948,c.EDGE);
    for(let i=0;i<8;i++)oval(cx,146+i*5,27,c.CUT,c.INK,1.5,10);
    oval(cx,142,26,c.STEEL,c.INK,2,11);
    oval(cx,142,12,c.CUT,c.EDGE,1.4,5);
    for(const l of m.channels){
      const {r,y,tilt,teeth}=l;
      const at=(a,d,dy=0)=>[cx+d*Math.cos(a),y+tilt*d*Math.sin(a)+dy];
      const profile=[];
      for(let j=0;j<teeth;j++)for(const [k,h] of [[0,.89],[.17,1],[.66,1],[.85,.89]]){
        profile.push(at(tau*(j+k)/teeth,r*h));
      }
      const depth=Math.min(22,tilt*r*.32);
      path(profile.map(([x,v])=>[x,v+depth]),c.CUT);
      path(profile.map(([x,v])=>[x,v+depth]),c.EDGE,2,true);
      for(const [x,v] of profile)if(v>y)rect(x,v,1.5,depth,c.EDGE);
      path(profile,c.STEEL);path(profile,c.INK,2,true);
      l.profile=profile;
      for(const d of [.83,.79,.42,.38])oval(cx,y,r*d,null,c.EDGE,1.6,r*d*tilt);
      oval(cx,y,r*.29,c.CUT,c.INK,2,r*.29*tilt);
      oval(cx,y-depth*.55,r*.29,c.STEEL,c.INK,2,r*.29*tilt);
      rect(cx-22,y-depth-31,44,depth+21,c.STEEL,0,c.INK,1.8);
      oval(cx,y-depth-31,22,c.CUT,c.INK,2,22*tilt);
      oval(cx,y-depth-31,11,c.PAPER,c.EDGE,1,11*tilt);
    }
  }
  function paint(tools) {
    const {m,c,g,t,rect,text,path,oval,state,drawChannel,flight,flash,arrived,voices,energy}=tools;
    const angle=m.events.length ? arrived/m.events.length*tau:0;
    oval(cx,1116,147,c.CUT,c.INK,2,53);
    oval(cx,1110,133,c.STEEL,c.EDGE,2,48);
    const ticks=Math.min(80,m.events.length);
    for(let j=0;j<ticks;j++){
      const a=tau*j/ticks-Math.PI/2;
      path([[cx+97*Math.cos(a),1110+35*Math.sin(a)],[cx+122*Math.cos(a),1110+44*Math.sin(a)]],
        j<angle/tau*ticks?c.DRAFT:c.EDGE,4);
    }
    oval(cx,1106,72,c.CUT,c.INK,1.5,25);
    oval(cx,1103,48,c.STEEL,c.DRAFT,2+flash*6,17);
    text(String(arrived).padStart(3,'0'),x0+15,1216,46,c.INK,137,face,'left');
    text(Math.floor(m.barPos(t))+1,x0+185,1216,46,c.INK,130,face,'left');
    const cursor=x0+width*t/m.duration;
    const wave=m.envelope,unit=width/wave.length;
    for(let i=0;i<wave.length;i++){
      const x=x0+i*unit, h=1+wave[i]*49;
      rect(x,123-h,unit+.2,h*2,x<cursor?c.INK:c.EDGE+'85');
    }
    g.setLineDash([5,8]);
    let from=177;
    for(let i=m.channels.length-1;i>=0;i--){
      const l=m.channels[i];
      const top=l.y-l.plot/2+4;
      if(top-49>from)path([[cursor,from],[cursor,top-49]],c.EDGE+'95',1.5);
      from=top+l.plot+(m.channels.length<=5?45:13);
    }
    if(1058>from)path([[cursor,from],[cursor,1058]],c.EDGE+'95',1.5);
    g.setLineDash([]);
    rect(cursor-2,64,4,114,c.DRAFT);
    path([[cursor-8,59],[cursor+8,59],[cursor,68]],c.DRAFT);
    // Project the extruded tooth profile onto the paper. Keep address teeth
    // fixed in register while the spoked carrier indexes under them.
    for(const l of m.channels){
      const {r,y,tilt,teeth}=l;
      const at=(a,d)=>[cx+d*Math.cos(a),y+tilt*d*Math.sin(a)];
      const n=countUntil(l.events,t,'arrival');
      // Allow several teeth to index together in a chord.
      let turn=n;
      for(let j=n-1;j>=0&&t-l.events[j].arrival<.17;j--){
        turn-=1-easeOut((t-l.events[j].arrival)/.17);
      }
      const phase=tau*turn/teeth;
      for(let i=0;i<7;i++){
        const a=tau*i/7+phase,slot=[];
        for(let j=0;j<=9;j++)slot.push(at(a+j*.06,r*.718));
        for(let j=9;j>=0;j--)slot.push(at(a+j*.06,r*.46));
        path(slot,c.CUT);path(slot,c.EDGE,1.4,true);
        const [x,v]=at(a-.15,r*.61);
        oval(x,v,9,c.CUT,c.INK,1,9*tilt);
      }
    }
    drawChannel(l=>{
      const {r,y,tilt,color}=l;
      const n=countUntil(l.events,t,'arrival');
      const torque=Math.exp(-10*(t-(l.events[n-1]?.arrival??-20)));
      const active=[];
      let strength=0;
      const height=l.plot;
      const top=y-height*.5+4;
      const per=height/l.spots.length;
      const xAt=s=>x0+(s/m.duration)*width;
      // The note trace is placed next to its gear, inline with its callout.
      // Future notes are etched. Played notes turn solid, with a bright edge at the cut.
      rect(x0,top+height+3,width,1,c.EDGE);
      for(const e of l.print){
        const x=xAt(e.start), cy=top+(1-e.p.fraction)*(height-per)+per/2;
        const h=Math.min(per*.9,Math.max(2,Math.min(11,per*.65)*weight(e.n)));
        const stop=Math.min(x0+width,xAt(e.end));
        const w=Math.min(x0+width-x,Math.max(1.6,stop-x-1.6));
        const hot=e.start<=t&&t<e.end;
        rect(x,cy-h/2,w,h,hot?color:e.start<=t?c.INK:c.EDGE+'75');
        if(hot)rect(cursor-5,cy-h*.5-2,10,h+4,color);
      }
      rect(cursor-1.5,top-5,3,height+11,c.DRAFT);
      if(l.kind==='voice')voices.forEach((amp,j)=>rect(x0+10+j*22,y-amp*height*.42,13,amp*height*.84,color));
      for(const p of l.spots){
        const {hit,power,count,held}=state(p);
        if(!count)continue;
        const half=Math.min(.092,l.pitchAngle*.36);
        const point=(a,d)=>[cx+d*Math.cos(a),y+d*tilt*Math.sin(a)];
        const outer=r+power*16+hit*16;
        const tooth=[point(p.u-half,r*.81),point(p.u-half,outer),point(p.u+half,outer),point(p.u+half,r*.81)];
        path(tooth,mix(c.STEEL,color,.44+power));
        path(tooth,color,1.6,true);
        if(power<.06)continue;
        strength=Math.max(strength,power);
        if((held||hit>.3)&&!active.includes(p.label))active.push(p.label);
        path([point(p.u,outer),point(p.u,r*.28)],color,2+5*power);
        const [x,v]=point(p.u,outer);
        oval(x,v,4+power*5,c.INK,color,2);
      }
      for(let j=n;j<l.events.length&&l.events[j].start<=t;j++){
        const e=l.events[j], u=flight(e);
        oval(lerp(e.p.x,cx,u*.76),lerp(e.p.y,y,u*.76),7,c.INK,color,3);
      }
      oval(cx,y,r*.3,null,color,1+6*torque+3*energy(l),r*.3*tilt);
      const labelY=top-(m.channels.length>6?23:29), x=cx+r*.82, v=y-r*tilt*.23;
      const accent=strength>.25 ? color : c.INK;
      if(strength>.15)path(l.profile,mix(c.EDGE,color,strength),2+strength*2,true);
      path([[x,v],[cx+r+14,labelY],[641,labelY]],accent,2);
      oval(x,v,5,accent);oval(660,labelY,18,c.PAPER,accent,2);
      text(l.i+1,660,labelY+1,20,accent,26,face);
      const note=active.reverse().join(' ');
      text(l.name.toUpperCase(),x0,labelY,28,accent,140,face,'left');
      text(note,x0+width,labelY,29,accent,188,mono,'right');
      if(m.channels.length<=5)text(n+' / '+l.events.length+' hits',x0,top+height+26,20,c.QUIET,width,mono,'left','normal');
    });
  }
  technicalScene({id:'assembly',name:'Assembly',starts:'dark',looks:LOOKS,font:face,delay:.23,layout,base,paint});
})();
