// BOTANICAL: a page from an old plant book, drawn by the song.
// A stem is a plant, and each has its own kind of flower. A pitch is a flower on it: higher notes flower higher up.
// The stalk grows just ahead of the music and a bud is waiting when the note comes. The note opens the flower, which
// stays wide open while it sounds, lets go one ring of pollen, then half closes. Drums are mushrooms that get squashed.
// Vocals are a tall bellflower: low bells are the low frequencies of the voice, high bells the high ones, and they ring on every word.
// The snail crosses the page once per song. By the end the whole bouquet is there.

(() => {
  const LOOKS = {
    light: {                                                       // a hand-coloured print on old paper
      PAPER: '#f4ecda', INK: '#2f2a20', QUIET: '#6e6450', CARD: '#fffaee', HALO: '#ece1c8', LEAF: '#7f9b62', STALK: '#4d6a3d', DRUMS: '#b0602c',
      COLORS: ['#cf3f36', '#3a68b4', '#c77a12', '#8a4aa5', '#c74a86', '#1f8a86', '#a8552f', '#6a6fc4'],
    },
    dark: {                                                        // the same garden by moonlight
      PAPER: '#0e1a20', INK: '#eef0e2', QUIET: '#93a6a5', CARD: '#15252c', HALO: '#182a33', LEAF: '#3c6350', STALK: '#6d9c7c', DRUMS: '#dc9c68',
      COLORS: ['#ff8076', '#86b4ff', '#f7bd58', '#cd9bf0', '#ff97c6', '#62d3cb', '#eba27c', '#a9aefb'],
    },
  };
  let PAPER, INK, QUIET, CARD, HALO, LEAF, STALK, DRUMS, COLORS;
  const wear = look => { ({ PAPER, INK, QUIET, CARD, HALO, LEAF, STALK, DRUMS, COLORS } = tinted(LOOKS[look])); };
  // Lettered like an old botanical plate: slim Garamond, plant names in italics, small capitals for who made it, and a leaf for every stem
  const FONT = 'Garamond, "EB Garamond", "Apple Garamond", "Hoefler Text", "Palatino Linotype", Palatino, Georgia, serif';
  const lettering = () => ({ title: `italic 400 92px ${FONT}`, credit: `small-caps 400 40px ${FONT}`, side: `400 44px ${FONT}`, name: `italic 400 35px ${FONT}`, note: `700 40px ${FONT}`, ink: mix(STALK, INK, 0.42),
    mark: (x, y, g) => {
      g.save(); g.translate(x + 5, y + 50); g.rotate(0.05);
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-13, -22, -10, -52, 2, -74); g.bezierCurveTo(11, -50, 12, -22, 0, 0); g.fill();
      g.strokeStyle = PAPER; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -4); g.lineTo(1.5, -56); g.stroke(); g.restore();
    } });

  // One flower per colour: petals, half their width, how they end, and how wide the leaves are
  const KINDS = [
    { n: 6, w: 0.42, tip: 'round', leaf: 0.2 }, { n: 8, w: 0.23, tip: 'point', leaf: 0.12 }, { n: 14, w: 0.13, tip: 'round', leaf: 0.26 }, { n: 5, w: 0.46, tip: 'notch', leaf: 0.16 },
    { n: 10, w: 0.2, tip: 'round', leaf: 0.22 }, { n: 5, w: 0.36, tip: 'point', leaf: 0.3 }, { n: 8, w: 0.3, tip: 'notch', leaf: 0.14 }, { n: 12, w: 0.17, tip: 'point', leaf: 0.2 },
  ];

  function prepare(song, w, h, look) {
    wear(look);
    const { midi, duration } = song, { lines: stems, drums, voice } = toLines(midi, COLORS.length), kit = drumKit(drums);
    const head = headerSize(stems.length + !!voice + !!drums.length), view = viewOf(head, w, h);
    const ground = view.h - 105, count = stems.length + !!voice;
    const lines = stems.map(stem => ({ ...spreadPitches(stem, stems, { high: 100, low: ground - 135 }), color: COLORS[stem.tint], kind: KINDS[stem.tint], opens: stem.notes[0].start, board: boardOf(stem.notes) }));

    // From the bass on the left to the highest lead on the right
    const margin = count === 2 ? 310 : count > 5 ? 115 : 205, wide = count > 1 ? (w - margin * 2) / (count - 1) : 420;
    const places = Array.from({ length: stems.length }, (_, i) => i + !!voice);
    lines.forEach((line, i) => { line.place = places[i]; line.x = count > 1 ? margin + places[i] * wide : w / 2; });

    for (const line of lines) {
      const last = line.ys.length - 1, reach = Math.min(92, wide * 0.24);
      const room = line.ys.reduce((least, y, k) => k > 1 ? Math.min(least, line.ys[k - 2] - y) : least, Infinity);      // to the next flower on the same side
      line.size = clamp(Math.min(count > 2 ? 68 : 90, wide * 0.25, room * 0.56), 15, 90);
      line.bend = y => { const up = (ground - y) / ground; return line.x + Math.min(30, wide * 0.09) * Math.sin(up * 4.4) * (line.place % 2 ? -1 : 1); };
      line.lean = (y, t) => line.bend(y) + 13 * ((ground - y) / ground) ** 2 * Math.sin(Math.PI * 2 * t * Math.max(1, Math.round(duration / 3.4)) / duration + line.place * 1.9);      // wind, in whole swings per song
      line.spots = spotsOf(line).map(s => {
        const side = s.k === last ? 0 : (last - s.k) % 2 ? -1 : 1, from = Math.min(ground - 8, s.y + (side ? 66 : 0));
        return { ...s, side, from, reach: side * reach, x: line.bend(from) + side * reach, turn: s.k * 0.7 };
      });
      line.rises = [];                                             // the stalk is there on time for every new highest flower
      for (const s of [...line.spots].sort((a, b) => a.opens - b.opens)) {
        const to = s.side ? s.from - 22 : s.y;
        if (!line.rises.length || to < line.rises[line.rises.length - 1].to) line.rises.push({ t: s.opens, to });
      }
      const size = Math.min(135, wide * 0.36);
      line.leaves = [{ y: ground - 10, side: 1, size }, { y: ground - 16, side: -1, size: size * 0.85 }];
      for (let y = ground - 120, side = -1; y > line.ys[0] + 85; y -= 105, side = -side) line.leaves.push({ y, side, size: size * lerp(0.9, 0.6, (ground - y) / ground) });
    }

    const bell = voice && { ...voice, color: COLORS[voice.tint], place: 0, x: count > 1 ? margin : w / 2, top: 250, size: clamp(wide * 0.27, 30, 80) };
    if (bell) bell.bells = Array.from({ length: 9 }, (_, i) => ({ y: lerp(ground - 230, bell.top + 10, i / 8), side: i === 8 ? 0 : i % 2 ? 1 : -1 }));

    const xs = [...lines, ...(bell ? [bell] : [])].map(l => l.x).sort((a, b) => a - b), gaps = xs.slice(1).map((x, i) => (x + xs[i]) / 2);
    const caps = kit.map((d, i) => ({ ...d, size: { Kick: 1.3, Snare: 1, Hat: 0.75 }[d.name] * (count ? 1 : 3.2), x: gaps.length >= kit.length ? gaps[Math.floor((i + 0.5) * gaps.length / kit.length)] : 250 + i * 290 }));

    const keys = [...lines, ...extraKeys(midi, voice, drums, COLORS, DRUMS)];
    const camera = planCamera({
      view, bars: midi.bars, duration, home: [w / 2, view.h / 2, 1],
      grow: [...lines.flatMap(l => l.spots.map(s => ({ t: s.opens, box: [s.x - 110, s.y - Math.max(100, 1.65*l.size), s.x + 110, s.y + 160] }))),
        ...caps.map(c => ({ t: c.opens, box: [c.x - 120 * c.size, ground - 130 * c.size, c.x + 120 * c.size, ground + 60] })), ...(bell ? [{ t: bell.opens, box: [bell.x - 120, bell.top, bell.x + 120, ground] }] : [])],
      targets: [...rideAlong(lines), ...stayPut(voice, bell?.x, ground * 0.5)],
    });
    return { view, head, keys, lines, bell, caps, camera, ground, wide, beats: beatsOf(midi) };
  }

  function draw(g, w, h, f, m) {
    wear(f.look);
    const { t } = f, { view, ground } = m, cam = cameraAt(m.camera, f.camera, t, m.beats);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(view.x + view.w / 2, view.y + view.h / 2);
    g.rotate(cam.turn);
    g.scale(cam.zoom, cam.zoom);
    g.translate(-cam.x, -cam.y);
    g.lineCap = g.lineJoin = 'round';

    haze(g, w / 2, ground * 0.5, 760, 760, HALO, 0.9);             // the sun, or the moon
    g.fillStyle = orb(g, w / 2, ground * 0.5, 440, HALO, 0.1); g.beginPath(); g.arc(w / 2, ground * 0.5, 440, 0, 7); g.fill();
    if(hybrid){
      for(let i=0;i<64;i++){
        const a=i*Math.PI/32,band=f.signal[i%6],r=450+band.level*110;
        const x=540+r*Math.sin(a),y=ground*.5+r*Math.cos(a);
        haze(g,x,y,32,32,COLORS[i%6],band.level*.47);
        g.fillStyle=COLORS[i%6];g.beginPath();g.arc(x,y,1+band.level*4,0,7);g.fill();
      }
    }
    m.far ??= [[5, 0.13, 9], [17, 0.24, 4]].map(([seed, k, blur]) => backdrop(['garden', seed, PAPER, STALK].join(), w + 400, 620, c => {      // the garden behind, out of focus
      const next = chance(seed); c.filter = `blur(${blur}px)`; c.fillStyle = c.strokeStyle = mix(PAPER, STALK, k); c.lineCap = 'round';
      const near = (x0, y0, x1, y1, draw) => { const p = blur * 3 + 5, a = Math.floor(x0 - p), b = Math.floor(y0 - p); c.save(); c.beginPath(); c.rect(a, b, Math.ceil(x1 + p) - a, Math.ceil(y1 + p) - b); c.clip(); c.beginPath(); draw(); c.restore(); };      // blurs only around the shape: the same picture, far quicker
      for (let x = 0; x < w + 400; x += 60 + 70 * next()) {
        const tall = 150 + 400 * next() * (seed > 9 ? 0.62 : 1), lean = 70 * (next() - 0.5), n = 5 + Math.floor(next() * 5);
        c.lineWidth = 6; near(Math.min(x, x + lean), 620 - tall, Math.max(x, x + lean), 624, () => { c.moveTo(x, 620); c.quadraticCurveTo(x, 620 - tall * 0.6, x + lean, 620 - tall); c.stroke(); });
        for (let i = 1; i <= n; i++) for (const s of [-1, 1]) { const q = i / n, L = 78 * (1.15 - q), cx = x + lean * q * q + s * L * 0.5, cy = 620 - tall * q + 14, r = L * 0.55; near(cx - r, cy - r, cx + r, cy + r, () => { c.ellipse(cx, cy, r, L * 0.17, -s * 0.55, 0, 7); c.fill(); }); }
      }
    }));
    const breeze = Math.sin(Math.PI * 2 * t * Math.max(1, Math.round(f.duration / 7)) / f.duration);
    m.far.forEach((picture, i) => g.drawImage(picture, -200 + (6 + 9 * i) * breeze + (cam.x - w / 2) * (0.45 - 0.2 * i), ground - 620));
    const soil = g.createLinearGradient(0, ground, 0, ground + 230); soil.addColorStop(0, mix(PAPER, STALK, 0.26)); soil.addColorStop(1, PAPER); g.fillStyle = soil; g.fillRect(-700, ground, w + 1400, 232);
    g.strokeStyle = QUIET; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-700, ground); g.lineTo(w + 700, ground); g.stroke();

    // Solo emphasis scales the entire plant from the ground, including the petals.
    const tall=line=>{
      const natural=.87+.18*line.stage(t);
      const full=ground-line.ys.at(-1)+1.52*line.size+6;
      return Math.min(natural,(ground-cam.ceiling)/full);
    };
    spotlight(g, m.lines, line => { const k = tall(line); g.save(); g.translate(line.x, ground); g.scale(k, k); g.translate(-line.x, -ground); plant(g, line, t, m); g.restore(); });
    for (const line of m.lines) glides(g, line, t, between(line, s => { const k = tall(line); return [lerp(line.x, line.lean(s.from, t) + s.reach, k), lerp(ground, s.side ? s.y : s.from, k)]; }), { wide: 10, head: (x, y, a) => butterfly(g, x, y, a, line.color, line.size, t) });
    if (m.bell) spotlight(g, [m.bell], b => bellflower(g, b, f, m));
    for (const cap of m.caps) if (t >= cap.opens) mushroom(g, cap, t, ground);
    snail(g, lerp(90, w - 90, t / f.duration), ground, t);
    g.restore();

    drawHeader(g, w, f, { ...m.head, keys: m.keys, ink: INK, quiet: QUIET, paper: PAPER, font: FONT, type: lettering() });
  }

  // It carries a glide from flower to flower
  function butterfly(g, x, y, angle, color, size, t) {
    const s = Math.max(26, size * 0.75), flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 30));
    softSpot(g, x + 8, y + 14, s, s * 0.8, 0.3);
    g.save(); g.translate(x, y); g.rotate(angle + Math.PI / 2);
    for (const side of [-1, 1]) { g.save(); g.scale(side * flap, 1); g.fillStyle = orb(g, s * 0.5, -s * 0.2, s * 0.8, mix(color, CARD, 0.25), 0.3); g.beginPath(); g.ellipse(s * 0.5, -s * 0.3, s * 0.55, s * 0.42, -0.5, 0, 7); g.ellipse(s * 0.38, s * 0.36, s * 0.38, s * 0.32, 0.5, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = INK; g.beginPath(); g.ellipse(0, 0, s * 0.09, s * 0.5, 0, 0, 7); g.fill();
    g.restore();
  }

  function plant(g, line, t, { ground, wide }) {
    let top = ground;
    for (const r of line.rises) top = lerp(top, r.to, easeInOut((t - Math.max(0, r.t - 0.6)) / (r.t < 0.6 ? 0.95 : 0.6)));      // at the very start there is only soil
    top = lerp(ground, top, stays(t));                             // and back into it at the end
    if (top > ground - 4) return;
    const x = line.x, thick = 1 + 2.2 * (line.energy ? line.energy(t) : 0);

    foot(g, x, ground, wide, line);

    for (const leaf of line.leaves) {
      const k = easeOut((leaf.y - top) / 110);
      if (leaf.y > top) drawLeaf(g, line.lean(leaf.y, t), leaf.y, leaf.side, leaf.size * k, line.kind.leaf);
    }

    const left = [], right = [];
    for (let y = ground; ; y = Math.max(top, y - 24)) {
      const half = lerp(6.5, 3, (ground - y) / ground) * thick, cx = line.lean(y, t);
      left.push([cx - half, y]); right.unshift([cx + half, y]);
      if (y <= top) break;
    }
    g.fillStyle = STALK; tracePath(g, [...left, ...right]); g.closePath(); g.fill();
    g.save(); g.translate(3, 0); tracePath(g, left); g.globalAlpha = 0.28; g.strokeStyle = '#ffffff'; g.lineWidth = 2.2; g.stroke(); g.restore();
    g.save(); g.translate(-2.5, 0); tracePath(g, right); g.globalAlpha = 0.24; g.strokeStyle = '#000000'; g.lineWidth = 3.5; g.stroke(); g.restore();

    for (const s of line.spots) {
      const k = stays(t) * easeOut((t - Math.max(s.opens < 0.6 ? 0.35 : 0, s.opens - 0.4)) / (s.opens < 0.6 ? 0.55 : 0.4)) * (s.side ? clamp((s.from - top) / 20, 0, 1) : 1);      // the bud comes out just before its first note
      if (!k) continue;
      const from = Math.max(s.from, top), bx = line.lean(from, t), x = bx + s.reach * k, y = s.side ? lerp(from, s.y, k) : from;      // the top one rides up on the stalk
      if (s.side) { g.strokeStyle = STALK; g.lineWidth = 5 * Math.sqrt(thick); g.beginPath(); g.moveTo(bx, from); g.quadraticCurveTo(bx + s.reach * 0.8 * k, lerp(from, s.y, 0.2 * k), x, y); g.stroke(); }
      const visit = s.visits[countUntil(s.visits, t, 't') - 1], { swell, ring } = visit ? notePulse(visit.note, t) : { swell: 0, ring: 1 };
      if (ring < 1) {                                              // pollen
        g.fillStyle = line.color; g.globalAlpha = (1 - ring) ** 1.3;
        for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + s.turn, d = line.size * (1 + 0.95 * easeOut(ring)); g.beginPath(); g.arc(x + d * Math.cos(a), y + d * Math.sin(a), 1.5 + 5 * (1 - ring), 0, 7); g.fill(); }
        g.globalAlpha = 1;
      }
      if(visit && swell>.015) haze(g,x,y,line.size*2.7,line.size*2.7,line.color,Math.min(.6,swell+.23*drive(line.part,t)));
      flower(g, x, y, line, s, visit ? Math.min(1.15, swell * 2) : 0, (visit ? 0.45 + 0.55 * easeOut((t - s.opens) / 0.12) : 0.45 * k) * Math.min(1, k * 2));
    }
  }

  function bellflower(g, b, f, { ground, wide }) {
    const { t } = f, grown = easeInOut((t - b.opens + 0.7) / 0.7);
    if (!grown) return;
    const { hit, ring } = sung(b, t), bars = voiceBars(f, b, b.bells.length), top = lerp(ground, b.top, grown), S = b.size, edge = mix(b.color, INK, 0.45);
    const lean = y => b.x + 14 * ((ground - y) / ground) ** 2 * Math.sin(Math.PI * 2 * t * Math.max(1, Math.round(f.duration / 3.4)) / f.duration);
    foot(g, b.x, ground, wide, b);
    for (const side of [1, -1]) for (const [y, size] of [[ground - 12, 1.9], [ground - 90, 1.4]]) if (y > top) drawLeaf(g, lean(y), y, side, S * size * easeOut((y - top) / 110), 0.13);
    g.strokeStyle = STALK; g.lineWidth = 10 + 4 * hit; g.beginPath(); for (let y = ground; y > top; y -= 24) g.lineTo(lean(y), y); g.lineTo(lean(top), top); g.stroke();
    b.bells.forEach(({ y, side }, i) => {
      const k = easeOut((y - top + 12) / 90), open = Math.min(1, bars[i] * 1.5), x0 = lean(y);
      if (k <= 0) return;
      const x = x0 + side * S * 0.85 * k, hang = y + S * 0.05, size = S * k * (0.78 + 0.5 * open);
      g.strokeStyle = STALK; g.lineWidth = 5; g.beginPath(); g.moveTo(x0, y + 14); g.quadraticCurveTo(lerp(x0, x, 0.7), hang - 22, x, hang); g.stroke();
      if (ring < 1 && bars[i] > 0.12) {                            // a word leaves the bells as pollen
        g.fillStyle = b.color; g.globalAlpha = (1 - ring) ** 1.3;
        for (let j = -2; j <= 2; j++) { const a = Math.PI / 2 - side * 0.3 + j * 0.34, d = size * (1.1 + 0.8 * easeOut(ring)); g.beginPath(); g.arc(x + d * Math.cos(a), hang + d * Math.sin(a), 1.5 + 5 * (1 - ring), 0, 7); g.fill(); }
        g.globalAlpha = 1;
      }
      const W = size * (0.36 + 0.34 * open), L = size;
      g.save(); g.translate(x, hang); g.rotate(-side * (0.12 + 0.4 * open) + 0.1 * hit * Math.sin(t * 30 + i));
      g.beginPath(); g.moveTo(-L * 0.1, 0); g.bezierCurveTo(-L * 0.46, L * 0.14, -L * 0.2, L * 0.66, -W, L); g.quadraticCurveTo(0, L * 1.2, W, L); g.bezierCurveTo(L * 0.2, L * 0.66, L * 0.46, L * 0.14, L * 0.1, 0); g.closePath();
      g.fillStyle = litX(g, -W, W, mix(mix(b.color, PAPER, 0.45), b.color, open * 1.5), 0.3); g.fill(); g.strokeStyle = edge; g.lineWidth = 2.5; g.stroke();
      g.fillStyle = mix(b.color, INK, 0.4); g.beginPath(); g.ellipse(0, L, W * 0.86, L * 0.1 * (0.5 + open), 0, 0, 7); g.fill();
      g.fillStyle = CARD; g.beginPath(); g.arc(0, L * 1.06, L * 0.09, 0, 7); g.fill();
      g.restore();
    });
  }

  // Roots and caption, as in the books
  function foot(g, x, ground, wide, { name }) {
    softSpot(g, x + 16, ground + 3, 92, 17, 0.5);
    g.strokeStyle = QUIET; g.lineWidth = 2.5;
    for (const [dx, dy] of [[-34, 30], [-14, 46], [8, 50], [30, 34]]) { g.beginPath(); g.moveTo(x, ground); g.quadraticCurveTo(x + dx * 0.2, ground + dy * 0.7, x + dx, ground + dy); g.stroke(); }
    if (wide <= 150) return;
    g.fillStyle = QUIET; g.font = `italic 400 37px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(fitText(g, name, wide - 20), x, ground + 88);
  }

  // open: 0 is half closed, 1 is wide open
  function flower(g, x, y, line, s, open, scale) {
    const { n, w, tip } = line.kind, R = line.size * scale * (0.72 + 0.36 * open), color = mix(mix(line.color, PAPER, 0.5), line.color, open * 1.4);
    softSpot(g, x + R * 0.16, y + R * 0.3, R * 1.3, R * 1.25, 0.2 + 0.18 * open);
    const cup = [color, mix(color, '#000000', 0.2)].map(c => { const fill = g.createRadialGradient(0, 0, R * 0.22, 0, 0, R * 1.04); fill.addColorStop(0, mix(c, '#000000', 0.42)); fill.addColorStop(0.5, c); fill.addColorStop(1, mix(c, '#ffffff', 0.26)); return fill; });      // deep in the middle, bright at the tips
    g.save();
    g.translate(x, y); g.rotate(s.turn + 0.12 * open);
    g.strokeStyle = mix(line.color, INK, 0.45); g.lineWidth = 2;
    for (const back of [true, false]) for (let i = 0; i < n; i++) {
      if ((i % 2 === 0) !== back) continue;
      g.save(); g.rotate(i * Math.PI * 2 / n);
      petal(g, R, R * w * (0.72 + 0.28 * open), tip);
      g.fillStyle = cup[+back]; g.fill(); g.stroke();
      g.restore();
    }
    g.restore();
    const r = Math.max(line.size >= 40 ? 21 : 0, line.size * 0.37) * (scale < 0.5 ? scale : 1) * (1 + 0.25 * open);
    softSpot(g, x + 2, y + 4, r * 1.4, r * 1.4, 0.5);
    g.fillStyle = orb(g, x, y, r, CARD, 0.1); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = mix(line.color, INK, 0.45); g.lineWidth = 2.5; g.stroke();
    if (r < 18) return;
    g.fillStyle = INK; g.font = `700 ${r * (s.name.length > 3 ? 0.94 : s.name.length > 2 ? 1.1 : 1.28)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(s.name, x, y + 2);
  }

  function petal(g, L, W, tip) {
    g.beginPath(); g.moveTo(0, 0);
    if (tip === 'round') { g.bezierCurveTo(L * 0.3, -W * 1.2, L, -W * 1.35, L, 0); g.bezierCurveTo(L, W * 1.35, L * 0.3, W * 1.2, 0, 0); }
    else if (tip === 'point') { g.bezierCurveTo(L * 0.3, -W * 1.4, L * 0.75, -W * 1.1, L * 1.06, 0); g.bezierCurveTo(L * 0.75, W * 1.1, L * 0.3, W * 1.4, 0, 0); }
    else { g.bezierCurveTo(L * 0.3, -W, L * 0.85, -W * 1.5, L, -W * 0.4); g.lineTo(L * 0.87, 0); g.lineTo(L, W * 0.4); g.bezierCurveTo(L * 0.85, W * 1.5, L * 0.3, W, 0, 0); }
  }

  function drawLeaf(g, x, y, side, size, wide) {
    g.save();
    g.translate(x, y); g.scale(side, 1); g.rotate(-0.62);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(size * 0.25, -size * wide * 1.5, size * 0.7, -size * wide * 1.2, size, 0); g.bezierCurveTo(size * 0.7, size * wide * 0.9, size * 0.25, size * wide, 0, 0);
    g.fillStyle = lit(g, -size * wide, size * wide * 0.8, LEAF, 0.3); g.fill();
    g.strokeStyle = STALK; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(size * 0.5, -size * wide * 0.2, size * 0.92, 0); g.stroke();
    g.restore();
  }

  function mushroom(g, cap, t, ground) {
    const hit = struck(cap.hits, t), s = cap.size * popIn((t - cap.opens) / 0.3 + 0.3) * stays(t);
    g.save();
    g.translate(cap.x, ground); g.scale(s * (1 + 0.28 * hit), s * (1 - 0.34 * hit));
    softSpot(g, 8, 2, 62, 13, 0.5);
    g.strokeStyle = mix(DRUMS, INK, 0.5); g.lineWidth = 2.5;
    g.fillStyle = litX(g, -14, 14, CARD, 0.2); g.beginPath(); g.moveTo(-9, -46); g.quadraticCurveTo(-8, -16, -14, 0); g.lineTo(14, 0); g.quadraticCurveTo(8, -16, 9, -46); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = orb(g, 0, -62, 46, mix(mix(DRUMS, PAPER, 0.35), DRUMS, hit * 1.5), 0.34);
    g.beginPath(); g.moveTo(-44, -44); g.bezierCurveTo(-42, -100, 42, -100, 44, -44); g.quadraticCurveTo(0, -34, -44, -44); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = CARD; for (const [x, y, r] of [[-18, -62, 6], [4, -74, 7], [23, -57, 5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.restore();
  }

  function snail(g, x, ground, t) {
    const reach = 3 * Math.sin(t * 5);
    g.save(); g.translate(x, ground - 3);
    g.strokeStyle = g.fillStyle = QUIET;
    g.lineWidth = 8; g.beginPath(); g.moveTo(-26, 0); g.lineTo(20 + reach, 0); g.lineTo(27 + reach, -11); g.stroke();
    g.lineWidth = 2.5; g.beginPath(); g.moveTo(26 + reach, -13); g.lineTo(24 + reach, -25); g.moveTo(29 + reach, -13); g.lineTo(33 + reach, -24); g.stroke();
    softSpot(g, 4, 5, 44, 8, 0.45);
    g.fillStyle = orb(g, -4, -16, 16, CARD, 0.22); g.beginPath(); g.arc(-4, -16, 16, 0, 7); g.fill(); g.stroke();
    g.beginPath(); for (let a = 0; a < 10; a += 0.3) g.lineTo(-4 + a * 1.25 * Math.cos(a), -16 + a * 1.25 * Math.sin(a)); g.stroke();
    g.restore();
  }

  SCENES.push({ category: 'Nature', id: 'botanical', name: 'Botanical', starts: 'light', looks: LOOKS, prepare, draw });
})();
