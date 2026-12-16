// Shared tools for scenes. Nothing in here knows about any particular look.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = k => 1 - (1 - clamp(k, 0, 1)) ** 3;
const easeInOut = k => { k = clamp(k, 0, 1); return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; };
const popIn = k => { k = clamp(k, 0, 1) - 1; return Math.max(0, 1 + 2.7 * k ** 3 + 1.7 * k ** 2); };    // overshoots, settles on 1

// Keep late attacks visible. The renderer blends back to the start of the selected clip.
let songEnd = Infinity;
const closing = () => Math.min(.14, songEnd * .1);
const stays = t => 1 - easeInOut((t - songEnd + closing()) / (closing() * 0.9));

// Two '#rrggbb' colours mixed: k = 0 is all a, 1 is all b
const mix = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), clamp(k, 0, 1))).toString(16).padStart(2, '0')).join('');

// The user's own colours: inks[0] to inks[7] replace COLORS by tint, inks.drums the colour of the drums. Same in every theme.
const inks = {}, dyed = new Map();
const setInks = picked => { for (const k in inks) delete inks[k]; Object.assign(inks, picked); dyed.clear(); };
const shine = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [shine(a), shine(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function tinted(palette) {
  if (!Object.keys(inks).length) return palette;
  if (!dyed.has(palette)) {
    const { PAPER, INK } = palette, seen = c => { let m = c; for (let k = 0.1; contrast(m, PAPER) < 1.8 && k < 1; k += 0.1) m = mix(c, INK, k); return m; };      // never lost against the paper
    const own = { ...palette, COLORS: palette.COLORS.map((c, i) => inks[i] ? seen(inks[i]) : c) };
    if (inks.drums) for (const k of ['DRUMS', 'CIRCLE']) if (k in own) own[k] = seen(inks.drums);
    dyed.set(palette, own);
  }
  return dyed.get(palette);
}
// Words on a coloured mark: the usual colour, or the other one where the user's colour hides it
const wordsOn = (color, usual, other) => contrast(color, usual) >= 2.5 ? usual : other;

// Chance that comes out the same every time: chance(7) is a function giving 0..1
const chance = seed => () => { seed = seed + 0x6D2B79F5 | 0; let v = Math.imul(seed ^ seed >>> 15, 1 | seed); v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v; return ((v ^ v >>> 14) >>> 0) / 4294967296; };

// A square tile of specks, for the grain of paper, ink or cloth. Make it in prepare, fill with g.createPattern(tile, 'repeat').
const tiles = new Map();
function speckle(size, count, color, biggest = 1.6, seed = 1) {
  const key = [size, count, color, biggest, seed].join();
  if (tiles.has(key)) return tiles.get(key);
  const tile = document.createElement('canvas'), c = tile.getContext('2d'), next = chance(seed);
  tile.width = tile.height = size;
  c.fillStyle = color;
  for (let i = 0; i < count; i++) { c.globalAlpha = 0.25 + 0.75 * next(); c.beginPath(); c.arc(next() * size, next() * size, 0.4 + next() * biggest, 0, 7); c.fill(); }
  tiles.set(key, tile);
  return tile;
}

// A picture made once, for anything costly that looks the same in every frame: paint(c) draws on a w x h canvas
function painted(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'));
  return c;
}

// The same, but remembered when the look, the stem colours or the theme change and come back, so switching does not stutter.
// The key has to name everything the picture depends on: its colours and any size that changes. The oldest is dropped at the limit.
const shelfOf = limit => { const book = new Map(); return (key, w, h, paint) => { let c = book.get(key); if (!c) { if (book.size >= limit) book.delete(book.keys().next().value); book.set(key, c = painted(w, h, paint)); } return c; }; };
const backdrop = shelfOf(30);

// ---------- depth: light comes from the top left, shadows fall to the lower right ----------

// Fills that make a flat shape look round. lit: from y0 down to y1; litX: from x0 across to x1; orb: a ball. k is how strong.
const shaded = (fill, color, k) => { fill.addColorStop(0, mix(color, '#ffffff', k)); fill.addColorStop(0.42, color); fill.addColorStop(1, mix(color, '#000000', k * 1.25)); return fill; };
const lit = (g, y0, y1, color, k = 0.22) => shaded(g.createLinearGradient(0, y0, 0, y1), color, k);
const litX = (g, x0, x1, color, k = 0.22) => shaded(g.createLinearGradient(x0, 0, x1, 0), color, k);
const orb = (g, x, y, r, color, k = 0.3, side = 1) => shaded(g.createRadialGradient(x - r * 0.38 * side, y - r * 0.42, r * 0.05, x - r * 0.12 * side, y - r * 0.14, r * 1.18), color, k);

const stamp = shelfOf(160);
const blot = (g, picture, x, y, rx, ry, k) => { const was = g.globalAlpha; g.globalAlpha = was * clamp(k, 0, 1); g.drawImage(picture, x - rx, y - ry, rx * 2, ry * 2); g.globalAlpha = was; };
const fading = stops => c => { const f = c.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [at, color] of stops) f.addColorStop(at, color); c.fillStyle = f; c.fillRect(0, 0, 128, 128); };
// A soft shadow lying on something, a soft glow of any colour, and the shine on a ball that is already drawn. All cheap.
const softSpot = (g, x, y, rx, ry = rx, k = 0.3) => blot(g, stamp('spot', 128, 128, fading([[0, '#000000ff'], [0.45, '#000000a0'], [0.75, '#00000034'], [1, '#00000000']])), x, y, rx, ry, k);
const haze = (g, x, y, rx, ry, color, k = 0.3) => blot(g, stamp('haze' + color, 128, 128, fading([[0, color + 'ff'], [0.35, color + '9c'], [0.7, color + '2e'], [1, color + '00']])), x, y, rx, ry, k);
const gloss = (g, x, y, r, k = 1) => blot(g, stamp('gloss', 128, 128, c => {
  c.beginPath(); c.arc(64, 64, 63, 0, 7); c.clip();
  const dark = c.createRadialGradient(46, 42, 12, 56, 54, 76); dark.addColorStop(0.3, '#00000000'); dark.addColorStop(1, '#00000078'); c.fillStyle = dark; c.fillRect(0, 0, 128, 128);
  const pale = c.createRadialGradient(42, 36, 0, 42, 36, 34); pale.addColorStop(0, '#ffffffa8'); pale.addColorStop(1, '#ffffff00'); c.fillStyle = pale; c.fillRect(0, 0, 128, 128);
}), x, y, r, r, k);

// Lifts everything filled next off its background, until flat(g). Costs more than softSpot: for a few big shapes only.
function lift(g, high, blur, k = 0.3) { const { a, b } = g.getTransform(), s = Math.hypot(a, b); g.shadowColor = '#000000' + Math.round(clamp(k, 0, 1) * 255).toString(16).padStart(2, '0'); g.shadowBlur = blur * s; g.shadowOffsetX = high * 0.45 * s; g.shadowOffsetY = high * s; }
// The same for a box, without the cost: a few see-through boxes inside each other
function boxShadow(g, x, y, w, h, r, high, blur, k = 0.3) { const was = g.globalAlpha; g.fillStyle = '#000000'; g.globalAlpha = was * k * 0.23; for (let i = 0; i < 6; i++) { const out = blur * (0.5 - i * 0.17); g.beginPath(); g.roundRect(x - out + high * 0.45, y - out + high, w + out * 2, h + out * 2, Math.max(0, r + out)); g.fill(); } g.globalAlpha = was; }
const flat = g => { g.shadowColor = '#00000000'; };

// A cloud with a flat bottom, s wide to each side of x
function cloud(g, x, y, s, color, k = 0.12) {
  g.fillStyle = lit(g, y - s * 0.6, y + s * 0.12, color, k);
  g.beginPath(); g.moveTo(x - s * 0.8, y); g.arc(x - s * 0.62, y - s * 0.16, s * 0.2, Math.PI * 0.6, Math.PI * 1.5); g.arc(x - s * 0.24, y - s * 0.32, s * 0.3, Math.PI, Math.PI * 1.75); g.arc(x + s * 0.24, y - s * 0.28, s * 0.25, Math.PI * 1.2, Math.PI * 1.9); g.arc(x + s * 0.62, y - s * 0.14, s * 0.18, Math.PI * 1.4, Math.PI * 0.4); g.closePath(); g.fill();
}

// How many items of a sorted list have key <= t. The last one to have happened is at [result - 1].
function countUntil(list, t, key) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; list[mid][key] <= t ? lo = mid + 1 : hi = mid; }
  return lo;
}

