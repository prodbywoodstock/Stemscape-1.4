// Standard MIDI File -> { notes, parts, bars, duration }, all times in seconds.
// note: { pitch, vel (0..1), start, end, release, part, drum, force, from, glide }
//   force   = how hard compared with the rest of the file, -1 (soft) .. 0 (normal) .. 1 (hard)
//   from    = the pitch this note slides in from, and glide the seconds that takes; missing for ordinary notes
//   ahead   = how long before such a note its picture starts to move, so that it lands together with the sound. bent: the pitch wheel did it
//   end     = key up (what you see)
//   release = key up or sustain pedal up, whichever is later (what you hear)

function isMidi(bytes) {
  return findHeader(bytes) >= 0;
}

// "MThd" is at 0 in a .mid, and a little further in inside a RIFF-wrapped .rmi.
function findHeader(b) {
  for (let i = 0; i < Math.min(64, b.length - 14); i++)
    if (b[i] === 0x4d && b[i + 1] === 0x54 && b[i + 2] === 0x68 && b[i + 3] === 0x64) return i;
  return -1;
}

function parseMidi(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let at = findHeader(bytes);
  if (at < 0) throw new Error('not a MIDI file');

  const format = view.getUint16(at + 8), division = view.getUint16(at + 12);
  if (format === 2) throw new Error('MIDI format 2 is not supported');
  at += 8 + view.getUint32(at + 4);

  const tempos = [{ tick: 0, us: 500000 }], meters = [{ tick: 0, num: 4, den: 4 }];
  const raw = [], partsByKey = new Map();
  let lastTick = 0, key = null;

  for (let track = 0; at + 8 <= bytes.length; ) {
    const isTrack = String.fromCharCode(...bytes.subarray(at, at + 4)) === 'MTrk';
    const end = Math.min(bytes.length, at + 8 + view.getUint32(at + 4));
    if (isTrack) readTrack(at + 8, end, track++);
    at = end;
  }

  function readTrack(p, end, track) {
    let tick = 0, status = 0, name = '';
    const held = new Map();                                   // "ch:pitch" -> notes still down
    const pedal = new Array(16).fill(false);
    const pedalled = Array.from({ length: 16 }, () => []);    // released, but ringing on the pedal
    const mine = new Set(), program = new Array(16).fill(0);
    const bends = Array.from({ length: 16 }, () => [{ tick: -1, by: 0 }]), reach = new Array(16).fill(2), dial = Array.from({ length: 16 }, () => [127, 127]);      // pitch wheel, in semitones

    const varlen = () => {
      let v = 0, b;
      do { b = bytes[p++]; v = v * 128 + (b & 127); } while (b & 128 && p < end);
      return v;
    };
    const noteOff = (ch, pitch) => {
      const note = held.get(ch + ':' + pitch)?.shift();
      if (!note) return;
      note.end = note.release = tick;
      if (pedal[ch]) pedalled[ch].push(note);
    };
    const pedalUp = ch => {
      for (const n of pedalled[ch]) n.release = tick;
      pedalled[ch] = [];
    };

    while (p < end) {
      tick += varlen();
      if (p >= end) break;
      if (bytes[p] & 128) status = bytes[p++];                // otherwise: running status

      if (status === 0xff) {
        const type = bytes[p++], len = varlen();
        if (type === 0x2f) break;
        if (type === 0x51 && len === 3)
          tempos.push({ tick, us: bytes[p] << 16 | bytes[p + 1] << 8 | bytes[p + 2] });
        if (type === 0x59 && len === 2 && !key && (bytes[p] || bytes[p + 1]))      // 0, 0 is what files say when nobody set it
          key = keyName((bytes[p] << 24 >> 24) * 7 + (bytes[p + 1] ? 9 : 0), bytes[p + 1]);
        if (type === 0x58 && len >= 2 && bytes[p])
          meters.push({ tick, num: bytes[p], den: 2 ** bytes[p + 1] });
        if (type === 0x03 && !name)
          name = new TextDecoder().decode(bytes.subarray(p, p + len)).replace(/\0/g, '').trim();
        p += len;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) { p += varlen(); continue; }
      if (status < 0x80) { p++; continue; }                   // garbage: resync on the next status byte

      const kind = status >> 4, ch = status & 15;
      const a = bytes[p++], b = kind === 0xc || kind === 0xd ? 0 : bytes[p++];
      if (p > end) break;                                     // cut off mid-event

      if (kind === 9 && b > 0) {
        const key = track + ':' + ch;
        if (!partsByKey.has(key)) partsByKey.set(key, { name: '', drum: ch === 9, program: program[ch] });
        const part = partsByKey.get(key);
        mine.add(part);
        const note = { pitch: a, vel: b / 127, start: tick, end: -1, release: -1, part, drum: ch === 9, bends: bends[ch] };
        raw.push(note);
        const id = ch + ':' + a;
        if (!held.has(id)) held.set(id, []);
        held.get(id).push(note);
      } else if (kind === 8 || kind === 9) {
        noteOff(ch, a);
      } else if (kind === 0xc) {
        program[ch] = a;
      } else if (kind === 0xb && a === 64) {
        pedal[ch] = b >= 64;
        if (!pedal[ch]) pedalUp(ch);
      } else if (kind === 0xe) {
        bends[ch].push({ tick, by: ((a | b << 7) - 8192) / 8192 * reach[ch] });
      } else if (kind === 0xb && (a === 100 || a === 101)) {
        dial[ch][a - 100] = b;
      } else if (kind === 0xb && a === 6 && !dial[ch][0] && !dial[ch][1]) {
        reach[ch] = b || 2;
      }
    }
    for (const list of held.values()) for (const n of list) n.end = n.release = tick;
    for (let ch = 0; ch < 16; ch++) pedalUp(ch);
    for (const part of mine) part.name = name;
    lastTick = Math.max(lastTick, tick);
  }

  if (!raw.length) throw new Error('this MIDI file has no notes in it');

  // Tempo map: each segment knows the second it starts at.
  const smpte = division & 0x8000;
  const perSmpteTick = smpte ? 1 / ((256 - (division >> 8)) * (division & 255)) : 0;
  const bpm = tempos.length > 1 && !smpte ? 6e7 / tempos[1].us : null;      // null: the file does not say
  tempos.sort((x, y) => x.tick - y.tick);
  tempos.forEach((s, i) => {
    const prev = tempos[i - 1];
    s.sec = prev ? prev.sec + (s.tick - prev.tick) * prev.perTick : 0;
    s.perTick = smpte ? perSmpteTick : s.us / 1e6 / division;
  });
  const seconds = tick => {
    let lo = 0, hi = tempos.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; tempos[mid].tick <= tick ? lo = mid : hi = mid - 1; }
    return tempos[lo].sec + (tick - tempos[lo].tick) * tempos[lo].perTick;
  };

  const parts = [...partsByKey.values()];
  parts.forEach((part, i) => { part.index = i; part.name ||= part.drum ? 'Drums' : 'Part ' + (i + 1); });

  const notes = raw.flatMap(({ bends, ...n }) => slid({
    ...n, part: n.part.index,
    start: seconds(n.start), end: seconds(n.end), release: seconds(n.release),
  }, n.drum || bends.length < 2 ? [] : bends.filter((b, i) => b.tick < n.end && (b.tick > n.start || !(bends[i + 1]?.tick <= n.start))).map(b => ({ t: seconds(Math.max(b.tick, n.start)), by: b.by })))).sort((x, y) => x.start - y.start || x.pitch - y.pitch);
  addForce(notes);
  for (const part of parts) if (!part.drum) findGlides(notes.filter(n => n.part === part.index));

  const bars = [];
  if (!smpte) {
    meters.sort((x, y) => x.tick - y.tick);
    meters.forEach((m, i) => {
      const stop = meters[i + 1]?.tick ?? lastTick + 1, step = division * 4 * m.num / m.den;
      for (let t = m.tick; t < stop && bars.length < 20000; t += step) bars.push(seconds(t));
    });
  }

  return { notes, parts, bars, bpm, key, duration: notes.reduce((d, n) => Math.max(d, n.release), 0) };
}

