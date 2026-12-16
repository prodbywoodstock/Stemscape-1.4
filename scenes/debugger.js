// Debugger — a text-mode IDE where the song is the program: one function per
// stem and one line per pitch. Every played pitch is a breakpoint: the cyan
// execution bar stops on its line, the Watch window explains the note and the
// Call stack says who played it. The call is printed in the Output window, and
// each line keeps a count of how often it ran. Everything sits on one character
// grid with double-line windows and block shadows.
(() => {
  const LOOKS = {
    dark:{
      PAPER:'#0b1fa0', PANEL:'#0b1fa0', SIDE:'#00777f', OUT:'#000000', EDGE:'#d6d6d6', SHADOW:'#000000',
      MENU:'#c4c4c4', MENUINK:'#000000', HOT:'#c00000', INK:'#ffffff', QUIET:'#8fa0ff', KEY:'#ffff55', FN:'#55ffff',
      BAR:'#55ffff', BARINK:'#000000', BREAK:'#ff5555', CHANGED:'#ffff55', DRUMS:'#ffaa55',
      COLORS:['#ff5555','#55ff55','#ffff55','#ff55ff','#55ffff','#ffaa55','#aaaaff','#ffffff']
    },
    light:{
      PAPER:'#e8dfc3', PANEL:'#e8dfc3', SIDE:'#f6f0dc', OUT:'#1b237e', EDGE:'#1b237e', SHADOW:'#b3a57d',
      MENU:'#1b237e', MENUINK:'#ffffff', HOT:'#ffd54a', INK:'#1b237e', QUIET:'#7a7460', KEY:'#8e1f8f', FN:'#00695c',
      BAR:'#1b237e', BARINK:'#ffffff', BREAK:'#c62828', CHANGED:'#c62828', DRUMS:'#a24e00',
      COLORS:['#c62828','#2e7d32','#8d6e00','#8e1f8f','#00838f','#bf5a00','#3949ab','#37474f']
    }
  };
  const mono='"Lucida Console", Consolas, "Courier New", monospace';
  const EX=12, EW=660, ETOP=96, EBOT=846, CODE=96;
  const WX=596, WW=470;

  function layout(m) {
    const order=[...m.channels].reverse(), lines=[];
    for(const l of order){
      const fn=l.kind==='drum'?'drums':l.kind==='voice'?'vocals':l.name.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')||'part';
      l.fn=/^[0-9]/.test(fn)?'part_'+fn:fn;
      l.head=lines.length;
      lines.push({kind:'head',l});
      for(const p of [...l.spots].reverse()){ p.ln=lines.length; lines.push({kind:'call',l,p}); }
      lines.push({kind:'end',l});
    }
    const lh=Math.min(36,(EBOT-ETOP)/lines.length);
    lines.forEach((L,i)=>{ L.y=ETOP+i*lh; L.mid=L.y+lh/2; L.no=i+1; if(L.p){L.p.x=330;L.p.y=L.mid;} });
    m.lines=lines; m.lh=lh; m.size=clamp(lh*.66,10,22);
    m.most=Math.max(1,...m.spots.map(p=>p.visits.length));
  }
  const call=(e,full)=>{
    const l=e.line;
    if(l.kind==='drum')return `${l.fn}.hit(${e.p.name.toUpperCase()}${full?', '+techVel(e):''})`;
    if(l.kind==='voice')return `${l.fn}.sing(${full?techVel(e):''})`;
    return `${l.fn}.play("${e.p.label}"${full?', '+techVel(e)+', "'+techLength(e)+'"':''})`;
  };
  // A text-mode window: block shadow, fill, double border, title in the top edge
  function win(g,c,x,y,w,h,fill,title,active) {
    g.fillStyle=c.SHADOW; g.fillRect(x+14,y+14,w,h);
    g.fillStyle=fill; g.fillRect(x,y,w,h);
    const edge=contrast(fill,c.EDGE)<2?'#ffffff':c.EDGE;
    g.strokeStyle=edge; g.lineWidth=2;
    g.strokeRect(x+6,y+6,w-12,h-12); g.strokeRect(x+11,y+11,w-22,h-22);
    if(title){
      g.font='bold 20px '+mono; g.textAlign='center'; g.textBaseline='middle';
      const tw=g.measureText(' '+title+' ').width;
      g.fillStyle=active?edge:fill; g.fillRect(x+w/2-tw/2,y,tw,18);
      g.fillStyle=active?fill:edge; g.fillText(' '+title+' ',x+w/2,y+9);
    }
  }
  // One line of code; drawn into the static layer, and again over the execution bar
  function codeLine(g,m,c,L,inverse) {
    const size=m.size, col=k=>inverse?c.BARINK:k;
    g.textAlign='left'; g.textBaseline='middle';
    g.font='bold '+size+'px '+mono;
    g.fillStyle=inverse?c.BARINK:c.QUIET; g.fillText(String(L.no).padStart(3,' '),EX+20,L.mid);
    if(L.kind==='head'){
      let x=CODE; g.fillStyle=col(c.KEY); g.fillText('PROCEDURE ',x,L.mid); x+=g.measureText('PROCEDURE ').width;
      g.fillStyle=col(c.FN); g.fillText(L.l.fn.toUpperCase(),x,L.mid); x+=g.measureText(L.l.fn.toUpperCase()).width;
      g.fillStyle=col(c.INK); g.fillText(';',x,L.mid);
    }else if(L.kind==='end'){g.fillStyle=col(c.KEY);g.fillText('END;',CODE,L.mid);}
    else{
      const {l,p}=L, verb=l.kind==='drum'?'Hit':l.kind==='voice'?'Sing':'Play', arg=l.kind==='drum'?p.name.toUpperCase():l.kind==='voice'?'':`'${p.label}'`;
      let x=CODE+size*1.3;
      g.fillStyle=col(c.INK); g.fillText(verb+'(',x,L.mid); x+=g.measureText(verb+'(').width;
      g.fillStyle=inverse?c.BARINK:l.kind==='drum'?c.DRUMS:l.color; g.fillText(arg,x,L.mid); x+=g.measureText(arg).width;
      g.fillStyle=col(c.INK); g.fillText(');',x,L.mid);
    }
  }

  // The windows and the code never change: drawn once
  function base({g,m,c}) {
    win(g,c,EX,ETOP-34,EW,EBOT-ETOP+60,c.PANEL,'SONG.PAS',true);
    for(const L of m.lines)codeLine(g,m,c,L,false);
  }

  function paint({g,m,c,t,f,now,text,rect,oval,path,drawChannel,state,moving,flight,played,arrived}) {
    const {INK,QUIET,BAR,BARINK,BREAK,CHANGED,SIDE,OUT,MENU,MENUINK,HOT}=c;
    const group=techGroup(m,played), latest=group[0], age=latest?t-latest.start:9, paused=age<.35, lh=m.lh;

    // ---- menu bar ----
    rect(0,0,1080,40,MENU);
    let mx=18;
    g.font='bold 22px '+mono; g.textAlign='left'; g.textBaseline='middle';
    for(const w of ['File','Edit','Run','Debug','Watch']){g.fillStyle=HOT;g.fillText(w[0],mx,21);g.fillStyle=MENUINK;g.fillText(w.slice(1),mx+g.measureText(w[0]).width,21);mx+=g.measureText(w+'   ').width;}
    text(paused?'BREAK':'RUN',1062,21,22,paused?HOT:MENUINK,160,mono,'right');

    // ---- the editor: held lines, run counts, breakpoints, the execution bar ----
    drawChannel(l=>{
      for(const p of l.spots){
        const L=m.lines[p.ln], s=state(p);
        if(s.held){g.globalAlpha*=.3;rect(CODE-8,L.y+1,EW-CODE-30,lh-2,l.color);g.globalAlpha/=.3;}
        if(s.count){
          const w=Math.min(70,7*Math.ceil(10*s.count/m.most));
          text('×'+s.count,WX-14,L.mid,Math.min(m.size,18),QUIET,80,mono,'right');
          rect(WX-90-w,L.mid-2,w,4,mix(c.PANEL,l.color,.7));
        }
        oval(EX+82,L.mid,Math.min(7,lh*.3),s.count?BREAK:mix(c.PANEL,BREAK,.35));
      }
    });
    for(const e of group){
      const L=m.lines[e.p.ln];
      if(!L)continue;
      if(e===latest){rect(EX+14,L.y,EW-28,lh,BAR);codeLine(g,m,c,L,true);}
      else{g.globalAlpha=.35;rect(EX+14,L.y,EW-28,lh,BAR);g.globalAlpha=1;}
    }

    // ---- Watch ----
    const WY=150, WH=430;
    win(g,c,WX,WY,WW,WH,SIDE,'WATCH',false);
    if(latest){
      const prev=techGroup(m,played-group.length)[0], l=latest.line;
      const sounding=m.events.slice(Math.max(0,played-200),played).filter(e=>e.line.kind!=='drum'&&t<e.end).length;
      const chord=group.filter(e=>e.line===l).length;
      const vars=[
        ['PART',l.name.toUpperCase(),prev?.line!==l,l.color],
        [l.kind==='drum'?'DRUM':'PITCH',l.kind==='voice'?'—':l.kind==='drum'?latest.p.name.toUpperCase():latest.p.label,prev?.p!==latest.p,INK],
        ['VEL',String(techVel(latest)),prev&&techVel(prev)!==techVel(latest),INK],
        ['LENGTH',l.kind==='drum'?'—':techLength(latest),prev&&techLength(prev)!==techLength(latest),INK],
        ['AT',techAt(latest.pos),true,INK],
        ['CHORD',String(chord),prev&&chord>1,INK],
        ['VOICES',String(sounding),false,INK],
      ];
      vars.forEach(([k,v,changed,col],i)=>{
        const y=WY+52+i*52, hot=changed&&age<.6;
        if(hot){g.globalAlpha=.3*(1-age/.6);rect(WX+16,y-22,WW-32,44,CHANGED);g.globalAlpha=1;}
        text(k+':',WX+28,y,22,QUIET,150,mono,'left');
        text(v,WX+WW-28,y,i<2?28:24,hot?CHANGED:col,260,mono,'right');
      });
    }
    // ---- Call stack ----
    const CY=610, CH=236;
    win(g,c,WX,CY,WW,CH,SIDE,'CALL STACK',false);
    if(latest){
      const l=latest.line, frames=[[call(latest,false)],[l.fn.toUpperCase()],['BAR'+(Math.floor(latest.pos)+1)],['SONG']];
      frames.forEach(([name],i)=>{
        const y=CY+48+i*44;
        if(i===0)rect(WX+18,y-19,WW-36,38,BAR);
        text(name,WX+34,y,20,i===0?BARINK:INK,WW-70,mono,'left');
      });
    }

    // ---- Output ----
    const OY=902, OH=360;
    win(g,c,EX,OY,1054,OH,OUT,'OUTPUT',false);
    const rows=8, first=Math.max(0,arrived-rows);
    for(let i=first;i<arrived;i++){
      const e=m.events[i], y=OY+44+(i-first)*38, fresh=Math.exp(-6*(t-e.arrival)), last=i===arrived-1;
      if(last&&fresh>.05){g.globalAlpha=.4*fresh;rect(EX+16,y-17,1022,34,e.line.color);g.globalAlpha=1;}
      text(techAt(e.pos)+'  '+call(e,true),EX+30,y,21,last?(c.OUT==='#000000'?'#ffffff':'#ffd54a'):(c.OUT==='#000000'?'#aaaaaa':'#c5cae9'),880,mono,'left');
    }
    text(arrived+' CALLS',1048,OY+OH-30,18,c.OUT==='#000000'?'#aaaaaa':'#c5cae9',200,mono,'right');
    // Each call travels from its line to the output
    for(const e of moving){
      const L=m.lines[e.p.ln];
      if(!L)continue;
      const u=easeInOut(flight(e)), y1=OY+44+Math.min(rows-1,arrived-first)*38;
      const x=lerp(380,EX+90,u), y=lerp(L.mid,y1,u);
      rect(x-30,y-13,60,26,e.line.color);
      text(e.line.kind==='pitch'?e.p.label:e.p.name.slice(0,3).toUpperCase(),x,y,16,'#000000',56,mono);
    }
    // ---- status line ----
    rect(0,1290,1080,30,MENU);
    text('F7 Trace   F8 Step   '+techAt(now)+'   '+arrived+'/'+m.events.length,18,1305,18,MENUINK,1040,mono,'left');
  }
  technicalScene({id:'debugger',name:'Debugger',starts:'dark',looks:LOOKS,font:mono,delay:.3,layout,base,paint});
})();