// ---------- musical structure ----------

// Any song -> { lines: [{ name, notes }], drums: [notes], voice } with up to `max` lines, busiest first. `voice` is the vocals
// or null: { name, part, tint, opens, hits: [{ t, end, vel }], level(t) }. Voice and drums are shown as hits, never as notes.
// Stems the user removed have no notes here.
// `tint` (0 to max - 1) is which of the theme's colours a line has; it stays the same when other stems are removed.
// One-part songs (solo piano) are split into high / middle / low so there is always an ensemble.
const isVoice = name => /vocal|vox|sing(er|ing)\b|acap|^voice$/i.test(name);
function toLines(midi, max = 8) {
  const drums = midi.notes.filter(n => n.drum);
  let lines = midi.parts
    .map((p, i) => ({ name: p.name, part: i, tint: p.tint, energy: p.energy, notes: midi.notes.filter(n => n.part === i && !n.drum) }))
    .filter(l => l.notes.length);
  const singers = lines.filter(l => isVoice(l.name)), voice = singers.length ? asVoice(singers, max) : null;
  lines = lines.filter(l => !singers.includes(l));
  if (!midi.spectrum && lines.length === 1 && lines[0].notes.length > 12 && midi.parts.filter(p => !p.drum).length === 1) lines = splitVoices(lines[0].notes);
  lines.sort((a, b) => b.notes.length - a.notes.length);
  const centre = l => l.notes.reduce((s, n) => s + n.pitch, 0) / l.notes.length;
  while (lines.length > max - !!voice) {                              // fold the quietest part into its closest neighbour
    const small = lines.pop(), c = centre(small);
    const host = lines.reduce((a, b) => Math.abs(centre(a) - c) <= Math.abs(centre(b) - c) ? a : b);
    host.notes = [...host.notes, ...small.notes].sort((a, b) => a.start - b.start);
  }
  const free = Array.from({ length: max }, (_, i) => i).filter(i => i !== voice?.tint), take = i => free.splice(free.indexOf(i), 1)[0];
  lines.forEach(l => { l.tint = free.includes(l.tint) ? take(l.tint) : null; });
  lines.forEach(l => { l.tint ??= free.shift(); });
  lines.sort((a, b) => centre(a) - centre(b));                     // always from the bass to the highest lead
  if(hybrid)for(const l of lines)l.energy=t=>drive(l.part,t);
  addStage(lines);
  return { lines, drums, voice };
}

// line.stage(t), also on its notes: how much a line stands out at that moment, 0 to 1. A line that has just come in counts most,
// then the highest one playing, then whoever plays with few others. It moves softly, so sizes can follow it.
function addStage(lines) {
  const came = lines.map(l => { const at = []; let busy = -Infinity; for (const n of l.notes) { if (n.start > 0.4 && n.start - busy > 2.5) at.push({ t: n.start }); busy = Math.max(busy, n.end); } return at; });
  const playing = (l, t) => { let most = 0; const i = countUntil(l.notes, t, 'start'); for (const n of l.notes.slice(Math.max(0, i - 4), i)) most = Math.max(most, Math.min(1, (t - n.start) / 0.25) * Math.exp(-Math.max(0, t - n.end) / 0.5)); return most; };
  let when = null, now;
  const all = t => {
    if (t === when) return now;
    const on = lines.map(l => playing(l, t)), sum = on.reduce((a, b) => a + b, 0) || 1;
    when = t;
    return now = lines.map((l, i) => {
      const c = came[i][countUntil(came[i], t, 't') - 1], fresh = c ? Math.min(1, (t - c.t) / 0.4) * Math.exp(-Math.max(0, t - c.t - 1.5) / 3) : 0;
      return clamp(0.65 * fresh + 0.35 * on[i] * (lines.length > 1 ? i / (lines.length - 1) : 0) + 0.4 * on[i] * on[i] / sum, 0, 1);
    });
  };
  lines.forEach((l, i) => { l.stage = t => { if (asHz) return 1.4 * l.energy(t) ** 1.5; const k = all(t + 0.1)[i]; return soloist ? lerp(k, l.part === soloist.part ? 1.6 : 0, soloist.k) : k; }; for (const n of l.notes) n.stage = l.stage; });
}

function asVoice(singers, max) {
  const [first] = singers, notes = singers.flatMap(l => l.notes).sort((a, b) => a.start - b.start);
  const hits = onsets(notes, 0.06).map(g => ({ t: g[0].start, end: Math.max(...g.map(n => n.end)), vel: Math.max(...g.map(n => n.vel)) }));
  const level = first.energy || (t => {                            // from a MIDI file: loud on the hit, then held
    const hit = hits[countUntil(hits, t, 't') - 1];
    return hit ? (0.5 + 0.5 * hit.vel) * (0.6 + 0.4 * Math.exp(-(t - hit.t) * 6)) * Math.exp(-Math.max(0, t - hit.end) * 9) : 0;
  });
  return { name: first.name, part: first.part, tint: first.tint % max, notes, hits, opens: hits[0].t, level };
}
// The voice right now: `hit` jumps up on every word and fades, `ring` goes 0..1 after it, `level` is how loud it is, `on` while it sounds
function sung(voice, t) {
  const last = voice.hits[countUntil(voice.hits, t, 't') - 1];
  return last ? { hit: (0.5 + 0.5 * last.vel) * Math.exp(-(t - last.t) * 8), ring: (t - last.t) / 0.5, level: voice.level(t), on: t < last.end } : { hit: 0, ring: 1, level: 0, on: false };
}
// The frequencies of the voice, low to high, as `count` bars of 0..1: what the recording has between 200 Hz and 5 kHz, while it sings
function voiceBars(f, voice, count) {
  const { level, hit } = sung(voice, f.t), loud = Math.min(1, level * 1.1 + hit * 0.35);
  return Array.from({ length: count }, (_, i) => {
    if (loud < 0.02) return 0;
    const at = 17 + i * 33 / Math.max(1, count - 1), k = Math.floor(at), band = j => f.bands[j] + (j - 17) * 0.005;      // high ones are weaker by nature
    return clamp((lerp(band(k), band(k + 1), at - k) - 0.36) / 0.5, 0.08, 1) * loud;
  });
}
// Sound leaving a mouth or a loudspeaker: two arcs per word, towards `angle`
function soundWaves(g, voice, t, { x, y, angle = 0, size, color, wide = 0.6 }) {
  g.strokeStyle = color;
  for (let i = countUntil(voice.hits, t, 't') - 1, n = 0; i >= 0 && n < 3 && t - voice.hits[i].t < 0.7; i--, n++) {
    const k = (t - voice.hits[i].t) / 0.7;
    g.globalAlpha = 0.9 * (1 - k) ** 1.3; g.lineWidth = size * 0.1 * (1 - 0.6 * k) * (0.6 + 0.4 * voice.hits[i].vel);
    for (const back of [0, 0.3]) { const r = size * (0.25 + 1.1 * easeOut(k) - back); if (r > size * 0.12) { g.beginPath(); g.arc(x, y, r, angle - wide, angle + wide); g.stroke(); } }
  }
  g.globalAlpha = 1;
}