// A note whose pitch wheel moves it to another pitch and leaves it there becomes one note per pitch.
// Vibrato never rests on another pitch, so it changes nothing.
function slid(note, wheel) {
  if (!wheel.some(b => Math.abs(b.by) >= 0.5)) return [note];
  const rests = [];
  wheel.forEach((b, i) => {
    const until = wheel[i + 1]?.t ?? note.end, pitch = note.pitch + Math.round(b.by), last = rests[rests.length - 1];
    if (i && i < wheel.length - 1 && until - b.t < 0.05) return;                  // still moving
    last?.pitch === pitch ? last.to = until : rests.push({ from: b.t, to: until, pitch });
  });
  return rests.map((r, i) => {
    const before = rests[i - 1], next = rests[i + 1], start = before ? before.to : note.start, end = next ? r.to : note.end;
    return { ...note, pitch: r.pitch, start, end, release: next ? end : note.release, ...(before && { from: before.pitch, glide: Math.min(0.6, Math.max(0.12, r.from - before.to)), bent: true, ahead: Math.min(0.08, (before.to - before.from) * 0.5) }) };
  }).filter((n, i, all) => n.end - n.start > 0.03 || i === all.length - 1);
}

function addForce(notes) {
  const all = notes.map(n => n.vel * 127).sort((a, b) => a - b), usual = all[all.length >> 1], down = Math.max(30, usual - all[0]), up = Math.max(30, all[all.length - 1] - usual);
  for (const n of notes) { const d = n.vel * 127 - usual; n.force = d / (d < 0 ? down : up); }
}

// The other way to write a slide: in a single line of notes, one starts just before the last one ends.
// High lines are played like that on purpose. Lower down a small overlap is only a sloppy note end, so there it has to be a long one.
function findGlides(notes) {
  const pitches = notes.map(n => n.pitch).sort((a, b) => a - b), lead = pitches[pitches.length >> 1] >= 64;
  notes.forEach((n, i) => {
    if (n.from !== undefined || Math.abs((notes[i + 1]?.start ?? 1e9) - n.start) < 0.03) return;
    const held = notes.slice(Math.max(0, i - 12), i).filter(x => x.end > n.start + 0.0005), x = held[0];
    if (held.length !== 1 || n.start - x.start < 0.03 || x.pitch === n.pitch || x.end >= n.end || x.end - n.start > (n.end - n.start) * 0.5) return;
    if (!lead && x.end - n.start < Math.max(0.12, (n.end - n.start) * 0.25)) return;
    n.from = x.pitch; n.glide = Math.min(0.35, Math.max(0.12, x.end - n.start)); n.ahead = Math.min(0.22, (n.start - x.start) * 0.6);
  });
}
