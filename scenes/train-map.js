// TRAIN MAP
// Each stem is a line and its notes are the stations. Up is always higher: every line climbs from its lowest
// note to its highest, and bigger jumps are longer rides. Every note is a train arriving, exactly on time, and
// the station swells and fills for as long as the note sounds. Track appears the first time a melody goes
// somewhere new, so the finished map is a picture of the song. Two lines that share a note swap sides there,
// at an interchange. The board at the top shows what each stem is playing and whether it just went up or down.
// Drums are the circle line: one lap per bar. Vocals are the station announcements: a sign whose loudspeaker calls out every
// word and shows its frequencies. The boat on the river shows how far through the song you are.

(() => {
  // Day map and night map. CARD fills an idle station, ON is text on a line's colour, LAMP the arrows on a train.
  const LOOKS = {
    light: {
      PAPER: '#f4f6f4', INK: '#1b2430', QUIET: '#667282', CARD: '#ffffff', ON: '#ffffff', WATER: '#dfebf1', LAMP: '#ffe9a8', CIRCLE: '#f4b400',
      COLORS: ['#d9322e', '#1f5fb8', '#1b8a4c', '#ef7d22', '#7a3f99', '#0a9aa3', '#e06aa2', '#8a5a2b'],
    },
    dark: {
      PAPER: '#10161d', INK: '#e9eef2', QUIET: '#94a2af', CARD: '#1b242e', ON: '#0d1218', WATER: '#1a2835', LAMP: '#10161d', CIRCLE: '#ffc933',
      COLORS: ['#ff6f66', '#62a3ff', '#45cf85', '#ffa05a', '#bd90f5', '#3cc9d2', '#f693c4', '#cda173'],
    },
  };
  let PAPER, INK, QUIET, CARD, ON, WATER, LAMP, CIRCLE, COLORS;
  const wear = look => { ({ PAPER, INK, QUIET, CARD, ON, WATER, LAMP, CIRCLE, COLORS } = tinted(LOOKS[look])); };
  const FONT = '"Gill Sans Nova", "Gill Sans MT", "Gill Sans", "Segoe UI", system-ui, sans-serif';

  // The map is drawn at video size inside this area; y grows downwards, as on screen
  const HIGH = 60, LOW = 1330, MIDDLE = 540, CIRCLE_R = 250, HUB = [540, 700];
  const RIVER = [[640, -1200], [640, 60], [1000, 420], [1000, 900], [300, 1600], [300, 2600]];
  const TRACK = 15, TRAIN = 84, MAX_TRAINS = 4;

  // ---------- planning: everything that does not depend on the current moment ----------

  function prepare(song, w, h, look) {
    wear(look);
    const { lines: stems, drums, voice } = toLines(song.midi, COLORS.length);
    const head = headerSize(stems.length + !!voice + !!drums.length), header = head.height;
    const view = viewOf(head, w, h);

    const lines = stems.map((stem, i) => ({ ...spreadPitches(stem, stems, { high: HIGH, low: voice ? LOW - 200 : LOW }), color: COLORS[stem.tint] }));
    const { stations, gap } = route(lines);
    for (const line of lines) { planTrains(line); line.board = boardOf(line.notes); }
    const circle = drums.length ? planCircle(drums, song.midi.bars) : null;

    const river = makePath(RIVER, 200, 8), seen = river.points.map((p, i) => [p[1], i * river.step]).filter(([y]) => y > 20 && y < view.h - 60);
    const grow = stations.map(s => ({ t: s.opens, box: [s.x - 90, s.y - 90, s.x + 90, s.y + 90] }));
    if (circle) grow.push({ t: circle.opens, box: [HUB[0] - 280, HUB[1] - 280, HUB[0] + 280, HUB[1] + 280] });
    const sign = voice && { ...voice, color: COLORS[voice.tint], x: MIDDLE, y: lines.length || circle ? LOW - 22 : 620 };
    if (sign) grow.push({ t: sign.opens, box: [sign.x - 330, sign.y - 80, sign.x + 330, sign.y + 80] });
    const camera = planCamera({
      grow, view, bars: song.midi.bars, duration: song.duration, home: [w / 2, 695, Math.min(1, view.h / 1400)],
      targets: [...lines.map(line => ({ part: line.part, notes: line.notes, at: t => middleOfTrains(line, t) })), ...stayPut(voice, sign?.x - 105, sign?.y - 60)],
    });
    return { view, head, keys: [...lines, ...extraKeys(song.midi, voice, drums, COLORS, CIRCLE)], lines, circle, sign, stations, gap, camera, river, sail: [seen[0][1], seen[seen.length - 1][1]].reverse(), beats: beatsOf(song.midi) };
  }

  // Lines run in parallel lanes and change places where two neighbours share a note. Tries the possible
  // connections between neighbours.
  function route(lines) {
    const K = lines.length, width = K < 3 ? (K - 1) * 420 : 740, gap = K > 1 ? width / (K - 1) : 0, lane = i => MIDDLE - width / 2 + i * gap;
    const shared = [];
    for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++)
      lines[i].pitches.forEach((p, m) => lines[j].pitches.forEach((q, n) => {
        const off = Math.abs(lines[i].ys[m] - lines[j].ys[n]);
        if (p % 12 === q % 12 && off < 150) shared.push({ i, j, m, n, off, y: (lines[i].ys[m] + lines[j].ys[n]) / 2 });
      }));
    shared.sort((a, b) => b.y - a.y);

    const attempt = order => {
      const where = [], swaps = [], busy = lines.map(() => Infinity), ys = lines.map(l => [...l.ys]), pairs = new Set();
      order.forEach((line, at) => { where[line] = at; });
      let score = 0;
      for (const s of shared) {
        const { i, j, m, n, y } = s;
        if (Math.abs(where[i] - where[j]) !== 1 || y + gap / 2 > Math.min(busy[i], busy[j])) continue;
        const room = (k, at) => Math.min((ys[k][at - 1] ?? 9e9) - y, y - (ys[k][at + 1] ?? -9e9));
        if (room(i, m) < 50 || room(j, n) < 50) continue;
        swaps.push({ ...s, from: { [i]: where[i], [j]: where[j] } });
        [where[i], where[j]] = [where[j], where[i]];
        busy[i] = busy[j] = y - gap / 2;
        ys[i][m] = ys[j][n] = y;
        score += (pairs.has(i + '-' + j) ? 0.6 : 2) - s.off / 300;
        pairs.add(i + '-' + j);
      }
      return { order, swaps, ys, score };
    };
    const best = attempt(lines.map((_, i) => i));                  // bass on the left, the highest lead on the right

    const stations = [];
    lines.forEach((line, i) => {
      line.ys = best.ys[i];
      let at = best.order.indexOf(i);
      const corners = [[lane(at), LOW + 700]];
      for (const s of best.swaps) if (i in s.from) {
        const to = s.from[i === s.i ? s.j : s.i];
        corners.push([lane(at), s.y + gap / 2], [lane(to), s.y - gap / 2]);
        at = to;
      }
      corners.push([lane(at), HIGH - 700]);
      line.path = makePath(corners, 80);
      const rows = line.path.points.map((p, k) => ({ up: -p[1], k }));
      line.s = line.ys.map(y => {                                  // distance along the path at that height
        const k = Math.max(1, countUntil(rows, -y, 'up')), a = line.path.points[k - 1][1], b = (line.path.points[k] || [0, a - 1])[1];
        return (k - 1 + (a - y) / (a - b || 1)) * line.path.step;
      });
      line.stops = line.pitches.map((pitch, k) => {
        const [x, y] = line.path.at(line.s[k]), near = Math.min(line.ys[k - 1] - y || 99, y - line.ys[k + 1] || 99);
        const visits = line.notes.filter(n => n.pitch === pitch).map(note => ({ note, t: note.start, line }));
        const st = { x, y, pitch, visits, near, name: noteName(visits[0].note) };
        stations.push(st);
        return st;
      });
    });
    for (const { i, j, m, n } of best.swaps) {                     // two stops become one interchange
      const a = lines[i].stops[m], b = lines[j].stops[n];
      a.visits = [...a.visits, ...b.visits].sort((p, q) => p.t - q.t);
      a.near = Math.min(a.near, b.near);
      a.joint = true;
      stations.splice(stations.indexOf(b), 1);
      lines[j].stops[n] = a;
    }
    for (const s of stations) { s.opens = s.visits[0].t; s.r = clamp(s.near * 0.46, 9, s.joint ? 38 : 34); }
    return { stations, gap };
  }

  // Share a line's notes between trains so each travels as little as possible and arrives on the dot.
  function planTrains(line) {
    const trains = line.trains = [], where = p => line.s[line.at.get(p)];
    for (const group of onsets(line.notes)) {
      const jobs = [...new Map(group.map(n => [n.pitch, n])).values()].sort((a, b) => b.vel - a.vel).slice(0, MAX_TRAINS);
      const free = new Set(trains), time = jobs[0].start, done = new Set();
      const pairs = jobs.flatMap(job => trains.map(train => ({ job, train, d: Math.abs(train.s - where(job.pitch)) }))).sort((a, b) => a.d - b.d);
      const send = (train, job, from, since) => {
        const to = where(job.pitch), travel = Math.min((job.start - since) * 0.8, clamp(0.2 + Math.abs(to - from) / 1400, 0.2, 0.7));
        train.legs.push({ from, to, t0: job.start - Math.max(0, travel), t: job.start, end: job.end, color: line.color });
        train.s = to; train.since = job.start;
        done.add(job);
      };
      for (const { job, train } of pairs) if (!done.has(job) && free.delete(train)) send(train, job, train.s, train.since);
      const known = trains.slice();
      for (const job of jobs) {
        if (done.has(job) || trains.length >= MAX_TRAINS) continue;
        const to = where(job.pitch);                              // a new train splits off the closest one
        const parent = known.length ? known.reduce((a, b) => Math.abs(a.was - to) < Math.abs(b.was - to) ? a : b) : null;
        const train = { legs: [] };
        trains.push(train);
        send(train, job, parent ? parent.was : to, parent ? Math.max(0, parent.wasSince) : time);
      }
      for (const t of trains) { t.was = t.s; t.wasSince = t.since; }
    }
    let lo = Infinity, hi = -Infinity;                            // track laid so far, as of each arrival
    line.laid = trains.flatMap(t => t.legs).sort((a, b) => a.t - b.t).map(leg => {
      lo = Math.min(lo, leg.from, leg.to); hi = Math.max(hi, leg.from, leg.to);
      return { t: leg.t, lo, hi };
    });
    line.opens = line.laid[0].t;
    line.first = trains[0].legs[0].to;
  }

  function planCircle(drums, bars) {
    const spots = drums.map(note => ({ note, ...barAt(bars, note.start) }));
    const miss = n => spots.reduce((s, p) => s + Math.abs(p.phase * n - Math.round(p.phase * n)) / n, 0) * (n === 24 ? 1.15 : 1);
    const slots = [16, 12, 24].reduce((a, b) => miss(b) < miss(a) * 0.8 ? b : a), stops = new Map();
    for (const { note, phase } of spots) {
      const k = Math.round(phase * slots) % slots, a = k / slots * Math.PI * 2 - Math.PI / 2;
      if (!stops.has(k)) stops.set(k, { x: HUB[0] + Math.cos(a) * CIRCLE_R, y: HUB[1] + Math.sin(a) * CIRCLE_R, visits: [] });
      stops.get(k).visits.push({ t: note.start, note });
    }
    const hits = drums.map(n => ({ t: n.start, n }));
    return { bars, hits, kicks: hits.filter(h => h.n.pitch === 35 || h.n.pitch === 36), stops: [...stops.values()], opens: drums[0].start, openPhase: spots[0].phase };
  }

  // ---------- drawing: a pure function of the moment f.t ----------

  function draw(g, w, h, f, m) {
    wear(f.look);
    const { t } = f, { view } = m, cam = cameraAt(m.camera, f.camera, t, m.beats);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(view.x + view.w / 2, view.y + view.h / 2);
    g.rotate(cam.turn);
    g.scale(cam.zoom, cam.zoom);
    g.translate(-cam.x, -cam.y);
    g.lineCap = g.lineJoin = 'round';

    m.land ??= backdrop(['land', PAPER, INK, view.h].join(), w + 800, view.h + 800, c => land(c, w + 800, view.h + 800));
    g.drawImage(m.land, -400, -400);
    drawRiver(g, f, m);
    if(hybrid)for(const l of m.lines){
      const n=l.path.length;
      if(n<2)continue;
      for(let i=0;i<4;i++){
        const [x,y]=l.path.at(n*((t*.38+i/4)%1)),power=drive(l.part,t);
        haze(g,x,y,115,115,l.color,power*.85);
      }
    }
    if (m.circle) drawCircle(g, t, m.circle);
    const states = m.lines.map(line => lineAt(line, t));
    g.save(); g.translate(6, 11); g.strokeStyle = '#000000';        // the lines lie above the map
    spotlight(g, m.lines, (line, i) => { if (!states[i]) return; tracePath(g, line.path.slice(states[i].from, states[i].to)); g.globalAlpha = 0.07; g.lineWidth = TRACK + 14; g.stroke(); g.globalAlpha = 0.13; g.lineWidth = TRACK + 2; g.stroke(); });
    g.restore(); g.globalAlpha = 1;
    spotlight(g, m.lines, (line, i) => states[i] && drawTrack(g, line, states[i], t));
    spotlight(g, m.lines, (line, i) => states[i]?.trains.forEach(train => drawTrain(g, line, train, states[i])));
    m.lines.forEach((line, i) => states[i] && glides(g, line, t, (from, n) => {      // a light runs along the track
      const a = line.s[line.at.get(from)], b = line.s[line.at.get(n.pitch)];
      return a === undefined || b === undefined || a === b ? null : a < b ? line.path.slice(a, b) : [...line.path.slice(b, a)].reverse();
    }, { color: mix(line.color, '#ffffff', 0.4), wide: TRACK * 2 }));
    const now = m.stations.filter(s => t >= s.opens).map(s => ({ s, ...stationAt(s, t) })).sort((a, b) => a.lit.length - b.lit.length);
    spotlight(g, now, x => drawStation(g, x, t), { part: x => x.s.visits.some(v => v.line.part === soloist.part) ? soloist.part : null });                    // playing stations last, on top
    if (m.sign) spotlight(g, [m.sign], s => announce(g, s, f));
    g.restore();
    drawHeader(g, w, f, { ...m.head, keys: m.keys, ink: INK, quiet: QUIET, paper: PAPER, font: FONT,                    // station signs
      type: { side: `500 38px ${FONT}`, mark: MARKS.station } });
  }

  // The ground: low blocks of houses, and the folds of the map
  function land(c, w, h) {
    const next = chance(12), side = mix(PAPER, INK, 0.075), roof = mix(PAPER, INK, 0.028), K = 132;
    for (let y = 20; y < h; y += K) for (let x = 20 + (y / K | 0) % 2 * 40; x < w; x += K) {
      if (next() < 0.22) continue;
      const a = 42 + 62 * next(), b = 42 + 62 * next(), up = 5 + 11 * next(), bx = x + 8 * next(), by = y + 8 * next();
      c.fillStyle = side; c.beginPath(); for (const [px, py] of [[bx, by + b], [bx + a, by], [bx + a + up, by + up], [bx + a + up, by + b + up], [bx + up, by + b + up]]) c.lineTo(px, py); c.closePath(); c.fill();
      c.fillStyle = roof; c.fillRect(bx, by, a, b);
    }
    for (let x = 400, i = 0; x < w; x += 270, i++) { const f = c.createLinearGradient(x - 70, 0, x + 70, 0); f.addColorStop(0, '#00000000'); f.addColorStop(0.5, '#0000000f'); f.addColorStop(0.5, '#ffffff1c'); f.addColorStop(1, '#ffffff00'); c.fillStyle = f; c.fillRect(x - 70, 0, 140, h); }
    for (let y = 400; y < h; y += 455) { const f = c.createLinearGradient(0, y - 70, 0, y + 70); f.addColorStop(0, '#ffffff00'); f.addColorStop(0.5, '#ffffff18'); f.addColorStop(0.5, '#00000010'); f.addColorStop(1, '#00000000'); c.fillStyle = f; c.fillRect(0, y - 70, w, 140); }
  }

  function drawRiver(g, f, m) {
    tracePath(g, m.river.points);
    g.strokeStyle = mix(WATER, '#000000', 0.16); g.lineWidth = 92; g.stroke();      // the bank, then deeper and paler water
    g.strokeStyle = WATER; g.lineWidth = 80; g.stroke();
    g.globalAlpha = 0.3; g.strokeStyle = mix(WATER, '#ffffff', 0.5); g.lineWidth = 46; g.stroke();
    g.globalAlpha = 0.5; g.lineWidth = 3; g.setLineDash([46, 92]); g.lineDashOffset = -138 * Math.max(1, Math.round(f.duration / 5)) * f.t / f.duration; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    const s = lerp(m.sail[0], m.sail[1], clamp(f.t / f.duration, 0, 1)), [x, y] = m.river.at(s), [x2, y2] = m.river.at(s - 6);
    g.save();
    g.translate(x, y); g.rotate(Math.atan2(y2 - y, x2 - x)); g.scale(1.3, 1.3);
    softSpot(g, 5, 10, 36, 21, 0.4);
    g.fillStyle = lit(g, -9, 10, CARD, 0.14); g.strokeStyle = QUIET; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-17, -8); g.lineTo(6, -8); g.quadraticCurveTo(17, -6, 21, 0); g.quadraticCurveTo(17, 6, 6, 8); g.lineTo(-17, 8); g.closePath();
    g.fill(); g.stroke();
    g.restore();
  }

  // Everything moving on one line right now, or null before it opens
  function lineAt(line, t) {
    if (t < line.opens) return null;
    const trains = [], trails = [];
    for (const { legs } of line.trains) {
      const i = countUntil(legs, t, 't'), next = legs[i], last = legs[i - 1];
      let s, speed = 0, way = last ? Math.sign(last.to - last.from) : 1;
      if (next && t >= next.t0 && next.t > next.t0) {
        const k = (t - next.t0) / (next.t - next.t0);
        s = lerp(next.from, next.to, easeInOut(k));
        speed = Math.abs(next.to - next.from) / (next.t - next.t0) * 4 * Math.min(k, 1 - k);
        way = Math.sign(next.to - next.from) || way;
        trails.push({ a: next.from, b: s, alpha: 1 });
      } else if (last) {
        s = last.to;
        const k = 1 - (t - last.t) / 0.45;
        if (k > 0) trails.push({ a: last.from, b: last.to, alpha: k });
      } else continue;
      const back = next ? next.t0 - t : Infinity, gone = last ? t - last.end : 0;        // waits a while, then goes to the depot
      const alpha = back <= 0 || gone <= 0 ? 1 : Math.max(clamp(3 - gone, 0, 1), clamp(1 - back * 2, 0, 1));
      trains.push({ s, speed, way, alpha });
    }
    const laid = line.laid[countUntil(line.laid, t, 't') - 1];
    const lo = Math.min(laid.lo, ...trains.map(x => x.s)), hi = Math.max(laid.hi, ...trains.map(x => x.s));
    const grown = easeInOut((t - line.opens) / (line.opens < 0.1 ? 0.8 : 0.45)) * stays(t);             // an opening chord: track first, then trains
    for (const x of trains) x.alpha *= clamp((t - line.opens) / 0.2 - 1.5, 0, 1) * stays(t);
    return { trains, trails, lo, hi, from: lerp(line.first, lo, grown), to: lerp(line.first, hi, grown) };
  }

  function middleOfTrains(line, t) {
    const now = lineAt(line, t);
    if (!now?.trains.length) return null;
    const at = now.trains.map(x => line.path.at(x.s));
    return [0, 1].map(k => at.reduce((s, p) => s + p[k], 0) / at.length);
  }

  function drawTrack(g, line, { from, to, trails }, t) {
    const energy = line.energy ? line.energy(t) : 0, track = line.path.slice(from, to);
    for (const x of trails) {                                     // the ride just taken, as a glow along the line
      if (Math.abs(x.b - x.a) < 2) continue;
      tracePath(g, line.path.slice(Math.min(x.a, x.b), Math.max(x.a, x.b)));
      g.globalAlpha = 0.28 * x.alpha; g.strokeStyle = line.color; g.lineWidth = TRACK + 34; g.stroke(); g.globalAlpha = 1;
    }
    tracePath(g, track);
    g.strokeStyle = PAPER; g.lineWidth = TRACK + 10 + 24 * energy; g.stroke();
    g.strokeStyle = line.color; g.lineWidth = TRACK + 24 * energy; g.stroke();
    const thick = TRACK + 24 * energy;                             // round like a pipe
    for (const [color, off, k] of [['#000000', 0.26, 0.16], ['#ffffff', -0.2, 0.34]]) { g.save(); g.translate(thick * off * 0.7, thick * off); tracePath(g, track); g.globalAlpha = k; g.strokeStyle = color; g.lineWidth = thick * 0.26; g.stroke(); g.restore(); }
  }

  function drawTrain(g, line, { s, speed, way, alpha }, { lo, hi }) {
    if (alpha <= 0 || hi - lo < 8) return;
    const half = Math.min((TRAIN + Math.min(50, speed * 0.02)) / 2, (hi - lo) / 2), mid = clamp(s, lo + half, hi - half);
    g.globalAlpha = alpha;
    const body = line.path.slice(mid - half, mid + half);
    g.save(); g.translate(7, 13); tracePath(g, body); g.strokeStyle = '#000000'; g.globalAlpha = 0.24 * alpha; g.lineWidth = 30; g.stroke(); g.restore();
    tracePath(g, body);
    g.strokeStyle = PAPER; g.lineWidth = 34; g.stroke();
    g.strokeStyle = INK; g.lineWidth = 26; g.stroke();
    g.save(); g.translate(-4, -5); tracePath(g, body); g.strokeStyle = '#ffffff'; g.globalAlpha = 0.2 * alpha; g.lineWidth = 7; g.stroke(); g.restore();
    if (speed > 0) {                                              // arrows point the way it is going
      g.strokeStyle = LAMP; g.lineWidth = 4.5;
      for (const off of [-20, 0, 20]) {
        const [x, y] = line.path.at(mid + off), [x2, y2] = line.path.at(mid + off + 4);
        g.save(); g.translate(x, y); g.rotate(Math.atan2(y2 - y, x2 - x) + (way < 0 ? Math.PI : 0));
        g.beginPath(); g.moveTo(-4, -6); g.lineTo(3, 0); g.lineTo(-4, 6); g.stroke(); g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  const recent = (visits, t, n = 6) => { const i = countUntil(visits, t, 't'); return visits.slice(Math.max(0, i - n), i); };

  function stationAt(s, t) {
    const seen = recent(s.visits, t), on = seen.filter(v => notePulse(v.note, t).on), last = seen[seen.length - 1];
    return { last, lit: [...new Set(on.map(v => v.line.color))] };
  }

  function drawStation(g, { s, last, lit }, t) {
    const playing = lit.length > 0, { ring, swell } = notePulse(last.note, t, playing);
    const r = (s.r + (Math.max(s.r, 28) - s.r) * Math.min(1, swell * 2)) * (1 + swell) * popIn((t - s.opens) / (s.opens > 0.1 ? 0.35 : 0.65) + (s.opens > 0.1 ? 0.3 : 0)) * stays(t);
    if (playing) haze(g,s.x,s.y,r*3.1,r*3.1,last.line.color,.25+.28*drive(last.note.part,t));
    if (ring < 1) {
      g.beginPath(); g.arc(s.x, s.y, r + 46 * easeOut(ring), 0, 7);
      g.globalAlpha = (1 - ring) ** 1.5; g.strokeStyle = last.line.color; g.lineWidth = 8 * (1 - ring) + 1; g.stroke(); g.globalAlpha = 1;
    }
    softSpot(g, s.x + r * 0.2, s.y + r * 0.42, r * 1.5, r * 1.45, 0.5);
    g.beginPath(); g.arc(s.x, s.y, r, 0, 7);
    g.fillStyle = CARD; g.fill();
    lit.forEach((color, i) => {                                   // an interchange shows every line that is in
      g.beginPath();
      if (lit.length > 1) g.moveTo(s.x, s.y);
      g.arc(s.x, s.y, r, i / lit.length * 2 * Math.PI - Math.PI / 2, (i + 1) / lit.length * 2 * Math.PI - Math.PI / 2);
      g.fillStyle = color; g.fill();
    });
    gloss(g, s.x, s.y, r, playing ? 0.6 : 0.3);
    g.beginPath(); g.arc(s.x, s.y, r, 0, 7);
    g.strokeStyle = INK; g.lineWidth = s.joint ? 7 : 4.5; g.stroke();
    if (r < 18) return;
    g.font = `700 ${r * (s.name.length > 2 ? 0.78 : 1)}px ${FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = playing ? wordsOn(lit[0], ON, ON === CARD ? INK : '#ffffff') : INK;
    g.fillText(s.name, s.x, s.y + r * 0.06);
  }

  function drawCircle(g, t, c) {
    if (t < c.opens) return;
    const [x, y] = HUB, { phase, length } = barAt(c.bars, t), turn = Math.PI * 2, top = -Math.PI / 2;
    const swept = Math.min(1, (t - c.opens) / length), from = top + c.openPhase * turn;
    const kick = recent(c.kicks, t, 1)[0], thump = kick ? Math.max(0, 1 - (t - kick.t) / 0.25) * kick.n.vel : 0;
    g.beginPath(); g.arc(x, y, CIRCLE_R, from, from + swept * turn);
    g.strokeStyle = CIRCLE; g.lineWidth = TRACK + 16 * thump; g.stroke();
    for (const s of c.stops) {
      if (t < s.visits[0].t) continue;
      const hit = recent(s.visits, t, 1)[0], k = Math.max(0, 1 - (t - hit.t) / 0.25), size = { Kick: 24, Snare: 18, Hat: 9 }[drumName(hit.note)] * (0.5 + 0.5 * hit.note.vel), ring = (t - hit.t) / 0.4;
      if (ring < 1) { g.globalAlpha = (1 - ring) ** 1.5; g.strokeStyle = CIRCLE; g.lineWidth = 7 * (1 - ring) + 1; g.beginPath(); g.arc(s.x, s.y, 12 + size * (0.6 + 1.6 * easeOut(ring)), 0, 7); g.stroke(); g.globalAlpha = 1; }
      g.beginPath(); g.arc(s.x, s.y, 9 + size * k, 0, 7);
      g.fillStyle = k > 0 ? INK : CARD; g.fill();
      g.strokeStyle = INK; g.lineWidth = 3.5; g.stroke();
    }
    const i = countUntil(c.hits, t, 't');                         // runs only while there are drums
    const near = Math.min(t - c.hits[i - 1].t, (c.hits[i]?.t ?? Infinity) - t), alpha = clamp(2 - near / length * 2, 0, 1);
    if (!alpha) return;
    const a = top + phase * turn;
    g.globalAlpha = alpha;
    g.beginPath(); g.arc(x, y, CIRCLE_R, a - 0.3, a);
    g.strokeStyle = PAPER; g.lineWidth = 34; g.stroke();
    g.strokeStyle = INK; g.lineWidth = 26; g.stroke();
    g.globalAlpha = 1;
  }

  function announce(g, s, f) {
    if (f.t < s.opens) return;
    const { hit, ring } = sung(s, f.t), grown = popIn((f.t - s.opens) / 0.35 + 0.3) * (1 + 0.05 * hit), W = 600, H = 128;
    g.save(); g.translate(s.x, s.y); g.scale(grown, grown);
    const plate = more => { g.beginPath(); g.roundRect(-W / 2 - more, -H / 2 - more, W + more * 2, H + more * 2, H / 2 + more); };
    if (ring < 1) { plate(34 * easeOut(ring)); g.globalAlpha = (1 - ring) ** 1.5; g.strokeStyle = s.color; g.lineWidth = 9 * (1 - ring) + 1; g.stroke(); g.globalAlpha = 1; }
    boxShadow(g, -W / 2, -H / 2, W, H, H / 2, 12, 26, 0.35); plate(0); g.fillStyle = lit(g, -H / 2, H / 2, CARD, 0.07); g.fill(); g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
    g.translate(-W / 2 + H / 2, 0);
    g.fillStyle = s.color; g.beginPath(); g.arc(0, 0, 48 * (1 + 0.12 * hit), 0, 7); g.fill();
    g.fillStyle = g.strokeStyle = wordsOn(s.color, ON, ON === CARD ? INK : '#ffffff'); g.beginPath(); g.moveTo(-27, -9); g.lineTo(-15, -9); g.lineTo(2, -24); g.lineTo(2, 24); g.lineTo(-15, 9); g.lineTo(-27, 9); g.closePath(); g.fill();      // the loudspeaker
    g.lineWidth = 5; for (const r of [13, 25]) { g.globalAlpha = clamp(0.25 + hit * (r > 20 ? 1.2 : 2), 0, 1); g.beginPath(); g.arc(4, 0, r, -0.75, 0.75); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = s.color;
    voiceBars(f, s, 22).forEach((v, i) => { const tall = 10 + 84 * v; g.beginPath(); g.roundRect(72 + i * 19, -tall / 2, 11, tall, 5.5); g.fill(); });
    g.restore();
  }

  SCENES.push({ category: 'City', id: 'train-map', name: 'Metro map', starts: 'light', looks: LOOKS, prepare, draw });
})();