function splitVoices(notes) {
  const voices = [{ name: 'High', notes: [], at: 74 }, { name: 'Middle', notes: [], at: 60 }, { name: 'Low', notes: [], at: 45 }];
  const give = (v, n) => { v.notes.push(n); v.at = lerp(v.at, n.pitch, 0.3); };
  for (const group of onsets(notes)) {
    const g = [...group].sort((a, b) => b.pitch - a.pitch);
    if (g.length > 2) { give(voices[0], g.shift()); give(voices[2], g.pop()); g.forEach(n => give(voices[1], n)); }
    else {
      const free = [...voices];
      for (const n of g) {
        const v = free.reduce((a, b) => Math.abs(a.at - n.pitch) <= Math.abs(b.at - n.pitch) ? a : b);
        give(v, n);
        if (g.length > 1) free.splice(0, free.indexOf(v) + 1);      // the second note is lower: lower voices only
        if (!free.length) free.push(voices[2]);
      }
    }
  }
  return voices.filter(v => v.notes.length);
}

// Notes struck together, as groups.
function onsets(notes, within = 0.03) {
  const groups = [];
  for (const n of notes) {
    const g = groups[groups.length - 1];
    g && n.start - g[0].start <= within ? g.push(n) : groups.push([n]);
  }
  return groups;
}

// Position in the music: { bar, phase, length } with phase 0..1 through the bar and length in seconds.
// Carries on at the same speed before the first and after the last known bar.
function barAt(bars, t) {
  if (bars.length < 2) bars = [0, 2];
  let lo = 0, hi = bars.length - 2;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; bars[mid] <= t ? lo = mid : hi = mid - 1; }
  const length = bars[lo + 1] - bars[lo], k = (t - bars[lo]) / length;
  return { bar: lo + Math.floor(k), phase: k - Math.floor(k), length };
}

// ---------- how a note looks and where it sits: the benchmark every theme shares ----------

// Height for pitch, y growing downwards: { pitches, ys, at: pitch -> index, ...stem }. Up is always higher, and
// bigger jumps are further apart. Each stem uses at least 62% of the height, placed by register: bass low, lead
// high.
function spreadPitches(stem, stems, { high, low }) {
  const all = stems.flatMap(s => s.notes.map(n => n.pitch)), lowest = all.reduce((a, b) => Math.min(a, b)), span = all.reduce((a, b) => Math.max(a, b)) - lowest || 1;
  const pitches = [...new Set(stem.notes.map(n => n.pitch))].sort((a, b) => a - b), n = pitches.length - 1, own = pitches[n] - pitches[0];
  const a = (pitches[0] - lowest) / span, b = (pitches[n] - lowest) / span, size = !n ? 0 : Math.max(b - a, 0.5);
  const from = clamp((a + b) / 2 - size / 2, 0, 1 - size);
  const length = size * (low - high), least = n ? Math.min(58, length / n * 0.8) : 0;
  let y = low - from * (low - high);
  const ys = pitches.map((p, i) => i ? y -= least + (length - least * n) * (p - pitches[i - 1]) / own : y);
  return { ...stem, pitches, ys, at: new Map(pitches.map((p, i) => [p, i])) };
}

// One mark per pitch of a stem that went through spreadPitches, low to high: where it is and every time it is played.
const spotsOf = line => line.pitches.map((pitch, k) => {
  const visits = line.notes.filter(n => n.pitch === pitch).map(note => ({ note, t: note.start }));
  return { k, pitch, y: line.ys[k], name: noteName(visits[0].note), visits, opens: visits[0].t };
});

// Camera targets, one per stem: the middle of the marks it plays. Needs line.spots, each with x and y (or say where a note is).
const rideAlong = (lines, where = spot => [spot.x, spot.y]) => lines.map(line => {
  const groups = onsets(line.notes).map(group => {
    const at = group.map(n => where(line.spots[line.at.get(n.pitch)], n)), middle = key => at.reduce((s, p) => s + p[key], 0) / at.length;
    return { t: group[0].start, x: middle(0), y: middle(1) };
  });
  return { part: line.part, notes: line.notes, position:n=>where(line.spots[line.at.get(n.pitch)],n), at: t => { const i = countUntil(groups, t, 't'); return i ? [groups[i - 1].x, groups[i - 1].y] : null; } };
});

// A camera target for something that stays where it is, such as the singer: it gets close-ups, but the camera does not wait there.
const stayPut = (voice, x, y) => voice ? [{ part: voice.part, notes: voice.notes, still: true, at: t => t < voice.opens ? null : [x, y] }] : [];

// Drums as up to three things to hit: [{ name: 'Kick' | 'Snare' | 'Hat', hits: [{ t, vel }], opens }]
const drumKit = drums => ['Kick', 'Snare', 'Hat'].map(name => {
  const hits = drums.filter(n => drumName(n) === name).map(n => ({ t: n.start, vel: n.vel }));
  return { name, hits, opens: hits[0]?.t };
}).filter(d => d.hits.length);
// How much of its last hit is left: the hit's strength at first, fading away
const struck = (hits, t, speed = 9) => { const hit = hits[countUntil(hits, t, 't') - 1]; return hit ? (0.4 + 0.6 * hit.vel) * Math.exp(-(t - hit.t) * speed) : 0; };

// What a note does to its mark at time t, once it has started:
//   on     sounding (at least 0.12 s, so short notes are seen)
//   swell  how much bigger: jumps to 0.75 on the hit, holds 0.5 while it sounds, settles in 0.2 s
//   ring   0..1, one ring spreading for half a second; 1 or more is gone
// Velocity and glides, from MIDI only: their switches in the menu, how big a note is, and the pitch it slides in from (or null)
let feel = true, sliding = true;
const weight = (note, soft = 0.45, hard = 0.25) => feel && note.force ? 1 + note.force * (note.force < 0 ? soft : hard) : 1;
const cameFrom = note => sliding && !note.drum && note.from !== undefined ? note.from : null;
// Pictures look ahead: they set off before the note and land on it, because the ear already hears the new pitch right at its start.
// A slide of the pitch wheel can be heard on its way, so that one lands when the wheel does.
const early = note => cameFrom(note) === null ? 0 : note.ahead ?? 0;
const glideAt = (note, t) => { const lead = early(note), land = note.bent ? note.glide : 0.02, since = t - note.start; return { k: easeInOut(clamp((since + lead) / (lead + land), 0, 1)), gone: easeInOut(clamp((since - land - 0.1) / 0.5, 0, 1)) }; };

