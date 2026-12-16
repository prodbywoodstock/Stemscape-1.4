// RECALC
// The song is a spreadsheet that fills itself in and recalculates as it plays. Rows are pitches (higher is up, the
// pitch is in column A), columns are sixteenth notes (lettered, scrolling left past the current column), so a note
// is a range of cells: it fills from its first cell while it sounds, as if dragged out by the fill handle. The
// newest attack is the selected cell, and the formula bar says what it is: =NOTE("G4", 96, 1/4), =CHORD(...) or
// =GLIDE(...). Every note then sends a trace arrow down to its stem's row in the summary table, where the count,
// what is playing now, the velocity and the range recalculate when the arrow lands. The chart under it stacks
// every note into its bar, so by the end it is the shape of the whole arrangement. Drums are symbols in rows of
// their own (a dot for the kick, a triangle for the snare, a plus for the hat) and flash their cell; vocals are a
// row of in-cell sparklines. The status bar reads "Calculating…" while arrows are on their way and "Ready" in the
// silences.

(() => {
  const LOOKS = {
    light: {
      APP: '#e6e8eb', PAPER: '#ffffff', INK: '#1f2328', QUIET: '#69707a', RULE: '#e2e4e7', HEAD: '#f2f3f5', EDGE: '#c4c8ce',
      SELECT: '#1f6fd6', FLASH: '#ffd23f', CODE: '#7a3db8', NUM: '#16794a', DRUMS: '#b06f00',
      COLORS: ['#d6453d', '#2f6fd6', '#1f8a55', '#d9822b', '#7b4fc9', '#0f8f99', '#c2477f', '#8a6a2f'],
    },
    dark: {
      APP: '#121417', PAPER: '#1d2025', INK: '#e8eaed', QUIET: '#9aa0a8', RULE: '#2b2f36', HEAD: '#24272d', EDGE: '#3a3f47',
      SELECT: '#5a9bff', FLASH: '#c99a1a', CODE: '#c79bff', NUM: '#7fd1a2', DRUMS: '#e6b450',
      COLORS: ['#f2685f', '#6ea4ff', '#52c98a', '#f5a24f', '#b08cf2', '#45c6cf', '#ef86b6', '#c9a46a'],
    },
  };
  let APP, PAPER, INK, QUIET, RULE, HEAD, EDGE, SELECT, FLASH, CODE, NUM, DRUMS, COLORS;
  const wear = look => { ({ APP, PAPER, INK, QUIET, RULE, HEAD, EDGE, SELECT, FLASH, CODE, NUM, DRUMS, COLORS } = tinted(LOOKS[look])); };
  const UI = '"Segoe UI", system-ui, sans-serif', MONO = 'Consolas, "Cascadia Mono", "Courier New", monospace';
  const COL = 26, GUT = 46, ACOL = 104, GX0 = GUT + ACOL, PLAY = 0.64;
  const LAND = 0.22;                                               // how long a trace arrow takes to reach the table
  const letters = i => { let s = ''; for (i = Math.max(0, i) + 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const pitchName = p => asHz ? noteName({ pitch: p }) : NOTE_NAMES[p % 12] + (Math.floor(p / 12) - 1);
  const upTo = (list, t) => { let lo = 0, hi = list.length; while (lo < hi) { const mid = (lo + hi) >> 1; list[mid] <= t ? lo = mid + 1 : hi = mid; } return lo; };      // how many numbers are <= t
  const SYMBOL = { Kick: 'dot', Snare: 'triangle', Hat: 'plus' };
  const LETTER = { Kick: 'K', Snare: 'S', Hat: 'H' };
  // A length in sixteenths, written as a note value (1/4 is a quarter note); "≈" when it is off the grid
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const lengthText = s => {
    const q = Math.max(1, Math.round(s)), d = gcd(q, 16);
    return (Math.abs(s - q) > 0.2 ? '≈' : '') + (q === 16 ? '1' : q % 16 === 0 ? String(q / 16) : `${q / d}/${16 / d}`);
  };

  function prepare(song, w, h, look) {
    wear(look);
    const { midi, duration } = song, { lines: stems, drums, voice } = toLines(midi, COLORS.length);
    const head = headerSize(stems.length + !!voice + !!drums.length), view = viewOf(head, w, h), H = view.h;
    const pos = t => { const b = barAt(midi.bars, t); return (b.bar + b.phase) * 16; };      // sixteenths since the first bar
    const GX1 = w - 18, PX = Math.round(GX0 + PLAY * (GX1 - GX0));

    // From the top: formula bar, column letters, the bar row, the rows of notes, the summary table, the chart, the tabs
    const S0 = 76, gridTop = S0 + 62, tabsY = H - 92, statusY = H - 46;
    const kinds = ['Hat', 'Snare', 'Kick'].filter(k => drums.some(n => drumName(n) === k));
    const table = [...stems].reverse().map(s => ({ kind: 'stem', name: s.name, color: COLORS[s.tint], part: s.part, notes: s.notes, opens: s.notes[0].start }));
    if (voice) table.push({ kind: 'voice', name: voice.name, color: COLORS[voice.tint], part: voice.part, opens: voice.opens });
    if (drums.length) table.push({ kind: 'drums', name: 'Drums', color: DRUMS, part: 'drums', opens: drums[0].start });
    const ROWH = 38, tableH = 36 + table.length * ROWH, chartH = 226;
    const chartTop = tabsY - 18 - chartH, tableTop = chartTop - 20 - tableH, gridBottom = tableTop - 22;
    table.forEach((r, i) => { r.y = tableTop + 36 + (i + 0.5) * ROWH; });

    // Rows: a semitone each, or only the pitches in use when there are too many to read
    const pitched = stems.flatMap(s => s.notes), used = [...new Set(pitched.map(n => n.pitch))].sort((a, b) => b - a);
    const squeeze = used.length && used[0] - used[used.length - 1] > 30;
    const list = squeeze ? used : used.length ? Array.from({ length: used[0] - used[used.length - 1] + 1 }, (_, i) => used[0] - i) : [];
    const extra = (voice ? 44 : 0) + kinds.length * 36;
    const rowH = clamp((gridBottom - gridTop - extra) / Math.max(1, list.length), 15, 48);
    const rows = [];
    let y = gridTop;
    for (const p of list) { rows.push({ y, h: rowH, pitch: p, label: pitchName(p), used: used.includes(p) }); y += rowH; }
    if (voice) { rows.push({ y, h: 44, voice: true, label: voice.name }); y += 44; }
    for (const k of kinds) { rows.push({ y, h: 36, kind: k, label: k }); y += 36; }
    while (y + 30 < gridBottom) { rows.push({ y, h: 30, empty: true }); y += 30; }      // the rest of the sheet, empty
    rows.forEach((r, i) => { r.num = i + 2; r.mid = r.y + r.h / 2; });
    const rowOf = new Map(rows.filter(r => r.pitch !== undefined).map(r => [r.pitch, r]));
    const kindRow = new Map(rows.filter(r => r.kind).map(r => [r.kind, r]));
    const voiceRow = rows.find(r => r.voice);

    // Every note as a range of cells
    const cells = [];
    for (const s of stems) for (const n of s.notes) cells.push({ n, part: s.part, stem: s, color: COLORS[s.tint], row: rowOf.get(n.pitch), p0: pos(n.start), p1: Math.max(pos(n.end), pos(n.start) + 0.6) });
    for (const n of drums) cells.push({ n, part: 'drums', color: DRUMS, row: kindRow.get(drumName(n)), p0: pos(n.start), p1: pos(n.start) + 1, kind: drumName(n) });
    cells.sort((a, b) => a.n.start - b.n.start);
    const byRow = new Map();
    for (const c of cells) { if (!byRow.has(c.row)) byRow.set(c.row, []); byRow.get(c.row).push(c); }
    for (const same of byRow.values()) same.forEach((c, i) => { c.next = same[i + 1]?.p0 ?? Infinity; });
    for (const c of cells) {                                       // a glide comes from the last note this stem held at the pitch it slides from
      if (c.kind || c.n.from === undefined) continue;
      c.link = cells.findLast(a => a !== c && a.part === c.part && !a.kind && a.n.pitch === c.n.from && a.n.start < c.n.start && a.n.end > c.n.start - 0.3) || null;
      if (c.link) { c.pa = Math.max(c.link.p0 + 0.5, pos(c.n.start - Math.max(c.n.ahead ?? 0, 0.06))); c.pb = Math.max(c.pa + 0.8, pos(c.n.start + (c.n.bent ? c.n.glide : 0.03))); }
    }

    // What is selected: the newest attack. When several notes start together the highest is the active cell and
    // the rest are selected with it.
    const groups = onsets(cells.filter(c => !c.kind).map(c => c.n)).map(g => {
      const mine = g.map(n => cells.find(c => c.n === n)), top = mine.reduce((a, b) => b.n.pitch > a.n.pitch ? b : a);
      return { t: g[0].start, top, members: mine.filter(c => c.part === top.part).sort((a, b) => b.n.pitch - a.n.pitch), all: mine };
    });

    // The summary table and the chart: what each row knows, and when it learns it
    for (const r of table) {
      if (r.kind === 'stem') {
        r.arrive = r.notes.map(n => n.start + LAND);
        let lo = Infinity, hi = -Infinity;
        r.range = r.notes.map(n => { lo = Math.min(lo, n.pitch); hi = Math.max(hi, n.pitch); return [lo, hi]; });
      } else if (r.kind === 'voice') r.arrive = voice.hits.map(x => x.t + LAND);
      else { r.hits = drums.map(n => ({ t: n.start, vel: n.vel, kind: drumName(n) })); r.arrive = r.hits.map(x => x.t); }
    }
    const bars = Math.max(1, barAt(midi.bars, Math.max(0, duration - 1e-3)).bar + 1);
    const stack = Array.from({ length: bars }, () => new Map());
    for (const r of table) if (r.kind === 'stem') for (const n of r.notes) {
      const b = clamp(barAt(midi.bars, n.start).bar, 0, bars - 1);
      if (!stack[b].has(r.part)) stack[b].set(r.part, []);
      stack[b].get(r.part).push(n.start + LAND);
    }
    const tallest = Math.max(1, ...stack.map(m => [...m.values()].reduce((s, a) => s + a.length, 0)));

    // The camera: the sheet is a document. The director's shots stay centred across and only lean towards the height
    // of what plays (FIT of the way), from a base shot a little wider than the page, so they never leave most of the
    // sheet off the screen. Following and solo shots aim at the true height, closer to the current column.
    const FIT = 0.4, aim = y => lerp(H / 2, y, FIT), CX = w / 2;
    const targets = stems.map(s => {
      const groups = onsets(s.notes).map(g => ({ t: g[0].start, y: g.reduce((sum, n) => sum + rowOf.get(n.pitch).mid, 0) / g.length }));
      return { part: s.part, notes: s.notes, position: n => [CX, aim(rowOf.get(n.pitch).mid)],      // the director's shots
        at: t => { const i = countUntil(groups, t, 't'); return i ? [lerp(CX, PX, 0.5), groups[i - 1].y] : null; } };      // following and solo shots: the true height
    });
    if (voice) targets.push(...stayPut(voice, CX, aim(voiceRow.mid)));
    const grow = [{ t: 0, box: [GX0 - 120, 0, GX1, gridTop + 60] }, ...cells.map(c => ({ t: c.n.start, box: [0, c.row.mid - 70, w, c.row.mid + 70] })),
      ...table.map(r => ({ t: r.opens, box: [20, r.y - 40, w - 20, r.y + 40] })), { t: (cells[0]?.n.start ?? 0) + LAND, box: [40, chartTop, w - 40, H] }];
    const keys = [...stems.map(s => ({ name: s.name, color: COLORS[s.tint], opens: s.notes[0].start, board: boardOf(s.notes) })), ...extraKeys(midi, voice, drums, COLORS, DRUMS)];
    return {
      view, head, keys, H, GX1, PX, S0, gridTop, gridBottom, tableTop, tableH, chartTop, chartH, tabsY, statusY, ROWH,
      rows, cells, groups, table, voice, voiceRow, stack, bars, tallest, pos, midi, beats: beatsOf(midi),
      camera: planCamera({ grow, targets, view, bars: midi.bars, duration, home: [w / 2, H / 2, 0.9] }),
    };
  }

  function draw(g, w, h, f, m) {
    wear(f.look);
    const { t } = f, { view } = m, cam = cameraAt(m.camera, f.camera, t, m.beats), now = m.pos(t);
    const X = p => m.PX + (p - now) * COL;                         // where a moment is on the sheet
    g.fillStyle = APP;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(view.x + view.w / 2, view.y + view.h / 2);
    g.rotate(cam.turn);
    g.scale(cam.zoom, cam.zoom);
    g.translate(-cam.x, -cam.y);
    g.textBaseline = 'middle';

    const group = m.groups[countUntil(m.groups, t + 1e-4, 't') - 1] || null;
    const sounding = m.cells.filter(c => !c.kind && t >= c.n.start && t < c.n.end);
    sheet(g, w, f, m, X, now, group, sounding);
    summary(g, w, f, m, sounding);
    chart(g, w, f, m);
    arrows(g, f, m, X);
    formulaBar(g, w, f, m, group);
    bottom(g, w, f, m, sounding);
    g.restore();

    drawHeader(g, w, f, { ...m.head, keys: m.keys, ink: INK, quiet: QUIET, paper: APP, font: UI,
      type: { title: `600 66px ${UI}`, credit: `400 33px ${UI}`, side: `400 35px ${UI}`, name: `400 27px ${UI}`, note: `600 34px ${UI}` } });
  }

  // ---------- the grid ----------
  function sheet(g, w, f, m, X, now, group, sounding) {
    const { t } = f, { S0, gridTop, GX1, PX, H } = m, bottomY = m.tabsY;
    // the sheet and its gridlines, all the way down under the table and the chart
    g.fillStyle = PAPER; g.fillRect(0, S0, w, bottomY - S0);
    const first = Math.floor(now - (PX - GX0) / COL) - 1, last = Math.ceil(now + (GX1 - PX) / COL) + 1;
    g.save(); g.beginPath(); g.rect(GX0, S0, GX1 - GX0, bottomY - S0); g.clip();
    for (let c = first; c <= last; c++) {
      const x = Math.round(X(c)) + 0.5, beat = c % 4 === 0, bar = c % 16 === 0;
      g.strokeStyle = bar ? EDGE : beat ? mix(RULE, EDGE, 0.45) : RULE; g.lineWidth = bar ? 2 : 1;
      g.beginPath(); g.moveTo(x, S0); g.lineTo(x, bar ? bottomY : m.gridBottom); g.stroke();
    }
    g.restore();
    g.strokeStyle = RULE; g.lineWidth = 1;
    for (const r of m.rows) { g.beginPath(); g.moveTo(0, Math.round(r.y + r.h) + 0.5); g.lineTo(GX1, Math.round(r.y + r.h) + 0.5); g.stroke(); }
    for (let y = m.gridBottom + 30; y < bottomY; y += 30) { g.beginPath(); g.moveTo(GX0, y + 0.5); g.lineTo(GX1, y + 0.5); g.stroke(); }

    // the current column, lit like a selected column
    g.fillStyle = SELECT; g.globalAlpha = 0.07; g.fillRect(X(Math.floor(now)), gridTop, COL, m.gridBottom - gridTop); g.globalAlpha = 1;
    if (hybrid) for (let i = 0; i < 6; i++) {                       // the recording as a colour scale down the current column
      const k = f.signal[i].level, y0 = lerp(m.gridBottom, gridTop, (i + 1) / 6), y1 = lerp(m.gridBottom, gridTop, i / 6);
      g.fillStyle = COLORS[i]; g.globalAlpha = 0.18 * k; g.fillRect(PX - COL, y0, COL * 2 * (0.4 + 0.6 * k), y1 - y0);
    }
    g.globalAlpha = 1;

    // notes, drums and the voice
    g.save(); g.beginPath(); g.rect(GX0, gridTop, GX1 - GX0, m.gridBottom - gridTop); g.clip();
    const seen = m.cells.filter(c => X(c.p1) > GX0 - 40 && X(c.p0) < GX1 + 40);
    spotlight(g, seen.filter(c => c.link && !c.kind), c => glide(g, c, t, X), { part: c => c.part });
    spotlight(g, seen.filter(c => !c.kind), c => note(g, c, t, X, now), { part: c => c.part });
    spotlight(g, seen.filter(c => c.kind), c => hit(g, c, t, X), { part: () => 'drums' });
    if (m.voice && m.voiceRow) spotlight(g, [m.voice], v => sparkline(g, f, m, v, X, now), { part: v => v.part });
    if (group) selection(g, m, group, t, X, now);
    g.restore();
    g.strokeStyle = SELECT; g.lineWidth = 2; g.beginPath(); g.moveTo(PX + 0.5, gridTop); g.lineTo(PX + 0.5, m.gridBottom); g.stroke();

    // the frozen parts: column letters, the bar row, row numbers and column A with the pitches
    g.fillStyle = HEAD; g.fillRect(0, S0, w, 32); g.fillRect(0, S0, GX0, bottomY - S0);
    g.fillStyle = PAPER; g.fillRect(GUT, S0 + 32, ACOL, m.gridBottom - S0 - 32);
    g.save(); g.beginPath(); g.rect(GX0, S0, GX1 - GX0, 62); g.clip();
    g.font = `500 15px ${UI}`; g.textAlign = 'center';
    for (let c = first; c <= last; c++) {
      const x = X(c), here = c === Math.floor(now);
      if (here) { g.fillStyle = mix(HEAD, SELECT, 0.22); g.fillRect(x, S0, COL, 32); }
      g.fillStyle = here ? SELECT : QUIET; g.font = `${here ? 700 : 500} ${letters(c + 1).length > 2 ? 12 : 15}px ${UI}`;
      g.fillText(letters(c + 1), x + COL / 2, S0 + 17);
    }
    g.textAlign = 'left'; g.font = `600 17px ${UI}`;
    for (let c = Math.floor(first / 16) * 16; c <= last; c += 16) {      // each bar is a merged cell in row 1
      if (c < 0) continue;
      const x = X(c), b = c / 16 + 1, here = Math.floor(now / 16) === c / 16;
      g.fillStyle = here ? mix(PAPER, SELECT, 0.08) : PAPER; g.fillRect(x + 1, S0 + 33, 16 * COL - 1, 28);
      g.fillStyle = here ? INK : QUIET; g.fillText(`Bar ${b}`, Math.max(x + 8, GX0 + 8), S0 + 48);
    }
    g.restore();
    g.strokeStyle = EDGE; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, S0 + 32.5); g.lineTo(GX1, S0 + 32.5); g.moveTo(0, gridTop + 0.5); g.lineTo(GX1, gridTop + 0.5);
    g.moveTo(GUT + 0.5, S0); g.lineTo(GUT + 0.5, bottomY); g.moveTo(GX0 + 0.5, S0); g.lineTo(GX0 + 0.5, m.gridBottom); g.stroke();
    g.fillStyle = QUIET; g.font = `600 15px ${UI}`; g.textAlign = 'center';
    g.fillText('A', GUT + ACOL / 2, S0 + 17); g.fillText('1', GUT / 2, S0 + 48);
    g.textAlign = 'left'; g.fillText('Pitch', GUT + 10, S0 + 48);

    const lit = new Map();                                          // rows that sound now light up their headers
    for (const c of sounding) lit.set(c.row, c.color);
    for (const c of m.cells) if (c.kind && t >= c.n.start && t < c.n.start + 0.15) lit.set(c.row, DRUMS);
    if (m.voiceRow && m.voice && sung(m.voice, t).on) lit.set(m.voiceRow, COLORS[m.voice.tint]);
    const active = group && t < Math.max(...group.members.map(c => c.n.end)) + 0.4 ? group.top.row : null;
    for (const r of m.rows) {
      const color = lit.get(r), on = !!color;
      if (on) { g.fillStyle = mix(PAPER, color, 0.2); g.fillRect(GUT + 1, r.y + 1, ACOL - 1, r.h - 1); g.fillStyle = mix(HEAD, SELECT, 0.25); g.fillRect(0, r.y + 1, GUT, r.h - 1); }
      if (r === active) { g.fillStyle = SELECT; g.fillRect(GUT - 4, r.y + 1, 4, r.h - 1); }
      g.fillStyle = on ? INK : QUIET; g.font = `${on ? 700 : 400} ${r.h < 22 ? 12 : 14}px ${UI}`; g.textAlign = 'center';
      g.fillText(String(r.num), GUT / 2, r.mid + 1);
      if (r.empty || (r.pitch !== undefined && !r.used && r.h < 24)) continue;
      g.textAlign = 'left'; g.font = `${on ? 700 : r.used || !r.pitch ? 500 : 400} ${clamp(r.h * 0.6, 13, 24)}px ${UI}`;
      g.fillStyle = on ? (r.kind ? INK : mix(color, INK, 0.25)) : r.used || r.pitch === undefined ? INK : mix(PAPER, QUIET, 0.6);
      g.fillText(fitText(g, r.label, ACOL - 18), GUT + 10, r.mid + 1);
    }
    for (let y = m.gridBottom, n = m.rows.length + 2; y + 30 <= bottomY; y += 30, n++) { g.fillStyle = mix(HEAD, QUIET, 0.0); g.fillStyle = QUIET; g.font = `400 13px ${UI}`; g.textAlign = 'center'; g.fillText(String(n), GUT / 2, y + 16); }
  }

  // A note: a merged range of cells, filled up to the current column while it sounds; what is still to come is a
  // dashed outline. Its name is in it, or spills into the empty cells after it like text in a spreadsheet does.
  function note(g, c, t, X, now) {
    const { n, row } = c, x0 = X(c.p0), x1 = X(c.p1), top = row.y + 3, tall = row.h - 6, upto = Math.min(x1, X(now));
    const strong = clamp(weight(n, 0.4), 0, 1.3), on = t >= n.start && t < n.end, since = t - n.start;
    if (x1 > upto + 1) { g.setLineDash([4, 4]); g.strokeStyle = c.color; g.globalAlpha = 0.35; g.lineWidth = 1.5; g.strokeRect(Math.max(x0, upto) + 1, top + 1, x1 - Math.max(x0, upto) - 2, tall - 2); g.setLineDash([]); g.globalAlpha = 1; }
    if (upto <= x0) return;
    const pop = on ? Math.exp(-since * 10) : 0;
    g.fillStyle = mix(PAPER, c.color, clamp(0.2 + 0.32 * strong + 0.3 * pop, 0, 0.95)); g.fillRect(x0 + 1, top, upto - x0 - 1, tall);
    g.fillStyle = c.color; g.fillRect(x0 + 1, top, 4, tall);       // the stem's colour down the leading edge
    g.strokeStyle = mix(c.color, PAPER, 0.15); g.lineWidth = on ? 2 : 1.2; g.strokeRect(x0 + 1, top, upto - x0 - 1, tall);
    // Its name, only inside the part that is filled: smaller if need be, then without the octave, else left out
    // (the formula bar and column A still name it)
    if (tall < 12) return;
    const left = Math.max(x0, GX0) + 9, room = upto - left - 6, most = clamp(tall * 0.66, 11, 22);      // in the visible part
    for (const name of [pitchName(n.pitch), asHz ? null : NOTE_NAMES[n.pitch % 12]]) {
      if (!name) continue;
      for (let size = most; size >= 11; size -= 2) {
        g.font = `${on ? 700 : 600} ${size}px ${UI}`;
        if (g.measureText(name).width > room) continue;
        g.textAlign = 'left'; g.fillStyle = mix(c.color, INK, 0.45); g.fillText(name, left, row.mid + 1);
        return;
      }
    }
  }

  // A glide: the range is dragged from one row to the next, leaving a slanted band of fill
  function glide(g, c, t, X) {
    if (cameFrom(c.n) === null) return;
    const a = c.link, ya = a.row.mid, yb = c.row.mid, xa = X(c.pa), xb = X(c.pb), k = glideAt(c.n, t).k;
    if (k <= 0) return;
    const pts = Array.from({ length: 17 }, (_, i) => { const u = i / 16; return [lerp(xa, xb, u), lerp(ya, yb, easeInOut(u))]; }).slice(0, Math.max(2, Math.ceil(17 * k)));
    g.strokeStyle = c.color; g.globalAlpha = 0.55; g.lineWidth = Math.min(c.row.h, a.row.h) * 0.42; g.lineCap = 'butt';
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
    g.globalAlpha = 1; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.strokeStyle = mix(c.color, INK, 0.3);      // the marching border of the drag
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y - c.row.h * 0.32) : g.moveTo(x, y - c.row.h * 0.32)); g.stroke(); g.setLineDash([]);
  }

  // A drum hit: its symbol in a cell that flashes when it lands
  function hit(g, c, t, X) {
    const since = t - c.n.start;
    if (since < 0) return;
    const x = X(c.p0), r = c.row, cx = x + COL / 2, flash = Math.exp(-since * 7), size = (6 + 5 * c.n.vel) * (1 + 0.5 * flash);
    if (flash > 0.02) { g.fillStyle = FLASH; g.globalAlpha = 0.85 * flash; g.fillRect(x + 1, r.y + 1, COL - 1, r.h - 1); g.globalAlpha = 1; }
    g.fillStyle = g.strokeStyle = mix(c.color, INK, 0.2); g.lineWidth = 2.6;
    const s = SYMBOL[c.kind];
    g.beginPath();
    if (s === 'dot') { g.arc(cx, r.mid, size * 0.8, 0, 7); g.fill(); }
    else if (s === 'triangle') { g.moveTo(cx, r.mid - size); g.lineTo(cx + size, r.mid + size * 0.75); g.lineTo(cx - size, r.mid + size * 0.75); g.closePath(); g.fill(); }
    else { g.moveTo(cx - size * 0.8, r.mid); g.lineTo(cx + size * 0.8, r.mid); g.moveTo(cx, r.mid - size * 0.8); g.lineTo(cx, r.mid + size * 0.8); g.stroke(); }
  }

  // The voice: an in-cell sparkline, one bar per column, as loud as the voice was then
  function sparkline(g, f, m, v, X, now) {
    const r = m.voiceRow, from = Math.floor(now - (m.PX - GX0) / COL) - 1, color = COLORS[v.tint];
    g.fillStyle = color;
    for (let c = from; c <= Math.floor(now); c++) {
      const tt = c === Math.floor(now) ? f.t : null, level = tt === null ? levelAt(m, v, c + 0.5) : v.level(f.t);
      if (level < 0.02) continue;
      const tall = (r.h - 10) * clamp(level, 0, 1), x = X(c) + 5, wide = c === Math.floor(now) ? Math.min(COL - 10, X(now) - X(c) - 4) : COL - 10;
      if (wide <= 0) continue;
      g.fillRect(x, r.y + r.h - 5 - tall, wide, tall);
    }
    const s = sung(v, f.t);
    if (s.ring < 1 && f.t >= v.opens) { g.strokeStyle = color; g.globalAlpha = (1 - s.ring) ** 1.5; g.lineWidth = 3; g.strokeRect(m.PX - COL, r.y + 2 - 4 * s.ring, COL * 2, r.h - 4 + 8 * s.ring); g.globalAlpha = 1; }
  }
  const levels = new WeakMap();
  function levelAt(m, v, p) {                                       // the voice's level at a column, remembered
    if (!levels.has(v)) levels.set(v, new Map());
    const book = levels.get(v), key = Math.round(p * 2);
    if (!book.has(key)) {
      const { bars } = m.midi, bar = Math.floor(p / 16), at = clamp(bar, 0, bars.length - 2), length = bars.length > 1 ? bars[at + 1] - bars[at] : 2;
      const time = (bars[at] ?? 0) + (p / 16 - at) * length;
      book.set(key, Math.max(v.level(Math.max(0, time - 0.03)), v.level(Math.max(0, time + 0.03))));
    }
    return book.get(key);
  }

  // The active cell and what is selected with it; during a glide the selection is dragged to the new row
  function selection(g, m, group, t, X, now) {
    const top = group.top, others = group.all.filter(c => c !== top);
    for (const c of others) {                                      // the rest of the selection: tinted, thin border
      const x0 = X(c.p0), x1 = Math.max(x0 + COL, Math.min(X(c.p1), X(now)));
      g.fillStyle = SELECT; g.globalAlpha = 0.1; g.fillRect(x0, c.row.y + 1, x1 - x0, c.row.h - 2); g.globalAlpha = 1;
      g.strokeStyle = SELECT; g.lineWidth = 1.5; g.strokeRect(x0 + 0.5, c.row.y + 1.5, x1 - x0 - 1, c.row.h - 3);
    }
    let y = top.row.y, tall = top.row.h;
    if (top.link && cameFrom(top.n) !== null) { const k = glideAt(top.n, t).k; y = lerp(top.link.row.y, y, k); tall = lerp(top.link.row.h, tall, k); }
    const x0 = X(top.p0), x1 = Math.max(x0 + COL, Math.min(X(top.p1), X(now))), fresh = Math.exp(-(t - top.n.start) * 12);
    g.strokeStyle = SELECT; g.lineWidth = 3 + 2 * fresh; g.strokeRect(x0 - 0.5, y + 0.5, x1 - x0 + 1, tall - 1);
    g.fillStyle = SELECT; g.fillRect(x1 - 4, y + tall - 5, 9, 9);   // the fill handle
    g.strokeStyle = PAPER; g.lineWidth = 1.5; g.strokeRect(x1 - 4, y + tall - 5, 9, 9);
  }

  // ---------- the consequences ----------
  // Trace arrows from each new note down to its stem's row in the table
  function arrows(g, f, m, X) {
    const { t } = f, col = notesCol(m);
    const live = m.groups.filter(gr => t >= gr.t && t < gr.t + 0.75).flatMap(gr => [...new Map(gr.all.map(c => [c.part, c])).values()]);      // one arrow per stem and attack
    spotlight(g, live, c => {
      const r = m.table.find(r => r.part === c.part);
      if (!r || t < r.opens) return;
      const sx = X(c.p0) + 7, sy = c.row.mid, ex = col + 6, ey = r.y, since = t - c.n.start, k = easeOut(since / LAND), fade = clamp(1 - (since - 0.4) / 0.35, 0, 1);
      if (fade <= 0) return;
      const x = lerp(sx, ex, k), y = lerp(sy, ey, k), color = mix(c.color, INK, 0.25);
      g.globalAlpha = 0.85 * fade; g.strokeStyle = g.fillStyle = color; g.lineWidth = 2;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(x, y); g.stroke();
      g.beginPath(); g.arc(sx, sy, 4, 0, 7); g.fill();
      if (k > 0.98) { const a = Math.atan2(ey - sy, ex - sx); g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - 13 * Math.cos(a - 0.4), ey - 13 * Math.sin(a - 0.4)); g.lineTo(ex - 13 * Math.cos(a + 0.4), ey - 13 * Math.sin(a + 0.4)); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
    }, { part: c => c.part });
  }
  // Stem | Range | Now | Notes | Vel. The Notes column sits under the current column, so trace arrows drop straight down.
  const COLS = (w, m) => { const n = m.PX - 52; return [20, 250, n - 250, n, n + 104, w - 20]; };
  const notesCol = m => m.PX - 52;

  function summary(g, w, f, m, sounding) {
    const { t } = f, x = COLS(w, m), top = m.tableTop, H = m.tableH;
    const at = { name: 0, range: 1, now: 2, notes: 3, vel: 4 };
    boxShadow(g, x[0], top, x[5] - x[0], H, 4, 4, 14, 0.25);
    g.fillStyle = PAPER; g.fillRect(x[0], top, x[5] - x[0], H);
    g.fillStyle = mix(PAPER, SELECT, 0.85); g.fillRect(x[0], top, x[5] - x[0], 36);      // a table's header band
    g.font = `600 17px ${UI}`; g.textAlign = 'left'; g.fillStyle = wordsOn(mix(PAPER, SELECT, 0.85), '#ffffff', INK);
    ['Stem', 'Range', 'Now', 'Notes', 'Vel'].forEach((s, i) => g.fillText(s, x[i] + 12, top + 19));
    m.table.forEach((r, i) => {
      const y = top + 36 + i * m.ROWH, mid = r.y, born = clamp((t - r.opens + 0.25) / 0.3, 0, 1) * stays(t);
      if (i % 2) { g.fillStyle = mix(PAPER, SELECT, 0.05); g.fillRect(x[0], y, x[5] - x[0], m.ROWH); }
      const got = upTo(r.arrive, t), last = r.arrive[got - 1], flash = last === undefined ? 0 : Math.exp(-(t - last) * 5);
      if (flash > 0.02) { g.fillStyle = FLASH; g.globalAlpha = 0.75 * flash; g.fillRect(x[3] + 1, y + 1, x[4] - x[3] - 1, m.ROWH - 2); g.globalAlpha = 0.25 * flash; g.fillRect(x[1], y + 1, x[3] - x[1], m.ROWH - 2); g.globalAlpha = 1; }      // the cells that just recalculated
      if (born <= 0) { g.fillStyle = mix(PAPER, QUIET, 0.45); g.font = `400 17px ${UI}`; g.fillText(fitText(g, r.name, x[1] - x[0] - 40), x[0] + 34, mid + 1); return; }
      g.globalAlpha = born;
      g.fillStyle = r.color; g.fillRect(x[0] + 10, mid - 9, 14, 18);
      g.fillStyle = INK; g.font = `600 18px ${UI}`; g.fillText(fitText(g, r.name, x[1] - x[0] - 44), x[0] + 34, mid + 1);
      g.font = `500 18px ${MONO}`;
      if (r.kind === 'stem') {
        g.fillText(String(got), x[3] + 12, mid + 1);
        const mine = sounding.filter(c => c.part === r.part).sort((a, b) => a.n.pitch - b.n.pitch);
        g.fillStyle = mine.length ? mix(r.color, INK, 0.3) : QUIET; g.font = `${mine.length ? 700 : 500} 18px ${MONO}`;
        g.fillText(fitText(g, mine.length ? mine.map(c => pitchName(c.n.pitch)).join(' ') : '—', x[3] - x[2] - 20), x[2] + 12, mid + 1);
        const played = countUntil(r.notes, t + 1e-4, 'start');
        g.fillStyle = INK; g.font = `500 18px ${MONO}`;
        g.fillText(played ? String(Math.round(r.notes[played - 1].vel * 127)) : '—', x[4] + 12, mid + 1);
        if (got) { const [lo, hi] = r.range[got - 1]; g.fillText(lo === hi ? pitchName(lo) : `${pitchName(lo)}–${pitchName(hi)}`, x[1] + 12, mid + 1); }
      } else if (r.kind === 'voice') {
        g.fillText(String(got), x[3] + 12, mid + 1);
        const s = sung(m.voice, t), level = clamp(s.level, 0, 1);
        g.fillStyle = r.color; g.fillRect(x[2] + 12, mid - 8, (x[3] - x[2] - 30) * level, 16);      // a data bar
        g.fillStyle = INK; g.fillText(s.on ? String(Math.round(level * 100)) + '%' : '—', x[4] + 12, mid + 1);
        g.fillStyle = QUIET; g.fillText('—', x[1] + 12, mid + 1);
      } else {
        g.fillText(String(got), x[3] + 12, mid + 1);
        let cx = x[2] + 12;
        for (const k of ['Kick', 'Snare', 'Hat']) {
          const h = r.hits.findLast(h => h.kind === k && h.t <= t), on = h && t - h.t < 0.15;
          if (!r.hits.some(h => h.kind === k)) continue;
          g.fillStyle = on ? mix(DRUMS, INK, 0.2) : mix(PAPER, QUIET, 0.5); g.font = `${on ? 700 : 500} 18px ${MONO}`; g.fillText(LETTER[k], cx, mid + 1); cx += 30;
        }
        const h = r.hits[got - 1];
        g.fillStyle = INK; g.font = `500 18px ${MONO}`; g.fillText(h ? String(Math.round(h.vel * 127)) : '—', x[4] + 12, mid + 1);
        const counts = ['Kick', 'Snare', 'Hat'].filter(k => r.hits.some(h => h.kind === k)).map(k => LETTER[k] + r.hits.slice(0, got).filter(h => h.kind === k).length);
        g.fillStyle = QUIET; g.fillText(fitText(g, counts.join(' '), x[2] - x[1] - 20), x[1] + 12, mid + 1);
      }
      g.globalAlpha = 1;
    });
    g.strokeStyle = EDGE; g.lineWidth = 1;
    for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(x[i] + 0.5, top); g.lineTo(x[i] + 0.5, top + H); g.stroke(); }
    g.strokeStyle = mix(PAPER, SELECT, 0.85); g.lineWidth = 1.5; g.strokeRect(x[0] + 0.5, top + 0.5, x[5] - x[0] - 1, H - 1);
  }

  // The chart: every note stacked into its bar, in the colours of the stems
  function chart(g, w, f, m) {
    const { t } = f, x0 = 40, x1 = w - 40, top = m.chartTop, H = m.chartH;
    boxShadow(g, x0, top, x1 - x0, H, 4, 6, 18, 0.3);
    g.fillStyle = PAPER; g.fillRect(x0, top, x1 - x0, H); g.strokeStyle = EDGE; g.lineWidth = 1; g.strokeRect(x0 + 0.5, top + 0.5, x1 - x0 - 1, H - 1);
    g.fillStyle = INK; g.font = `600 19px ${UI}`; g.textAlign = 'center'; g.fillText('Notes per bar', (x0 + x1) / 2, top + 22);
    const px0 = x0 + 56, px1 = x1 - 20, py0 = top + 44, py1 = top + H - 34, cw = (px1 - px0) / m.bars;
    g.strokeStyle = RULE; g.fillStyle = QUIET; g.font = `400 13px ${UI}`; g.textAlign = 'right';
    const step = Math.max(1, Math.ceil(m.tallest / 4 / 5) * 5);
    for (let v = 0; v <= m.tallest; v += step) { const y = lerp(py1, py0, v / m.tallest); g.beginPath(); g.moveTo(px0, y + 0.5); g.lineTo(px1, y + 0.5); g.stroke(); g.fillText(String(v), px0 - 8, y); }
    g.textAlign = 'center';
    const every = Math.max(1, Math.ceil(m.bars / 12));
    for (let b = 0; b < m.bars; b += every) g.fillText(String(b + 1), px0 + (b + 0.5) * cw, py1 + 16);
    const bar = clamp(barAt(m.midi.bars, t).bar, 0, m.bars - 1);
    g.fillStyle = SELECT; g.globalAlpha = 0.1; g.fillRect(px0 + bar * cw, py0, cw, py1 - py0); g.globalAlpha = 1;
    const order = m.table.filter(r => r.kind === 'stem').reverse();      // the bass at the bottom of each column
    for (let b = 0; b <= bar; b++) {
      let y = py1;
      for (const r of order) {
        const times = m.stack[b].get(r.part);
        if (!times) continue;
        const n = upTo(times, t);
        if (!n) continue;
        const tall = n / m.tallest * (py1 - py0), pop = Math.exp(-(t - times[n - 1]) * 8);
        spotlight(g, [r], () => { g.fillStyle = pop > 0.05 ? mix(r.color, FLASH, 0.5 * pop) : r.color; g.fillRect(px0 + b * cw + cw * 0.14, y - tall, cw * 0.72, tall); }, { part: r => r.part });
        y -= tall;
      }
    }
    g.strokeStyle = SELECT; g.lineWidth = 2; g.strokeRect(px0 + bar * cw + 0.5, py0 + 0.5, cw - 1, py1 - py0 - 1);
    g.strokeStyle = EDGE; g.beginPath(); g.moveTo(px0, py1 + 0.5); g.lineTo(px1, py1 + 0.5); g.stroke();
    for (const [x, y] of [[x0, top], [x1, top], [x0, top + H], [x1, top + H], [(x0 + x1) / 2, top], [(x0 + x1) / 2, top + H]]) { g.fillStyle = PAPER; g.strokeStyle = QUIET; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.stroke(); }      // a selected chart's handles
  }

  // ---------- the chrome ----------
  // The formula bar: the name of the active cell, and the formula that would make the note
  function formulaBar(g, w, f, m, group) {
    const { t } = f;
    g.fillStyle = APP; g.fillRect(0, 0, w, m.S0);
    g.fillStyle = PAPER; g.strokeStyle = EDGE; g.lineWidth = 1;
    g.fillRect(16, 10, 210, 50); g.strokeRect(16.5, 10.5, 210, 50);
    g.fillRect(310, 10, w - 326, 50); g.strokeRect(310.5, 10.5, w - 326, 50);
    g.fillStyle = QUIET; g.font = `400 22px ${UI}`; g.textAlign = 'center';
    g.fillText('✕', 244, 36); g.fillText('✓', 270, 36); g.font = `italic 600 20px ${UI}`; g.fillText('fx', 296, 36);
    g.textAlign = 'left';
    if (!group) { g.fillStyle = INK; g.font = `500 21px ${MONO}`; g.fillText('A1', 28, 36); return; }
    const top = group.top, members = group.members, stem = top.stem, col = Math.floor(top.p0) + 1, rowNums = members.map(c => c.row.num);
    const glided = top.link && cameFrom(top.n) !== null, fresh = Math.exp(-(t - group.t) * 10);
    const name = `${stem.name}!${letters(col)}${Math.min(...rowNums)}${members.length > 1 ? ':' + letters(col) + Math.max(...rowNums) : ''}`;
    g.fillStyle = INK; g.font = `500 20px ${MONO}`; g.fillText(fitText(g, name, 190), 28, 36);
    const vel = Math.round(Math.max(...members.map(c => c.n.vel)) * 127), len = lengthText(top.p1 - top.p0), str = c => `"${pitchName(c.n.pitch)}"`;
    const parts = glided ? [['GLIDE', CODE], ['(', INK], [`"${pitchName(top.n.from)}"`, top.color], [', ', INK], [str(top), top.color], [', ', INK], [len, NUM], [')', INK]]
      : members.length > 1 ? [['CHORD', CODE], ['(', INK], ...members.slice().reverse().flatMap((c, i) => [...(i ? [[', ', INK]] : []), [str(c), top.color]]), [', ', INK], [String(vel), NUM], [')', INK]]
        : [['NOTE', CODE], ['(', INK], [str(top), top.color], [', ', INK], [String(vel), NUM], [', ', INK], [len, NUM], [')', INK]];
    let x = 324;
    g.font = `500 23px ${MONO}`;
    if (fresh > 0.05) { g.fillStyle = FLASH; g.globalAlpha = 0.35 * fresh; g.fillRect(311, 11, w - 328, 48); g.globalAlpha = 1; }
    for (const [text, color] of [['=', INK], ...parts]) { if (x > w - 40) break; g.fillStyle = color === top.color ? mix(color, INK, 0.2) : color; g.fillText(text, x, 36); x += g.measureText(text).width; }
    if ((t * 1.6) % 1 < 0.55 && x < w - 30) { g.fillStyle = INK; g.fillRect(x + 2, 22, 2, 28); }      // the caret
  }

  // Sheet tabs and the status bar: "Calculating…" while arrows travel, "Ready" in the gaps
  function bottom(g, w, f, m, sounding) {
    const { t } = f, y = m.tabsY;
    g.fillStyle = APP; g.fillRect(0, y, w, m.H - y + 4);
    g.fillStyle = QUIET; g.font = `400 20px ${UI}`; g.textAlign = 'center'; g.fillText('◀', 30, y + 23); g.fillText('▶', 60, y + 23);
    const title = f.info?.title || 'Song';
    g.font = `600 19px ${UI}`; const tw = Math.min(360, g.measureText(title).width + 40);
    g.fillStyle = PAPER; g.fillRect(84, y, tw, 40); g.fillStyle = SELECT; g.fillRect(84, y + 37, tw, 3);
    g.fillStyle = SELECT; g.textAlign = 'left'; g.fillText(fitText(g, title, tw - 40), 104, y + 21);
    g.fillStyle = QUIET; g.font = `400 19px ${UI}`; g.fillText('Notes per bar', 84 + tw + 22, y + 21);
    g.fillText('+', 84 + tw + 22 + g.measureText('Notes per bar').width + 26, y + 21);
    const busy = m.cells.some(c => !c.kind && t >= c.n.start && t < c.n.start + LAND);
    g.strokeStyle = EDGE; g.beginPath(); g.moveTo(0, m.statusY + 0.5); g.lineTo(w, m.statusY + 0.5); g.stroke();
    g.fillStyle = busy ? INK : QUIET; g.font = `${busy ? 600 : 400} 19px ${UI}`; g.textAlign = 'left';
    g.fillText(busy ? 'Calculating…' : 'Ready', 24, m.statusY + 23);
    if (sounding.length) {
      const vel = Math.round(sounding.reduce((s, c) => s + c.n.vel, 0) / sounding.length * 127);
      g.textAlign = 'right'; g.fillStyle = INK; g.font = `400 19px ${UI}`;
      g.fillText(`Voices: ${sounding.length}     Average vel: ${vel}`, w - 24, m.statusY + 23);
    }
  }

  SCENES.push({ category: 'Technical', id: 'recalc', name: 'Recalc', starts: 'light', looks: LOOKS, prepare, draw });
})();
