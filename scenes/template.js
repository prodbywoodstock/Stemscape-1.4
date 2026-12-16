// STARTER THEME: the Metro map's behaviour with placeholder art. Not in the app; copy it to start a new theme.
// 1. Copy to scenes/<name>.js, add a script line in index.html after the other themes.
// 2. Replace this comment with the idea in plain sentences: what is a stem, a note, a drum hit, a bar?
// 3. Change the ART parts. Leave the parts marked BENCHMARK alone unless the idea really cannot work with them.

(() => {
  // ART: colours, type, materials. Both looks are needed, each chosen by hand rather than inverted: what is this
  // place by day, and by night? CARD fills an idle mark, ON is text on a stem's colour. Add names as the idea needs them.
  const LOOKS = {
    light: {
      PAPER: '#eceff1', INK: '#263238', QUIET: '#5f6d75', CARD: '#ffffff', ON: '#ffffff', DRUMS: '#f4b400',
      COLORS: ['#c2185b', '#1976d2', '#2e7d32', '#d45f00', '#7b1fa2', '#00838f', '#d81b60', '#795548'],
    },
    dark: {
      PAPER: '#15191c', INK: '#eceff1', QUIET: '#97a4ab', CARD: '#232a2e', ON: '#101315', DRUMS: '#ffca3a',
      COLORS: ['#f5719f', '#64b0f5', '#74cc7a', '#ffa14d', '#c98be0', '#45c8d6', '#ff80ab', '#c4a092'],
    },
  };
  let PAPER, INK, QUIET, CARD, ON, DRUMS, COLORS;
  const wear = look => { ({ PAPER, INK, QUIET, CARD, ON, DRUMS, COLORS } = tinted(LOOKS[look])); };      // BENCHMARK: first line of prepare and draw
  const FONT = '"Segoe UI", system-ui, sans-serif';

  function prepare(song, w, h, look) {
    wear(look);
    // BENCHMARK: stems, title block, safe areas, and height for pitch
    const { midi, duration } = song, { lines: stems, drums, voice } = toLines(midi, COLORS.length);
    const head = headerSize(stems.length + !!voice + !!drums.length), view = viewOf(head, w, h);
    const lines = stems.map(stem => ({ ...spreadPitches(stem, stems, { high: 60, low: view.h - (voice ? 300 : 125) }), color: COLORS[stem.tint], opens: stem.notes[0].start, board: boardOf(stem.notes) }));

    // ART: where things are. Up must stay higher; across is free.
    const xOf = i => lines.length > 1 ? 170 + i * 740 / (lines.length - 1) : w / 2;
    lines.forEach((line, i) => {
      line.x = xOf(i);
      line.spots = spotsOf(line).map(s => ({ ...s, x: line.x }));
    });

    // BENCHMARK: camera. `grow` is everything that appears and when; `targets` is what each stem is doing.
    const spots = lines.flatMap(l => l.spots), keys = [...lines, ...extraKeys(midi, voice, drums, COLORS, DRUMS)];
    const singer = voice && { ...voice, color: COLORS[voice.tint], x: w / 2, y: view.h - 120 };      // ART: what the voice is. It has hits and frequencies, never note names
    const camera = planCamera({
      view, bars: midi.bars, duration, home: [w / 2, view.h / 2, 1],
      grow: [...spots.map(s => ({ t: s.opens, box: [s.x - 90, s.y - 90, s.x + 90, s.y + 90] })),
        ...drums.slice(0, 1).map(n => ({ t: n.start, box: [w / 2 - 440, view.h / 2 - 440, w / 2 + 440, view.h / 2 + 440] })), ...(singer ? [{ t: singer.opens, box: [w / 2 - 300, view.h - 220, w / 2 + 300, view.h - 20] }] : [])],      // drums may be all there is
      targets: [...rideAlong(lines), ...stayPut(voice, singer?.x, singer?.y)],
    });
    return { view, head, keys, lines, singer, spots, camera, beats: beatsOf(midi), hits: drums.map(n => ({ t: n.start, n })) };
  }

  function draw(g, w, h, f, m) {
    wear(f.look);
    // BENCHMARK: the picture depends on f.t and nothing else
    const { t } = f, { view } = m, cam = cameraAt(m.camera, f.camera, t, m.beats);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(view.x + view.w / 2, view.y + view.h / 2);
    g.rotate(cam.turn);
    g.scale(cam.zoom, cam.zoom);
    g.translate(-cam.x, -cam.y);
    g.lineCap = g.lineJoin = 'round';

    // ART: everything below is a placeholder. Things appear at `opens` and stay, so the song leaves a picture behind.
    const hit = m.hits[countUntil(m.hits, t, 't') - 1], thump = hit ? Math.max(0, 1 - (t - hit.t) / 0.25) * hit.n.vel : 0;
    if (thump) { g.fillStyle = DRUMS; g.globalAlpha = 0.25 * thump; g.beginPath(); g.arc(w / 2, view.h / 2, 380 + 60 * thump, 0, 7); g.fill(); g.globalAlpha = 1; }
    spotlight(g, m.lines, line => {                                // BENCHMARK: in a solo the other stems step back
      const open = line.spots.filter(s => t >= s.opens);
      if (!open.length) return;
      g.strokeStyle = line.color; g.lineWidth = 10 + 24 * (line.energy ? line.energy(t) : 0);
      g.beginPath(); g.moveTo(line.x, open[0].y); g.lineTo(line.x, open[open.length - 1].y); g.stroke();
      for (const s of open) {
        const note = s.visits[countUntil(s.visits, t, 't') - 1].note, { on, swell, ring } = notePulse(note, t);
        const r = 28 * (1 + swell) * popIn((t - s.opens) / 0.35 + 0.3);
        if (ring < 1) { g.globalAlpha = (1 - ring) ** 1.5; g.lineWidth = 8 * (1 - ring) + 1; g.beginPath(); g.arc(s.x, s.y, r + 46 * easeOut(ring), 0, 7); g.stroke(); g.globalAlpha = 1; }
        g.beginPath(); g.arc(s.x, s.y, r, 0, 7);
        g.fillStyle = on ? line.color : CARD; g.fill();
        g.lineWidth = 5; g.stroke();
        g.fillStyle = on ? wordsOn(line.color, ON, ON === CARD ? INK : '#ffffff') : INK; g.font = `700 ${r * (s.name.length > 2 ? 0.75 : 0.95)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(s.name, s.x, s.y + 1);
      }
    });
    if (m.singer) { g.fillStyle = m.singer.color; const { hit } = sung(m.singer, t); voiceBars(f, m.singer, 24).forEach((v, i) => { const tall = (12 + 130 * v) * (1 + 0.2 * hit); g.beginPath(); g.roundRect(m.singer.x - 300 + i * 25, m.singer.y - tall / 2, 14, tall, 7); g.fill(); }); }
    for(const line of m.lines)drawScoreGlides(g,line,t);
    g.restore();

    // BENCHMARK: title, credit, BPM, key and the board, in the theme's own colours and font
    drawHeader(g, w, f, { ...m.head, keys: m.keys, ink: INK, quiet: QUIET, paper: PAPER, font: FONT });
  }

  SCENES.push({ id: 'template', name: 'Template', category: 'Music', starts: 'light', looks: LOOKS, prepare, draw });
})();