// A curve from one point to another
const swoop = (a, b, bow = 0.22) => Array.from({ length: 25 }, (_, i) => {
  const k = i / 24, side = b[1] < a[1] ? 1 : -1, cx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bow * side, cy = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bow * side;
  return [(1 - k) ** 2 * a[0] + 2 * k * (1 - k) * cx + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * k * (1 - k) * cy + k * k * b[1]];
});
// The outline of a band along some points, from one width to another. Fill it afterwards.
function ribbon(g, points, thin, thick) {
  const left = [], right = [], n = points.length - 1;
  points.forEach(([x, y], i) => {
    const p = points[Math.max(0, i - 1)], q = points[Math.min(n, i + 1)], long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, half = lerp(thin, thick, i / n) / 2, nx = -(q[1] - p[1]) / long * half, ny = (q[0] - p[0]) / long * half;
    left.push([x + nx, y + ny]); right.unshift([x - nx, y - ny]);
  });
  tracePath(g, [...left, ...right]); g.closePath();
}
// From the mark of one pitch to the mark of another, for lines with spots
const between = (line, where = s => [s.x, s.y]) => (from, note) => { const a = line.spots.find(s => s.pitch === from), b = line.spots.find(s => s.pitch === note.pitch); return a && b ? swoop(where(a), where(b)) : null; };
// The trail of every glide of a line at this moment. route(from, note): its points. head(x, y, angle, note) draws what travels along it.
function glides(g, line, t, route, { color = line.color, wide = 16, head } = {}) {
  for (let i = countUntil(line.notes, t + 0.25, 'start') - 1; i >= 0 && t - line.notes[i].start < 1.3; i--) {
    const note = line.notes[i], from = cameFrom(note), { k, gone } = from === null ? {} : glideAt(note, t);
    if (from === null || gone >= 1 || k <= 0) continue;
    const all = route(from, note);
    if (!all || all.length < 2) continue;
    const n = all.length - 1, at = p => { const j = Math.min(n - 1, Math.floor(p * n)), r = p * n - j; return [lerp(all[j][0], all[j + 1][0], r), lerp(all[j][1], all[j + 1][1], r)]; };
    const tip = at(k), back = at(Math.max(0, k - 0.06)), points = [at(gone), ...all.slice(Math.ceil(gone * n + 0.01), Math.ceil(k * n)), tip];
    g.save();
    if (k > 0.02) {
      g.globalAlpha = 0.9 * (1 - gone) * stays(t) * beside(line.part); g.fillStyle = color; ribbon(g, points, 2, wide); g.fill(); g.beginPath(); g.arc(tip[0], tip[1], wide / 2, 0, 7); g.fill();
      g.globalAlpha *= 0.65; g.fillStyle = '#ffffff'; ribbon(g, points, 0.5, wide * 0.34); g.fill();
    }
    g.globalAlpha = 1;
    if (head && k < 1 && stays(t) > 0.5 && beside(line.part) > 0.5) head(tip[0], tip[1], Math.atan2(tip[1] - back[1], tip[0] - back[0]), note);
    g.restore();
  }
}

// Default glide layer for every score scene. Moving targets are sampled at the
// current frame. Pitch bends may begin at a pitch with no separate note.
function drawScoreGlides(g,line,t){
  if(!sliding)return;
  const point=p=>p.place?.(t)??[p.x,p.y];
  glides(g,line,t,(from,n)=>{
    const dest=line.spots[line.at.get(n.pitch)];
    if(!dest)return null;
    const b=point(dest),source=line.spots[line.at.get(from)];
    const a=source?point(source):[b[0]-58,b[1]+Math.sign(n.pitch-from)*clamp(Math.abs(n.pitch-from)*19,46,170)];
    return swoop(a,b,.19);
  },{wide:13,head:(x,y)=>{
    haze(g,x,y,44,44,line.color,.88);
    g.beginPath();g.arc(x,y,10,0,7);g.fillStyle='#fff';g.fill();
    g.lineWidth=3;g.strokeStyle=line.color;g.stroke();
  }});
}

function notePulse(note, t, on = t < Math.max(note.end, note.start + 0.12)) {
  const since = t - note.start, off = clamp(1 - (t - Math.max(note.end, note.start + 0.12)) / 0.2, 0, 1);
  const here = stays(t);
  return { on, ring: here < 0.6 ? 1 : since / 0.5 / weight(note), swell: here * weight(note, 0.7, 0.4) * (note.stage ? 0.82 + 0.4 * note.stage(t) : 1) * (on ? 0.5 * Math.min(1, since / 0.05) + 0.25 * Math.exp(-since * 9) : 0.5 * off * off) };
}

// ---------- paths you can travel along ----------

// Corner points -> a smooth path measured by distance: { length, at(s), slice(a, b), points }
function makePath(corners, radius = 46, step = 5) {
  const dense = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [p, c, n] = [corners[i - 1], corners[i], corners[i + 1]];
    const a = Math.hypot(p[0] - c[0], p[1] - c[1]), b = Math.hypot(n[0] - c[0], n[1] - c[1]);
    const d = Math.min(radius, a / 2, b / 2);
    const from = [lerp(c[0], p[0], d / a), lerp(c[1], p[1], d / a)], to = [lerp(c[0], n[0], d / b), lerp(c[1], n[1], d / b)];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12, v = 1 - u;
      dense.push([0, 1].map(j => v * v * from[j] + 2 * u * v * c[j] + u * u * to[j]));
    }
  }
  dense.push(corners[corners.length - 1]);

  const points = [dense[0]];                                // resample evenly
  let carry = 0;
  for (let i = 1; i < dense.length; i++) {
    const [x0, y0] = dense[i - 1], [x1, y1] = dense[i], len = Math.hypot(x1 - x0, y1 - y0);
    let d = step - carry;
    for (; d <= len; d += step) points.push([lerp(x0, x1, d / len), lerp(y0, y1, d / len)]);
    carry = len - (d - step);
  }
  const length = (points.length - 1) * step;
  const at = s => {
    const k = clamp(s, 0, length) / step, i = Math.min(points.length - 2, Math.floor(k));
    return [lerp(points[i][0], points[i + 1][0], k - i), lerp(points[i][1], points[i + 1][1], k - i)];
  };
  const slice = (a, b) => [at(a), ...points.slice(Math.floor(clamp(a, 0, length) / step) + 1, Math.ceil(clamp(b, 0, length) / step)), at(b)];
  return { length, at, slice, points, step };
}

function tracePath(g, points) {
  g.beginPath();
  points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
}

// Where two paths cross, as distances along each: [{ a, b }]
function crossings(p, q) {
  const found = [];
  for (let i = 0; i + 1 < p.points.length; i++) {
    const [x1, y1] = p.points[i], [x2, y2] = p.points[i + 1];
    for (let j = 0; j + 1 < q.points.length; j++) {
      const [x3, y3] = q.points[j];
      if (Math.abs(x3 - x1) > 12 || Math.abs(y3 - y1) > 12) continue;
      const [x4, y4] = q.points[j + 1];
      const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
      if (Math.abs(d) < 1e-6) continue;
      const u = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d, v = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
      if (u >= 0 && u < 1 && v >= 0 && v < 1) found.push({ a: (i + u) * p.step, b: (j + v) * q.step });
    }
  }
  return found;
}

// ---------- labels that never collide ----------

// Places text boxes around points, most important first. Anything that cannot fit is left out.
//   items: [{ x, y, r, w, h }]   blocked(x0, y0, x1, y1) -> true if something is in the way
//   cost(...box) -> how bad a spot is, for items marked must that found no clear one (Infinity = never)
// Returns [{ item, x, y }] with x, y the left and middle of the text.
function placeLabels(items, blocked, { gap = 5, cost = () => Infinity } = {}) {
  const placed = [], out = [];
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  for (const it of items) {
    const { x, y, w, h } = it;
    let best = null;
    search:
    for (const extra of [0, 8, 18]) {
      const r = it.r + gap + extra, d = r * 0.72;
      for (const [lx, cy] of [[x + r, y], [x - r - w, y], [x + d, y - d - h / 3], [x + d, y + d + h / 3],
        [x - d - w, y - d - h / 3], [x - d - w, y + d + h / 3], [x - w / 2, y - r - h / 2], [x - w / 2, y + r + h / 2]]) {
        const box = [lx - 2, cy - h / 2, lx + w + 2, cy + h / 2];
        if (placed.some(p => hit(p, box))) continue;
        const bad = !blocked(...box) ? 0 : it.must ? cost(...box) + extra / 10 : Infinity;
        if (bad < (best?.bad ?? Infinity)) best = { bad, box, x: lx, y: cy };
        if (!bad) break search;
      }
    }
    if (!best) continue;
    placed.push(best.box);
    out.push({ item: it, x: best.x, y: best.y, box: best.box });
  }
  return out;
}
// ---------- camera ----------

const CAMERA_MODES = { director: 'Director', grow: 'Pull back', follow: 'Follow the action', close: 'Close-up ride', whole: 'Whole picture' };

// What the camera can look at, in the scene's own coordinates:
//   grow      [{ t, box: [x0, y0, x1, y1] }]  everything that appears, and when
//   targets   [{ at(t) -> [x, y] or null, notes }]  things that move, such as one per stem
//   view      { x, y, w, h }  the part of the picture to compose in
//   home      [x, y, zoom] of the whole picture; left out, it is fitted around everything in grow
//   bars, duration, maxScale, pad
function planCamera({ grow, targets = [], view, bars, duration, home, top, maxScale = 2, pad = 40 }) {
  const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  const fit = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2,
    Math.log(Math.min(maxScale, view.w / (b[2] - b[0] + pad * 2), view.h / (b[3] - b[1] + pad * 2)))];
  grow = [...grow].sort((a, b) => a.t - b.t);
  const end = home ? [home[0], home[1], Math.log(home[2])] : fit(grow.map(e => e.box).reduce(union));
  // Highest drawable mark, including its radius. Background art can extend past it.
  top ??= grow.reduce((y,item)=>Math.min(y,item.box[1]),view.h/2);
  return { grow, targets, view, top, bars, duration, union, fit, end, zoom: Math.exp(end[2]), tracks: new Map() };
}

// Where the camera is at time t -> { x, y, zoom, turn }. Worked out for the whole song in advance and smoothed
// in both directions, so it starts to move just before it needs to and never overshoots.
function cameraAt(cam, settings, t, beats) {
  const { mode, target, closeness, speed = 0.5 } = settings, key = [mode, target, closeness, speed].join();
  if (!cam.tracks.has(key)) {
    if (cam.tracks.size > 6) cam.tracks.clear();
    cam.tracks.set(key, shoot(cam, settings));
  }
  // During the two ramps interpolate between fixed poses, including the
  // boundary's beat and roll. A new kick cannot interrupt the zoom.
  const lensTime=soloist ? (t<soloist.from ? Math.max(0,soloist.from-SOLO_LEAD) : Math.max(t,soloist.to)) : t;
  const track = cam.tracks.get(key), k = clamp(lensTime * 30, 0, track.length - 1), n = Math.floor(k), a = track[n], b = track[n + 1] || a;
  let [x, y, zoom] = [0, 1, 2].map(i => lerp(a[i], b[i], k - n));
  // Hold a single composition for the phrase. Never chase individual attacks.
  // A solo gets its own shot: the camera frames everything the soloist plays, closer than the shot it leaves, and
  // keeps pushing in slowly while the solo lasts. The other stems have stepped back, so the soloist fills the picture.
  const blend=soloist?.lens??0;
  let focus;
  if(blend){
    const {part,from,to}=soloist;
    const pose=track[clamp(Math.round((from+to)/2*30),0,track.length-1)];      // one fixed shot to compare with, so nothing jumps
    const points=[];
    for(const route of cam.targets.filter(r=>r.part===part))for(let j=0;j<15;j++){
      const point=route.at(lerp(from,to,(j+.5)/15));
      if(point)points.push(point);
    }
    if(points.length){
      const box=[0,1,0,1].map((i,k)=>(k<2?Math.min:Math.max)(...points.map(p=>p[i]))), pad=150;
      const fitted=cam.fit([box[0]-pad,box[1]-pad,box[2]+pad,box[3]+pad]);
      const [least,most]=mode==='whole'?[1.12,1.45]:mode==='close'?[1.08,1.35]:[1.3,1.9];
      const drift=Math.log(1+0.06*smoother((t-from)/Math.max(0.3,to-from)));      // a slow push while it plays
      focus=[fitted[0],fitted[1],clamp(fitted[2],pose[2]+Math.log(least),pose[2]+Math.log(most))+drift];
    }
  }

  const last = beats[countUntil(beats, lensTime, 't') - 1], since = last ? lensTime - last.t : Infinity;
  const kick = settings.punch * stays(lensTime) * (last?.size ?? 1) * Math.min(1, since / 0.03) * Math.exp(-since * 7);
  const swing = Math.PI * 2 * lensTime / (cam.duration / Math.max(1, Math.round(cam.duration / 7 * 4 ** (speed - 0.5))));     // whole swings per cycle: loops cleanly
  let turn=settings.sway*(mode==='director' ? .037:.07)*Math.sin(swing);
  let scale=Math.exp(zoom)*cam.view.fit*(1+(mode==='director' ? .06:.12)*kick);
  const room=cam.view.topRoom;
  const ceilingAt=(x,angle)=>cam.top-Math.abs(Math.sin(angle))*Math.max(x,cam.view.w-x);
  function fitPose(x,y,size,angle){
    const top=ceilingAt(x,angle);
    if((mode==='close'||mode==='grow'||mode==='follow')&&y>top)
      size=Math.min(size,(room+.64*cam.view.bottomRoom)/(y-top));
    return [x,Math.min(y,top+room/size),size];
  }
  [x,y,scale]=fitPose(x,y,scale,turn);
  if(focus){
    // Fit each endpoint first. Re-fitting the zoom mid-ramp can reverse its direction.
    const dest=fitPose(focus[0],focus[1],Math.exp(focus[2])*cam.view.fit,0);
    x=lerp(x,dest[0],blend);
    scale=lerp(scale,dest[2],blend);
    turn*=1-blend;
    y=Math.min(lerp(y,dest[1],blend),ceilingAt(x,turn)+room/scale);
  }
  // Some artwork grows above its planned mark during solos. Expose the
  // actual clearance in scene coordinates for that frame, including roll.
  const ceiling=y-room/scale+Math.abs(Math.sin(turn))*Math.max(x,cam.view.w-x);
  return {x,y,zoom:scale,turn,ceiling};
}

function shoot(cam, { mode, target, closeness, speed = 0.5 }) {
  const calm = 2 ** ((0.5 - speed) * 4);                          // how long the camera takes to get anywhere: 1 at 50%, four times as long at 0, a quarter at 100%
  const { grow, targets, duration, union, fit, end } = cam, count = Math.ceil(duration * 30) + 2, near = (closeness - 0.5) * 1.3;
  if(mode==='whole')return [end];
  if(mode==='director')return direct(cam,count,closeness,calm);
  let box = null, next = 0;
  const busiest = [...targets].sort((a, b) => !!a.still - !!b.still || b.notes.length - a.notes.length), moving = targets.filter(w => !w.still);
  const held = new Map();                                       // a target keeps its last place while it is silent
  const place = (who, t) => { const p = who.at(t) || held.get(who) || null; if (p) held.set(who, p); return p; };
  const shots = {
    grow: () => { const f = fit(box); return [f[0], f[1], Math.min(f[2], end[2] + 0.55 + near)]; },
    follow: t => {
      const seen = (moving.length ? moving : targets).map(w => place(w, t)).filter(Boolean);
      if (!seen.length) return shots.grow(t);
      const f = fit(seen.map(p => [p[0] - 130, p[1] - 130, p[0] + 130, p[1] + 130]).reduce(union));
      return [f[0], f[1], clamp(f[2], end[2], end[2] + .42 + Math.max(0,near*.45))];
    },
    close: (t, who) => {
      const p = who && place(who, t);
      return p ? [p[0], p[1], end[2] + .62 + near*.65] : shots.grow(t);
    },
  };
  const who = targets.find(w => String(w.part) === target) || busiest[0];
  const want = [];
  for (let i = 0; i < count; i++) {
    const t = Math.min(duration, i / 30);
    while (next < grow.length && (grow[next].t <= t + 0.3 || !box)) box = box ? union(box, grow[next].box) : grow[next].box, next++;
    want.push(shots[mode](t, who));
  }
  const track = [mode === 'close' ? 5 : 7, 5, 5].reduce((path, reach) => soften(path, Math.max(1, Math.round(reach * calm))), want), long = Math.min(1.2, duration * 0.25);
  return track.map((p, i) => { const k = easeInOut((i / 30 - duration + long) / long); return k ? p.map((v, n) => lerp(v, track[0][n], k)) : p; });      // and back to the first picture
}

// A musical push in and out, guided by the current chord rather than by a
// single note. Reserve the next attack before smoothing the camera path.
function direct(cam,count,closeness,calm){
  const {targets,view,end,duration,top,bars}=cam;
  const events=targets.flatMap(w=>w.notes.map(n=>({w,n}))).sort((a,b)=>a.n.start-b.n.start);
  const ahead=clamp(.24*Math.sqrt(calm),.17,.4),tail=.16;
  const active=new Set(),wanted=[],bounds=[];
  const base=Math.exp(end[2])*view.fit;
  const halfW=view.w/2-30,above=view.topRoom-17,below=view.bottomRoom-20;
  const length=barAt(bars,0).length;
  const cycles=Math.max(1,Math.round(duration/Math.max(2.4,length*2.35*Math.sqrt(calm))));
  let next=0;
  for(let i=0;i<count;i++){
    const t=i/30,phase=2*Math.PI*cycles*t/duration;
    while(next<events.length&&events[next].n.start<=t+ahead)active.add(events[next++]);
    let box=null,cx=0,cy=0,weight=0;
    for(const ev of active){
      const {w,n}=ev;
      if(n.end<t-tail){active.delete(ev);continue}
      const sample=clamp(t,n.start,n.end),p=w.position?.(n,sample)??w.at(sample);
      if(!p)continue;
      const [x,y]=p,limits=[x-59,y-74,x+59,y+77];
      box=box?cam.union(box,limits):limits;
      const strength=(w.still ? .55 : 1)*(.45+(n.vel??.7))*(.55+Math.exp(-Math.abs(t-n.start)*5));
      cx+=strength*x;cy+=strength*y;weight+=strength;
    }
    bounds.push(box);
    if(!box){wanted.push(end);continue}
    const wave=.5-.5*Math.cos(phase);
    const scale=1+(.09+.33*wave)*(.6+closeness*.92);
    const focusX=lerp((box[0]+box[2])*.5,cx/weight,.42)+Math.sin(phase)*46;
    const focusY=lerp((box[1]+box[3])*.5,cy/weight,.4)+28*Math.sin(phase*.5);
    wanted.push([lerp(end[0],focusX,.67),lerp(end[1],focusY,.67),end[2]+Math.log(scale)]);
  }
  // Prefer shifting the lens over snapping back to the wide shot.
  function contain([x,y,z],i){
    const b=bounds[i];if(!b)return [x,y,z];
    const y0=Math.min(top,b[1]);
    const size=Math.max(base,Math.min(Math.exp(z)*view.fit,2*halfW/(b[2]-b[0]),(above+below)/(b[3]-y0)));
    const fit=(n,lo,hi)=>lo>hi?(lo+hi)*.5:clamp(n,lo,hi);
    return [fit(x,b[2]-halfW/size,b[0]+halfW/size),fit(y,b[3]-below/size,y0+above/size),Math.log(size/view.fit)];
  }
  const span=clamp(Math.round(9*Math.sqrt(calm)),6,19);
  const framed=soften(soften(wanted,span),span).map(contain);
  // Widen in advance of a new edge so a chord change cannot cause a jump.
  const path=soften(soften(framed,6),4);
  return path.map((p,i)=>{
    const k=easeInOut(Math.min(i/30,duration-i/30)/Math.min(.83,duration*.3));
    return p.map((v,j)=>lerp(end[j],v,k));
  });
}
function soften(track, reach) {
  const sum = [0, 0, 0], n = track.length, at = i => track[clamp(i, 0, n - 1)];
  for (let i = -reach; i <= reach; i++) for (let k = 0; k < 3; k++) sum[k] += at(i)[k];
  return track.map((_, i) => {
    const out = sum.map(v => v / (reach * 2 + 1));
    for (let k = 0; k < 3; k++) sum[k] += at(i + reach + 1)[k] - at(i - reach)[k];
    return out;
  });
}

// What the beat punch lands on: the kicks if there are any, otherwise the four beats of each bar.
function beatsOf(midi) {
  const kicks = midi.notes.filter(n => n.drum && (n.pitch === 35 || n.pitch === 36));
  if (kicks.length > 3) return kicks.map(n => ({ t: n.start, size: n.vel }));
  const out = [], { phase, length } = barAt(midi.bars, 0);
  for (let t = -phase * length, guard = 0; t < midi.duration - 0.01 && guard < 20000; guard++) {
    const { length: bar } = barAt(midi.bars, t + 0.001);
    for (let b = 0; b < 4; b++) if (t + bar * b / 4 > -0.001) out.push({ t: t + bar * b / 4, size: b ? 0.6 : 1 });
    t += bar;
  }
  return out;
}
// ---------- solo moments ----------

// When every stem but one suddenly stops, the picture belongs to that one. `soloist` is set before every frame: null, or { part, from, to, k }
// with k from 0 to 1. Drums count as the part 'drums'.
let solos = true, soloist = null;
const SOLO_LEAD = 0.9, SOLO_TAIL = 0.8;                       // the camera sets off this long before a solo, and takes this long to come back after it
const smoother = k => { k = clamp(k, 0, 1); return k * k * k * (k * (6 * k - 15) + 10); };
const partOf = n => n.drum ? 'drums' : n.part;
const soloBook = new WeakMap();
// Every solo of a song: one stem alone for a beat or more, and at least two others playing within the bar before. Parts heard
// in a recording are guesses, so there it takes two beats.
function solosOf(midi) {
  if (midi.spectrum) return [];
  if (soloBook.has(midi)) return soloBook.get(midi);
  const out = [], beat = t => barAt(midi.bars, t).length / 4, parts = new Map();
  for (const n of midi.notes) {
    const b = beat(n.start), end = n.drum ? Math.max(n.end, n.start + b / 2) : n.end;
    (parts.get(partOf(n)) || parts.set(partOf(n), []).get(partOf(n))).push({ a: n.start, b: end, tail: Math.min(b * 0.12, (end - n.start) / 2) });
  }
  if (parts.size > 2) for (const [part, own] of parts) {
    const others = [...parts].filter(([p]) => p !== part), busy = others.flatMap(([, notes]) => notes).sort((x, y) => x.a - y.a);
    let from = 0;
    for (const { a: next, b: stop, tail } of [...busy, { a: midi.duration, b: midi.duration, tail: 0 }]) {
      const b = beat(from), mine = own.filter(n => n.a < next - 0.01 && n.b > from + b * 0.1), last = Math.max(0, ...mine.map(n => n.b));
      const to = Math.min(next, last, from + b * 8), long = to - from;
      if (long > b * (midi.heard ? 1.9 : 0.95) && long > 0.3 && Math.min(...mine.map(n => n.a)) < from + b * 0.5) {
        let sounds = 0, at = from;                                 // it really plays, with no long holes
        for (const n of mine) { const a = Math.max(at, n.a), e = Math.min(to, n.b); if (e > a) { sounds += e - a; at = e; } }
        if (sounds > long * 0.6 && others.filter(([, notes]) => notes.some(n => n.b > from - b * 4 && n.a < from - 0.01)).length > 1) out.push({ part, from: Math.max(from, ...mine.filter(n => n.a < from + b * 0.5).slice(-1).map(n => n.a)), to });
      }
      from = Math.max(from, stop - tail);
    }
  }
  soloBook.set(midi, out);
  return out;
}
function soloAt(midi, t) {
  // It looks ahead: complete on the very first beat of the solo, and everybody is back exactly when they play again
  // `k` is how far the other stems have stepped back; `lens` is the camera's own move, which starts earlier and eases more gently
  if (!solos || !midi) return null;
  let best = null;                                               // when one solo's way out meets the next one's way in, the stronger wins
  for (const s of solosOf(midi)) {
    if (t <= s.from - SOLO_LEAD || t >= s.to + SOLO_TAIL) continue;
    const k = t >= s.to ? 0 : Math.min(easeInOut((t - s.from + 0.32) / 0.32), easeInOut((s.to - t) / Math.min(.32,(s.to-s.from)*.45))) * stays(t);
    const lens = smoother(Math.min((t - s.from + SOLO_LEAD) / SOLO_LEAD, (s.to + SOLO_TAIL - t) / SOLO_TAIL)) * stays(t);
    if ((k > 0 || lens > 0) && (!best || lens > best.lens)) best = { ...s, k, lens };
  }
  return best;
}
const beside = part => soloist && part !== soloist.part ? 1 - 0.9 * soloist.k : 1;      // how visible a stem is right now
// Draws something, then lays the picture from before over it: faded as one piece, however many shapes it is made of.
let before;
function faded(g, amount, draw) {
  if (amount >= 1) return draw();
  const { width, height } = g.canvas;
  before ??= document.createElement('canvas');
  if (before.width !== width || before.height !== height) Object.assign(before, { width, height });
  const copy = before.getContext('2d'); copy.globalCompositeOperation = 'copy'; copy.drawImage(g.canvas, 0, 0);
  draw();
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.shadowColor = 'transparent'; g.globalAlpha = 1 - amount; g.drawImage(before, 0, 0); g.restore();
}
// Use this instead of a loop over the stems, or over anything that belongs to one (`line` or `part`): in a solo the others step back.
// `layered` keeps the order, for things that cover each other.
function spotlight(g, list, draw, { part = x => (x.line ?? x).part, layered = false } = {}) {
  if (!soloist?.k) return list.forEach(draw);
  if (layered) return list.forEach((x, i) => faded(g, beside(part(x)), () => draw(x, i)));
  const star = list.map(x => part(x) === soloist.part);
  if (star.includes(false)) faded(g, beside(null), () => list.forEach((x, i) => star[i] || draw(x, i)));
  list.forEach((x, i) => star[i] && draw(x, i));
}

// ---------- text ----------

function fitText(g, text, width) {
  if (g.measureText(text).width <= width) return text;
  while (text.length > 1 && g.measureText(text + '…').width > width) text = text.slice(0, -1);
  return text.trimEnd() + '…';
}

function wrapText(g, text, width, maxRows) {
  const rows = [''];
  for (const word of text.split(/\s+/)) {
    const tried = (rows[rows.length - 1] + ' ' + word).trim();
    if (g.measureText(tried).width <= width || !rows[rows.length - 1]) rows[rows.length - 1] = tried;
    else rows.push(word);
  }
  if (rows.length > maxRows) rows.splice(maxRows - 1, Infinity, rows.slice(maxRows - 1).join(' '));
  return rows.map(r => fitText(g, r, width));
}

// ---------- title block and note board, the same for every scene ----------

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// The frequency mode shows the spectrum with the same pictures: every stem is a band, every note the strongest frequency in it.
// `asHz` is its song data then, otherwise null; names become 63, 250, 4k.
let asHz = null;
const hzName = hz => hz >= 950 ? (hz < 1950 ? Math.round(hz / 100) / 10 : Math.round(hz / 1000)) + 'k' : String(hz < 100 ? Math.round(hz) : Math.round(hz / 10) * 10);
const noteName = n => asHz ? hzName(440 * 2 ** ((n.pitch - 69) / 12)) : NOTE_NAMES[n.pitch % 12];
const drumName = n => n.pitch < 37 ? 'Kick' : n.pitch < 41 ? 'Snare' : 'Hat';

// What one stem plays at each moment, and whether that is up or down from the moment before: [{ t, end, text, way }]
function boardOf(notes) {
  let before = null;
  return onsets(notes).map(group => {
    const set = [...new Map(group.map(n => [n.pitch, n])).values()].sort((a, b) => a.pitch - b.pitch);
    const centre = set.reduce((s, n) => s + n.pitch, 0) / set.length, way = before === null ? 0 : Math.sign(centre - before);
    before = centre;
    const from = set.length === 1 ? cameFrom(set[0]) : null;
    return { t: group[0].start, part: group[0].part, end: Math.max(...group.map(n => n.end)), from: from === null ? null : noteName({ pitch: from }), text: [...new Set(set.map(noteName))].slice(0, 4).join(' '), way };
  });
}
// The board entries of the voice and the drums, which show frequencies and hits instead of notes
const extraKeys = (midi, voice, drums, colors, color) => [...(voice ? [{ name: voice.name, color: colors[voice.tint], opens: voice.opens, voice }] : []),
  ...(drums.length ? [{ name: 'Drums', color, opens: drums[0].start, kit: drumKit(drums) }] : [])];

// How much room the block needs for this many stems
// Hiding the header never hides pitch names or changes note layout.
let bare = false;
const headerSize = count => { const rows = Math.max(1, Math.ceil(count / 3)); return { columns: Math.min(3, count), rows, height: SAFE.top + TEXT * (140 + rows * 84) }; };

// Where Shorts, Reels and TikTok put their own buttons and captions, on 1080 x 1920. All text stays inside, and the picture fits between
// the header and the captions. The numbers are for normal posts: tabs and icons at the top (seen covering 185 on a real TikTok post), 192 on the right (Shorts),
// 65 at the sides (Reels), 320 at the bottom (TikTok). TEXT is the size of everything written in the header.
const TEXT = 0.78, SAFE = { top: 250, right: 192, bottom: 320, left: 72 };

// The room for the picture. Themes lay themselves out at full size (w x view.h); the camera shrinks that by view.fit.
function viewOf(head, w, h) {
  const tall = h - (head.rows > 1 ? 440 : 345) - 120, room = h - SAFE.bottom - head.height;
  if(bare)return {x:0,y:(h-tall)/2,w,h:tall,fit:.89,topRoom:h/2-102,bottomRoom:h/2-102};
  return {x:0,y:head.height+(room-tall)/2,w,h:tall,fit:Math.min(1,room/tall),
    topRoom:room/2-40,bottomRoom:room/2+92};
}

// What can stand in front of a stem's name instead of the plain bar. All fill the same 12 x 74 with the stem's colour.
const MARKS = {
  station: (x, y, g, paper) => { g.fillRect(x + 3, y - 23, 6, 74); g.beginPath(); g.arc(x + 6, y - 9, 10, 0, 7); g.fill(); g.fillStyle = paper; g.beginPath(); g.arc(x + 6, y - 9, 5, 0, 7); g.fill(); },
  peak: (x, y, g) => { g.beginPath(); g.moveTo(x + 6, y - 23); g.lineTo(x + 15, y + 51); g.lineTo(x - 3, y + 51); g.closePath(); g.fill(); },
  block: (x, y, g) => g.fillRect(x, y - 23, 14, 74),
  stitches: (x, y, g) => { for (const k of [0, 1, 2]) { g.beginPath(); g.roundRect(x + 2, y - 23 + k * 27, 9, 20, 4.5); g.fill(); } },
  bubbles: (x, y, g) => { for (const [dx, dy, r] of [[5, 41, 10], [9, 14, 7.5], [4, -6, 5.5], [8, -20, 3.5]]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); } },
  marble: (x, y, g) => { g.beginPath(); g.roundRect(x + 4, y - 23, 5, 60, 2.5); g.fill(); g.beginPath(); g.arc(x + 6.5, y + 40, 11, 0, 7); g.fill(); },
};

// keys: [{ name, color, opens, and board, voice or kit }]. Draw it last: it fades out whatever passes underneath.
// A theme can have its own lettering: `type` replaces any of these fonts, the colour of the title, its `glow`, or the `mark` in front of a stem's name.
function drawHeader(g, w, f, { keys, columns, height: end, ink, quiet, paper, font, type }) {
  const T = { title: `700 68px ${font}`, credit: `500 36px ${font}`, side: `700 38px ${font}`, name: `500 28px ${font}`, note: `700 36px ${font}`, ink,
    mark: (x, y) => { g.beginPath(); g.roundRect(x, y - 23, 12, 74, 6); g.fill(); }, ...type };
  const M = SAFE.left / TEXT, R = SAFE.right / TEXT, W = w / TEXT, { title, credit, bpm, key } = f.info, right = [bpm && bpm + ' BPM', key].filter(Boolean);
  const corners = stamp('corners', 135, 240, c => { c.scale(135, 240); const f = c.createRadialGradient(0.5, 0.52, 0.36, 0.5, 0.52, 0.78); f.addColorStop(0, '#00000000'); f.addColorStop(1, '#00000096'); c.fillStyle = f; c.fillRect(0, 0, 1, 1); });
  g.globalAlpha = shine(paper) > 0.4 ? 0.18 : 0.85; g.drawImage(corners, 0, 0, w, 1920); g.globalAlpha = 1;      // the corners fall back
  if (soloist?.lens) { g.globalAlpha = soloist.lens * (shine(paper) > 0.4 ? 0.4 : 0.6); g.drawImage(corners, -w * 0.08, -150, w * 1.16, 2220); g.globalAlpha = 1; }      // and more so in a solo
  if (bare) return;
  const fade = g.createLinearGradient(0, end - 25, 0, end + 35);
  fade.addColorStop(0, paper); fade.addColorStop(1, paper + '00');
  g.fillStyle = fade; g.fillRect(0, 0, w, end + 35);
  g.save(); g.translate(0, SAFE.top - 85 * TEXT); g.scale(TEXT, TEXT);                         // the title starts right under what the apps cover

  g.fillStyle = ink; g.textBaseline = 'alphabetic'; g.textAlign = 'right';
  g.font = T.side;
  const side = Math.max(0, ...right.map(text => g.measureText(text).width));
  right.forEach((text, i) => g.fillText(text, W - R, 128 + i * 50));
  g.textAlign = 'left';
  g.font = T.title; g.fillStyle = T.ink;
  if (T.glow) { g.shadowColor = T.glow; g.shadowBlur = 26; }
  g.fillText(fitText(g, title, W - M - R - side - 40), M, 134); g.shadowBlur = 0;
  g.font = T.credit; g.fillStyle = quiet;
  g.fillText(fitText(g, credit, W - M - R - side - 40), M, 184);

  const wide = (W - M - R) / 3;
  keys.forEach((key, i) => {
    const x = M + (i % columns) * wide, y = 240 + Math.floor(i / columns) * 84, open = f.t >= key.opens;
    const dim = soloist ? lerp(1, beside(key.kit ? 'drums' : key.voice ? key.voice.part : key.board?.[0]?.part), 0.78) : 1;      // names never vanish completely
    g.globalAlpha = (open ? 1 : 0.3) * dim;
    g.fillStyle = key.color;
    T.mark(x, y, g, paper);
    g.fillStyle = quiet; g.font = T.name;
    g.fillText(fitText(g, key.name, wide - 46), x + 26, y);
    if (key.voice) {
      g.fillStyle = key.color;
      voiceBars(f, key.voice, 12).forEach((v, k) => { const tall = 7 + 43 * v; g.beginPath(); g.roundRect(x + 27 + k * 13, y + 33 - tall / 2, 8, tall, 4); g.fill(); });
    }
    if (key.kit) key.kit.forEach((d, k) => {                        // a pad each for kick, snare and hat
      const hit = struck(d.hits, f.t, 10), cx = x + 44 + k * 50, cy = y + 33, r = 17 * (1 + 0.3 * hit);
      g.fillStyle = mix(paper, key.color, 0.16 + hit * 1.6); g.beginPath(); g.roundRect(cx - r, cy - r, r * 2, r * 2, 9); g.fill();
      g.fillStyle = hit > 0.3 ? paper : ink; g.font = `700 22px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(d.name[0], cx, cy + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    });
    if (asHz && key.board?.length) {                             // how loud the band is right now
      const level = asHz.parts[key.board[0].part].energy(f.t) * stays(f.t);
      g.fillStyle = key.color;
      for (let k = 0; k < 12; k++) { g.globalAlpha = (level * 12 > k ? 1 : 0.18) * dim; g.beginPath(); g.roundRect(x + 27 + k * 13, y + 16, 9, 32, 3); g.fill(); }
      return;
    }
    const now = key.board && key.board[countUntil(key.board, f.t, 't') - 1];
    if (now) {
      const on = f.t < now.end;
      g.globalAlpha = (on ? 1 : 0.35) * dim;
      g.fillStyle = key.color;
      if (now.way) {                                            // up or down from the note before
        const u = -now.way, cx = x + 38, cy = y + 33;
        g.beginPath(); g.moveTo(cx - 12, cy - 9 * u); g.lineTo(cx + 12, cy - 9 * u); g.lineTo(cx, cy + 11 * u); g.closePath(); g.fill();
      }
      g.fillStyle = ink; g.font = T.note;
      let at = x + 62;
      if (now.from) {                                              // it slid in from there: F, an arrow, A#
        g.fillText(now.from, at, y + 45); at += g.measureText(now.from).width + 10;
        const u = -(now.way || 1), cy = y + 33;
        g.strokeStyle = key.color; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(at, cy - 9 * u); g.lineTo(at + 18, cy + 9 * u); g.moveTo(at + 5, cy + 10 * u); g.lineTo(at + 19, cy + 10 * u); g.lineTo(at + 19, cy - 4 * u); g.stroke();
        at += 31;
      }
      g.fillText(fitText(g, now.text, x + wide - 18 - at), at, y + 45);
    }
  });
  g.restore();
  g.globalAlpha = 1;
}

// Scenes (themes) add themselves here; the first one is the default.
const SCENES = [];