// Listens to a recording and writes down what it plays, sorted into Vocals, Melody, Harmony, Bass and Drums.
// The result has the same shape parseMidi returns, so every scene works with it; each part also has `energy(t)`, how loud
// it is at any moment. How it works:
//   1. The spectrum is explained as a sum of notes (non-negative matrix factorisation with a fixed sound for every key of
//      the piano, plus noise), which gives how strongly every pitch sounds in every moment, and from that the notes.
//   2. Short noisy bursts are drums. The line at the bottom is the bass. Notes that start together are harmony, and the line
//      that moves on its own is the melody, or vocals where its pitch slides and wavers the way only a voice does.
// There is no category for leftovers: an unclear note joins the part it is closest to, and a faint one is left out.

const HEARD = { Harmony: 0, Melody: 1, Bass: 2, Vocals: 3 };      // the parts, and which of a theme's colours each one has
const QUIET_VOICE = 0.008;                                        // a voice under this share of the sound is not followed
const LOOP_TEMPO = 0.6;                                         // how well (of the best) a tempo filling whole bars has to repeat
const LOWEST = 18, KEYS = 79, STEPS = 3;                            // pitches F#0 to C7, in thirds of a semitone

async function listen(audio, isStale = () => false) {
  // Mono, about 22 kHz
  const shrink = Math.max(1, Math.round(audio.sampleRate / 22050)), rate = audio.sampleRate / shrink;
  const channels = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
  const x = new Float32Array(Math.floor(audio.length / shrink));
  for (let i = 0; i < x.length; i++) {
    let s = 0;
    for (const ch of channels) for (let k = 0; k < shrink; k++) s += ch[i * shrink + k];
    x[i] = s / shrink / channels.length;
  }
  let breath = performance.now();
  const rest = async () => {                                       // keeps the page responsive; false means stop
    if (performance.now() - breath > 30) { await new Promise(r => setTimeout(r)); breath = performance.now(); }
    return !isStale();
  };

  // How fast each range rises, in steps of about 12 ms: for hits and for the beat
  const HOP = 256, SHORT = 1024, LONG = 4096, sec = HOP / rate, shortFft = makeFft(SHORT), frames = Math.max(1, Math.ceil((x.length - SHORT / 2) / HOP));
  const env = {}, spectra = [];
  for (const [k, [lo, hi]] of Object.entries({ kick: [30, 130], body: [150, 900], air: [4500, 10500], all: [30, 10500] }))
    env[k] = { a: Math.max(1, Math.round(lo * SHORT / rate)), b: Math.min(SHORT / 2 - 1, Math.round(hi * SHORT / rate)), flux: new Float32Array(frames), level: new Float32Array(frames) };
  let before = new Float32Array(SHORT / 2);
  for (let f = 0; f < frames; f++) {
    const mag = shortFft(x, f * HOP), loud = mag.map(m => Math.log1p(60 * m));
    for (const e of Object.values(env)) {
      let up = 0, sum = 0;
      for (let k = e.a; k <= e.b; k++) { up += Math.max(0, loud[k] - before[k]); sum += mag[k]; }
      e.flux[f] = up / (e.b - e.a + 1);
      e.level[f] = sum;
    }
    before = loud;
    spectra.push(mag);
    if (!await rest()) return null;
  }
  if (!(high(env.all.level) > 1e-5)) return null;
  const timeOf = f => f < 4 ? 0 : (f * HOP + SHORT * 0.4) / rate;

  const drums = findDrums(env, spectra, sec, rate / SHORT).map(d => ({ ...d, start: timeOf(d.f) }));
  const sound = await hearPitches(x, rate, rest, drums);
  if (!sound) return null;
  // The beat lives in the low end; hi-hats between the beats would pull it off
  const everything = high(env.all.flux) || 1, low = high(env.kick.flux) || 1, { chroma, opening } = sound;
  const beat = findBars(env.all.flux.map((v, i) => 0.4 * v / everything + env.kick.flux[i] / low), env.kick.flux, sec, audio.duration);

  // A song repeats its drum pattern: where most bars have a snare, a hit that passed for a hi-hat is that snare
  const slot = d => Math.round(barAt(beat.bars, d.start).phase * 16) % 16, snares = drums.filter(d => d.pitch === 38);
  if (snares.length >= 8) for (let i = 0; i < 16; i++) if (snares.filter(d => slot(d) === i).length > beat.bars.length * 0.4) for (const d of drums) if (d.pitch === 42 && slot(d) === i) d.pitch = 38;

  // A hit counts from where the sound begins to rise, and from the sixteenth note if it is nearly on it
  const hits = peaks(env.all.flux, sec, 0.12, 0.05).map(f => {
    let a = f;
    while (a > 0 && f - a < 7 && env.all.flux[a - 1] > env.all.flux[f] * 0.3) a--;
    const t = timeOf(a), { phase, length } = barAt(beat.bars, t), off = (phase * 16 - Math.round(phase * 16)) * length / 16;
    return Math.max(0, Math.abs(off) < 0.035 ? t - off : t);
  });
  const found = findNotes(sound, hits, audio.duration);
  const rises = peaks(env.all.flux, sec, 0.008, 0.12).map(timeOf), loudest = high(env.all.level), loudAt = t => env.all.level[clamp(Math.round(t / sec), 0, frames - 1)] / loudest;
  const sorted = keepMoving(sortNotes(found, sound, drums, singing(sound, hits)), sound, drums, rises, beat, loudAt, audio.duration), notes = [], parts = [];
  for (const name of ['Harmony', 'Melody', 'Bass', 'Vocals']) {
    const own = sorted.filter(n => n.role === name);
    if (!own.length) continue;
    const index = parts.length, loudest = high(own.map(n => n.loud)) || 1, level = new Float32Array(sound.frames);
    for (const n of own) {
      for (let f = n.a; f < n.b; f++) level[f] += name === 'Vocals' ? sound.voice.strong[f] : sound.keys[f * KEYS + n.pitch - LOWEST];
      notes.push({ pitch: n.pitch, vel: clamp(0.35 + 0.65 * n.loud / loudest, 0, 1), start: n.start, end: n.end, part: index, drum: false });
    }
    parts.push({ name, drum: false, index, tint: HEARD[name], energy: smoothLevel(level, high(level) || 1, sound.sec) });
  }
  if (drums.length) {
    for (const d of drums) notes.push({ pitch: d.pitch, vel: d.vel, start: d.start, end: d.start + 0.08, part: parts.length, drum: true });
    parts.push({ name: 'Drums', drum: true, index: parts.length });
  }
  if (!notes.length) return null;
  for (const n of notes) n.release = n.end = Math.min(n.end, audio.duration);
  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);

  return { notes, parts, ...beat, chroma, opening: opening.indexOf(Math.max(...opening)), duration: audio.duration, heard: true };
}

// ---------- drums ----------

// A drum is a burst that is noise rather than tones, or a thump in the lowest octave that falls in pitch. Either way it is
// over quickly and the same sound comes back. Anything less certain is not called a drum.
function findDrums(env, spectra, sec, hz) {
  const frames = spectra.length, at = s => Math.round(s / sec), out = [], mean = (f0, f1, k) => { let s = 0, n = 0; for (let f = Math.max(0, f0); f <= Math.min(frames - 1, f1); f++) { s += spectra[f][k]; n++; } return n ? s / n : 0; };
  const sum = (f, lo, hi) => { let s = 0; const m = spectra[clamp(f, 0, frames - 1)]; for (let k = Math.max(1, Math.round(lo / hz)); k * hz < hi; k++) s += m[k] || 0; return s; };
  const loudAll = high(env.all.level), loudLow = high(env.kick.level) || 1;
  const all = [...new Set([...peaks(env.air.flux, sec, 0.2, 0.06), ...peaks(env.kick.flux, sec, 0.25, 0.1)])].sort((a, b) => a - b).filter((f, i, l) => !i || f - l[i - 1] > 3);
  for (const f of all) {
    // How noisy the new sound is up there: noise lifts every frequency, a tone only a few, so compare the middle one to the mean
    let typical = 0, total = 0;
    for (let lo = 3500; lo < 9500; lo += 500) {
      const ups = [];
      for (let k = Math.round(lo / hz); k * hz < lo + 500; k++) ups.push(mean(f, f + 3, k) - mean(f - 4, f - 2, k));
      typical += Math.max(0, ups.sort((a, b) => a - b)[ups.length >> 1]); total += ups.reduce((s, v) => s + Math.max(0, v), 0) / ups.length;
    }
    const flat = typical / (total + 1e-9), rise = total * 6000 / hz, peak = Math.max(sum(f, 3500, 9500), sum(f + 2, 3500, 9500)), gone = 1 - sum(f + at(0.16), 3500, 9500) / (peak + 1e-9);
    const body = Math.max(0, sum(f + 2, 150, 900) - sum(f - 4, 150, 900));
    const lowPeak = Math.max(sum(f + 1, 30, 130), sum(f + 3, 30, 130)), lowGone = 1 - sum(f + at(0.24), 30, 130) / (lowPeak + 1e-9), lowUp = lowPeak - sum(f - 4, 30, 130);
    const centre = g => { const m = spectra[clamp(g, 0, frames - 1)]; let a = 0, b = 1e-9; for (let k = 1; k * hz < 260; k++) { a += k * m[k] ** 2; b += m[k] ** 2; } return a / b * hz; };
    out.push({ f, flat, lows: lowPeak / loudAll, rise: rise / loudAll, gone, body: body / loudAll, lowUp: lowUp / loudLow, lowGone, fall: centre(f) / centre(f + at(0.08)) });
  }
  const noisy = out.filter(d => d.flat > 0.45 && d.gone > 0.3 && d.rise > 0.03), top = high(noisy.map(d => d.rise)) || 1;
  let kicks = out.filter(d => d.lows > 0.08 && d.lowUp > 0.35 && d.lowGone > 0.5 && d.fall > 1.12 && (d.fall < 4 || d.flat > 0.45));
  if (kicks.length < 3 || !noisy.length && kicks.length < 4) kicks = [];
  else if (kicks.length >= 8) kicks = out.filter(d => kicks.includes(d) || d.lows > 0.08 && d.lowUp > 0.5 && d.fall > 1.12 && d.flat > 0.35);      // sure of the kick: it may also sit on a long bass note
  const burst = noisy.length > 3 ? noisy.filter(d => d.rise > top * 0.1) : [], usual = burst.map(d => d.rise).sort((a, b) => a - b)[burst.length >> 1];
  const snare = d => d.rise > usual * 2.2 || d.body > 0.12 && d.rise > top * 0.5 && !kicks.includes(d);
  return [...kicks.map(d => ({ f: d.f, pitch: 36, vel: clamp(d.lowUp, 0.4, 1) })),
    ...burst.map(d => ({ f: d.f, pitch: snare(d) ? 38 : 42, vel: clamp(d.rise / top, 0.3, 1) }))].sort((a, b) => a.f - b.f);
}

// ---------- pitches ----------

// How strongly every pitch sounds in every frame: { frames, sec, keys: [frame x KEYS], chroma, opening, voice }
async function hearPitches(x, rate, rest, drums = []) {
  const seconds = x.length / rate, N = 4096, hop = seconds < 90 ? 512 : 1024, hz = rate / N, sec = hop / rate, fft = makeFft(N), deep = makeFft(N * 2);
  const frames = Math.max(2, Math.ceil(x.length / hop)), bins = (12 * 8) * STEPS, bottom = LOWEST - 4, mags = [];
  const chroma = new Array(12).fill(0), opening = new Array(12).fill(0), freq = b => 440 * 2 ** ((bottom + b / STEPS - 69) / 12);
  const padded = new Float32Array(x.length + N * 2); padded.set(x, N);      // so a frame is centred on its moment, also at the ends

  const seen = new Float32Array(frames * bins);
  for (let f = 0; f < frames; f++) {
    const mag = fft(padded, f * hop + N / 2), low = deep(padded, f * hop);
    mags.push(mag);
    if (f % 4 === 0) { addChroma(chroma, mag, hz); if (f * sec < 0.4) addChroma(opening, mag, hz, 260); }
    for (let b = 0; b < bins; b++) {
      const at = freq(b), m = at < 260 ? low : mag, k = at / (at < 260 ? hz / 2 : hz), wide = k * (2 ** (0.5 / STEPS / 12) - 1);
      let v = 0;
      if (wide < 0.5) { const i = Math.floor(k); v = lerp(m[i], m[i + 1], k - i); }
      else for (let i = Math.round(k - wide); i <= k + wide; i++) v = Math.max(v, m[i] || 0);
      seen[f * bins + b] = v;
    }
    if (!await rest()) return null;
  }
  // Around a drum hit, take off what all the frequencies near each other share: that is its noise
  for (const f of new Set(drums.flatMap(d => { const a = Math.round((d.start - 0.07) / sec), b = Math.round((d.start + 0.15) / sec); return Array.from({ length: b - a + 1 }, (_, i) => a + i); }))) {
    if (f < 0 || f >= frames) continue;
    const row = seen.slice(f * bins, (f + 1) * bins);
    for (let b = (55 - bottom) * STEPS; b < bins; b++) { const near = row.slice(Math.max(0, b - 9), b + 10).sort(); seen[f * bins + b] = Math.max(0, row[b] - 1.6 * near[near.length >> 1]); }
  }
  // Even out the colour of the whole recording, so quiet high overtones count too
  const colour = new Float32Array(bins);
  for (let i = 0; i < seen.length; i++) colour[i % bins] += seen[i] / frames;
  const smooth = colour.map((_, b) => { let s = 0, n = 0; for (let k = Math.max(0, b - 18); k <= Math.min(bins - 1, b + 18); k++) { s += colour[k]; n++; } return s / n; }), most = Math.max(...smooth) || 1;
  for (let i = 0; i < seen.length; i++) seen[i] /= Math.sqrt(smooth[i % bins] / most + 1e-4) * most;

  // The sounds to explain it with: every key dull, medium and bright, and eight wide humps of noise
  const sounds = [];
  const shape = (amounts, base) => {
    const w = new Float32Array(bins);
    for (let b = 0; b < bins; b++) {
      const at = freq(b), res = at < 260 ? hz / 2 : hz, cell = Math.max(0, at * (2 ** (0.5 / STEPS / 12) - 1));
      amounts.forEach((a, h) => { const d = Math.max(0, Math.abs(at - base * (h + 1)) - cell) / res; if (d < 2) w[b] += a * (0.5 + 0.5 * Math.cos(Math.PI * d / 2)) ; });
      w[b] /= Math.sqrt(smooth[b] / most + 1e-4);
    }
    return w;
  };
  const add = (w, key) => { let size = 0; for (const v of w) size += v; const list = []; w.forEach((v, b) => { if (v > size * 1e-4) list.push(b); }); sounds.push({ key, size, at: Uint16Array.from(list), w: Float32Array.from(list, b => w[b] / size) }); };
  for (let key = 0; key < KEYS; key++) for (const slope of [2.4, 1.2, 0.5]) add(shape(Array.from({ length: 14 }, (_, h) => (h + 1) ** -slope), 440 * 2 ** ((LOWEST + key - 69) / 12)), key);
  for (let i = 0; i < 8; i++) add(Float32Array.from({ length: bins }, (_, b) => Math.max(0, 1 - Math.abs(b / bins * 7 - i)) + 1e-6), -1);

  const keys = new Float32Array(frames * KEYS), loud = new Float32Array(sounds.length), model = new Float32Array(bins), ratio = new Float32Array(bins);
  for (let f = 0; f < frames; f++) {
    const v = seen.subarray(f * bins, (f + 1) * bins), total = v.reduce((a, b) => a + b, 0);
    if (total < 1e-7) continue;
    if (f) for (let j = 0; j < loud.length; j++) loud[j] = 0.5 * loud[j] + total / sounds.length * 0.5; else loud.fill(total / sounds.length);
    for (let round = 0; round < 26; round++) {
      model.fill(1e-9);
      sounds.forEach((s, j) => { const a = loud[j]; if (a > total * 1e-6) for (let i = 0; i < s.at.length; i++) model[s.at[i]] += s.w[i] * a; });
      for (let b = 0; b < bins; b++) ratio[b] = v[b] / model[b];
      sounds.forEach((s, j) => { if (loud[j] <= total * 1e-6) { loud[j] = 0; return; } let r = 0; for (let i = 0; i < s.at.length; i++) r += s.w[i] * ratio[s.at[i]]; loud[j] *= r / (s.key < 0 ? 1.02 : 1.05); });
    }
    sounds.forEach((s, j) => { if (s.key >= 0) keys[f * KEYS + s.key] += loud[j]; });
    if (!await rest()) return null;
  }
  // A very low note has to be there itself, not only its overtones; otherwise it was the octave above
  for (let key = 0; LOWEST + key < 36; key++) {
    const b = (LOWEST + key - bottom) * STEPS, at = (f, i) => seen[f * bins + i] * Math.sqrt(smooth[i] / most + 1e-4);
    let own = 0, octave = 0;
    for (let f = 0; f < frames; f++) { const k = keys[f * KEYS + key], o = b + 12 * STEPS; if (k) { own += k * Math.max(at(f, b - 1), at(f, b), at(f, b + 1)); octave += k * Math.max(at(f, o - 1), at(f, o), at(f, o + 1)); } }
    if (own < 0.8 * octave) for (let f = 0; f < frames; f++) { keys[f * KEYS + key + 12] += keys[f * KEYS + key]; keys[f * KEYS + key] = 0; }
  }

  return { frames, sec, keys, chroma, opening, voice: followVoice(moving(mags, hz, sec), mags, hz, sec) };
}

// The spectrum without what stays on one frequency for about half a second: held chords go, a voice that moves stays
function moving(mags, hz, sec) {
  const step = Math.max(1, Math.round(0.075 / sec)), bins = Math.ceil(3900 / hz), seven = new Float32Array(7);
  return mags.map((mag, f) => Float32Array.from({ length: bins + 2 }, (_, k) => {
    for (let i = 0; i < 7; i++) {                                  // the middle one of seven moments
      const v = mags[clamp(f + (i - 3) * step, 0, mags.length - 1)][k];
      let j = i;
      for (; j > 0 && seven[j - 1] > v; j--) seven[j] = seven[j - 1];
      seven[j] = v;
    }
    return Math.max(0, mag[k] - 1.3 * seven[3]);
  }));
}

// Follows the leading pitch through the recording, between keys too: { pitch, strong, sung } per frame.
// `strong` is its share of everything that sounds, and `sung` is how much the pitch slides and wavers around that
// moment (0 to 1), the way a voice does and an instrument playing keys does not.
function followVoice(mags, whole, hz, sec) {
  const CELLS = 200, STEP = 0.2, from = 41, frames = mags.length, cost = new Float32Array(frames * CELLS), back = new Int16Array(frames * CELLS), score = new Float32Array(frames * CELLS);
  for (let f = 0; f < frames; f++) {
    const mag = mags[f], row = cost.subarray(f * CELLS, (f + 1) * CELLS);
    let top = 1e-9;
    for (let c = 0; c < CELLS; c++) {
      const base = 440 * 2 ** ((from + c * STEP - 69) / 12) / hz;
      let s = 0;
      for (let h = 1, w = 1; h <= 9 && h * base < 3800 / hz; h++, w *= 0.86) { const k = h * base, i = Math.floor(k); s += w * Math.sqrt(lerp(mag[i], mag[i + 1], k - i)); }
      row[c] = s; top = Math.max(top, s);
    }
    for (let c = 0; c < CELLS; c++) row[c] = (row[c] / top) ** 3;
  }
  for (let c = 0; c < CELLS; c++) score[c] = cost[c];
  for (let f = 1; f < frames; f++) {
    let lead = 0;
    for (let c = 1; c < CELLS; c++) if (score[(f - 1) * CELLS + c] > score[(f - 1) * CELLS + lead]) lead = c;
    for (let c = 0; c < CELLS; c++) {
      let best = score[(f - 1) * CELLS + lead] - 0.9, at = lead;      // a jump costs more than sliding there
      for (let d = -7; d <= 7; d++) { const p = c + d, v = p < 0 || p >= CELLS ? -1 : score[(f - 1) * CELLS + p] - Math.abs(d) * 0.035; if (v > best) best = v, at = p; }
      score[f * CELLS + c] = best + cost[f * CELLS + c]; back[f * CELLS + c] = at;
    }
  }
  const pitch = new Float32Array(frames), strong = new Float32Array(frames);
  let c = 0;
  for (let i = 1; i < CELLS; i++) if (score[(frames - 1) * CELLS + i] > score[(frames - 1) * CELLS + c]) c = i;
  for (let f = frames - 1; f >= 0; f--) {
    const a = cost[f * CELLS + Math.max(0, c - 1)], b = cost[f * CELLS + c], d = cost[f * CELLS + Math.min(CELLS - 1, c + 1)];
    pitch[f] = from + STEP * (c + clamp((a - d) / (2 * (a - 2 * b + d) || 1), -0.5, 0.5));
    const base = 440 * 2 ** ((pitch[f] - 69) / 12) / hz;
    for (let h = 1; h <= 6; h++) strong[f] += mags[f][Math.round(h * base)] || 0;
    c = back[f * CELLS + c];
  }
  const loud = high(whole.map(m => { let v = 0; for (let k = 1; k * hz < 3900; k++) v += m[k]; return v; })) || 1, near = Math.round(0.8 / sec), slide = new Float32Array(frames), sung = new Float32Array(frames), lag = Math.max(1, Math.round(0.045 / sec));
  for (let f = lag; f < frames; f++) { const d = Math.abs(pitch[f] - pitch[f - lag]); slide[f] = strong[f] < loud * QUIET_VOICE ? -1 : d > 0.12 && d < 1.8 ? 1 : 0; }
  for (let f = 0; f < frames; f++) { let s = 0, n = 0; for (let i = Math.max(0, f - near); i < Math.min(frames, f + near); i++) if (slide[i] >= 0) { s += slide[i]; n++; } sung[f] = n * sec > 0.25 ? s / n : 0; }
  return { pitch, strong: strong.map(v => v / loud), sung };
}

// Every stretch where a pitch is clearly sounding, split where it is struck again, starting exactly on a hit
function findNotes({ frames, sec, keys }, hits, duration) {
  // Whether a note counts is judged against what else sounds then; a heavy bass must not hide what plays above it
  const near = Math.round(1.5 / sec), range = from => {
    const strongest = new Float32Array(frames);
    for (let f = 0; f < frames; f++) for (let k = 0; k < KEYS; k++) strongest[f] = Math.max(strongest[f], keys[f * KEYS + k] * (k + LOWEST < from ? 0.3 : 1));
    return { top: high(strongest) || 1, around: strongest.map((_, f) => { let m = 0; for (let i = Math.max(0, f - near); i < Math.min(frames, f + near); i++) m = Math.max(m, strongest[i]); return m; }) };
  };
  const notes = [], whole = range(0), above = range(43), strikes = new Uint8Array(frames);
  for (const h of hits) strikes.fill(1, Math.max(0, Math.round(h / sec)), Math.round((h + 0.1) / sec) + 1);
  for (let k = 0; k < KEYS; k++) {
    const { top, around } = k + LOWEST < 43 ? whole : above;
    const v = f => f < 0 || f >= frames ? 0 : keys[f * KEYS + k];
    let from = -1, peak = 0;
    const close = to => {
      if (from >= 0 && (to - from) * sec > 0.05) {
        let a = from, start = Math.max(0, from * sec);
        const hit = hits.reduce((best, h) => Math.abs(h - start) < Math.abs(best - start) ? h : best, Infinity);
        if (Math.abs(hit - start) < 0.075) start = hit;
        let loud = 0;
        for (let f = a; f < to; f++) loud = Math.max(loud, v(f));
        notes.push({ pitch: LOWEST + k, a, b: to, start, end: Math.min(duration, to * sec), loud });
      }
      from = -1; peak = 0;
    };
    for (let f = 0; f < frames; f++) {
      const need = Math.max(0.16 * around[f], 0.012 * top), now = v(f);
      if (from < 0) { if (now > need) { from = f; while (from > 0 && v(from - 1) > need * 0.5 && v(from - 1) < v(from)) from--; peak = now; } continue; }
      peak = Math.max(peak, now);
      if (now < Math.max(need * 0.5, peak * 0.18)) { close(f); continue; }
      let dip = Infinity;                                          // struck again: up by half within 70 ms
      for (let i = 1; i <= Math.round(0.07 / sec); i++) dip = Math.min(dip, v(f - i));
      const struck = strikes[f] && now > dip * 1.22 && now > peak * 0.35;      // a smaller rise will do where the whole sound has a hit
      if (f - from > 0.1 / sec && (struck || now > dip * 1.6 && now > peak * 0.5) && v(f + 1) <= now * 1.05) { const g = f - Math.round(0.035 / sec); close(g); from = g; peak = now; }
    }
    close(frames);
  }
  notes.sort((a, b) => a.pitch - b.pitch || a.start - b.start);
  for (let i = notes.length - 1; i > 0; i--) {                     // a sliver just before a note is its beginning
    const [p, n] = [notes[i - 1], notes[i]];
    if (p.pitch === n.pitch && p.end - p.start < 0.13 && n.start - p.end < 0.09) notes.splice(i - 1, 2, { ...n, a: p.a, start: p.start, loud: Math.max(p.loud, n.loud) });
  }
  // An overtone heard as a note of its own: starts with a much louder note an octave (or more) below and stays under it
  const ghosts = n => notes.some(m => [12, 19, 24, 28, 31, 36].includes(n.pitch - m.pitch) && m.loud > n.loud * 2.2 && m.start < n.start + 0.06 && m.end > n.end - 0.12);
  return notes.filter(n => !ghosts(n)).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

// The voice as notes: each stretch where it stays around one key
function singing({ voice: { pitch, strong, sung }, sec, frames, keys }, hits) {
  const wide = Math.round(0.09 / sec), notes = [], sure = new Uint8Array(frames);
  for (let a = 0, b; a < frames; a = b + 1) {                      // a passage counts if it is clearly a voice somewhere
    for (b = a; b < frames && sung[b] > 0.34; b++);
    if (b > a && sung.subarray(a, b).some(v => v > 0.48)) sure.fill(1, a, b);
  }
  const on = f => sure[f] && strong[f] > QUIET_VOICE;
  const calm = pitch.map((_, f) => { const v = []; for (let i = Math.max(0, f - wide); i <= Math.min(frames - 1, f + wide); i++) if (on(i) && Math.abs(pitch[i] - pitch[f]) < 3) v.push(pitch[i]); return v.length ? v.sort((a, b) => a - b)[v.length >> 1] : pitch[f]; });
  let from = -1, key = 0;
  for (let f = 0; f <= frames; f++) {
    const here = f < frames && on(f);
    if (from >= 0 && (!here || Math.abs(calm[f] - key) > 0.75)) {
      if ((f - from) * sec > 0.07) notes.push({ pitch: key, a: from, b: f, start: from * sec, end: f * sec, loud: high(strong.slice(from, f)), role: 'Vocals' });
      from = -1;
    }
    if (here && from < 0) { from = f; key = Math.round(calm[f]); }
  }
  const usual = notes.map(n => n.pitch).sort((a, b) => a - b)[notes.length >> 1];
  for (let i = notes.length - 1; i >= 0; i--) if (Math.abs(notes[i].pitch - usual) > 11) notes.splice(i, 1);
  notes.forEach((n, i) => {                                        // a note held still is not tracked to its end, but its key goes on sounding
    const level = f => [-1, 0, 1].reduce((s, d) => s + (keys[f * KEYS + n.pitch + d - LOWEST] || 0), 0), stop = Math.min(notes[i + 1]?.a ?? frames, n.b + Math.round(2.5 / sec));
    let most = 0;
    for (let f = n.a; f < Math.min(stop, n.b + 4); f++) most = Math.max(most, level(f));
    while (n.b < stop && level(n.b) > most * 0.3) n.b++;
    n.end = n.b * sec;
  });
  for (let i = notes.length - 1; i > 0; i--) {                     // the same key again after the smallest gap is one note
    const [p, n] = [notes[i - 1], notes[i]];
    if (n.start - p.end < 0.09 && p.pitch === n.pitch) notes.splice(i - 1, 2, { ...p, b: n.b, end: n.end, loud: Math.max(p.loud, n.loud) });
  }
  for (const n of notes) { const hit = hits.reduce((best, h) => Math.abs(h - n.start) < Math.abs(best - n.start) ? h : best, Infinity); if (Math.abs(hit - n.start) < 0.06 && hit < n.end - 0.04) n.start = hit; }
  return notes.length > 2 && notes.reduce((s, n) => s + n.end - n.start, 0) > 0.6 ? notes : [];
}

// ---------- who plays what ----------

function sortNotes(notes, sound, drums, voice) {
  const total = list => list.reduce((s, n) => s + n.loud * (n.end - n.start), 0), middle = v => [...v].sort((a, b) => a - b)[v.length >> 1];
  const together = (a, b) => Math.min(a.end, b.end) - Math.max(a.start, b.start), drop = (list, bad) => list.filter(n => !bad(n));
  // Faint is judged against what sounds around it, so a quiet intro counts as much as a loud chorus
  const weight = n => n.pitch < 43 ? n.loud * 0.3 : n.loud, least = new Map();
  let from = 0;
  for (const n of notes) {
    let loudest = 0;
    while (notes[from].start < n.start - 2.5) from++;
    for (let i = from; i < notes.length && notes[i].start < n.start + 2.5; i++) loudest = Math.max(loudest, weight(notes[i]));
    least.set(n, loudest * 0.1);
  }
  notes = drop(notes, n => n.loud < least.get(n) * (n.pitch < 43 ? 2 : 1) || n.end - n.start < 0.05);
  // Two neighbouring keys at once are one sound between them; down low that is nearly always so
  notes = drop(notes, n => notes.some(m => Math.abs(m.pitch - n.pitch) === 1 && m.loud > n.loud * (n.pitch < 46 ? 1 : 1.8) && together(m, n) > (n.end - n.start) * 0.5));
  // A kick drum is not a bass note
  notes = drop(notes, n => n.pitch < 48 && n.end - n.start < 0.5 && notes.filter(m => m.pitch === n.pitch && m.end - m.start > 0.55).length < 2 && drums.some(d => d.pitch === 36 && n.start > d.start - 0.07 && n.start < d.start + 0.26));

  // What the voice explains, its overtones too, is not also an instrument
  const { pitch } = sound.voice, sings = new Uint8Array(sound.frames);
  for (const n of voice) sings.fill(1, n.a, n.b);
  notes = drop(notes, n => {
    let same = 0, beside = 0;
    for (let f = n.a; f < n.b; f++) if (sings[f]) { beside++; if ([-12, 0, 12, 19, 24, 28, 31, 34, 36].some(h => Math.abs(n.pitch - pitch[f] - h) < 1.3)) same++; }
    return same > (n.b - n.a) * 0.4 || beside > (n.b - n.a) * 0.7 && n.end - n.start < 0.2;
  });
  // Neither is the crack of a drum
  notes = drop(notes, n => n.end - n.start < 0.16 && n.loud < least.get(n) * 4 && drums.some(d => Math.abs(d.start - n.start) < 0.06) || drums.length && n.end - n.start < 0.1);
  if (drums.length && notes.length < 4) notes = [];               // only drums
  // Nor is the fifth that a heavy, distorted bass has in its sound
  notes = drop(notes, n => notes.some(m => m.pitch < 34 && n.pitch - m.pitch === 19 && together(m, n) > (n.end - n.start) * 0.7));

  // Bass: the lowest line, one note at a time, if it is low enough
  const under = n => notes.filter(m => m !== n && m.pitch < n.pitch && m.loud > n.loud * 0.4).reduce((s, m) => s + Math.max(0, together(m, n)), 0) / (n.end - n.start);
  const gap = n => notes.filter(m => m.pitch > n.pitch && Math.abs(m.start - n.start) < 0.05).reduce((s, m) => Math.min(s, m.pitch - n.pitch), 99), stack = n => notes.filter(m => Math.abs(m.start - n.start) < 0.05).length;
  let deep = notes.filter(n => n.pitch <= 52 && under(n) < 0.4);
  const roots = deep.filter(n => n.pitch > 43 && (gap(n) < 13 && stack(n) > 2 || n.end - n.start < 0.15));
  if (roots.length > deep.length * 0.6) deep = deep.filter(n => !roots.includes(n));      // the bottom of the chords, not a bass
  const line = deep.length ? middle(deep.map(n => n.pitch)) : 0;
  for (const n of deep) if (n.pitch <= Math.max(line + 7, 43)) n.role = 'Bass';
  notes = drop(notes, n => !n.role && n.pitch < 40);             // a rumble next to the bass

  // Chords start together; a melody moves on its own, above them
  const upper = notes.filter(n => !n.role), groups = onsets(upper, 0.05), size = new Map();
  for (const g of groups) for (const n of g) size.set(n, new Set(g.map(m => m.pitch % 12)).size);
  const chords = upper.filter(n => size.get(n) >= 3), alone = upper.filter(n => size.get(n) === 1);
  const above = n => upper.filter(m => m !== n && m.pitch > n.pitch && m.loud > n.loud * 0.35).reduce((s, m) => s + Math.max(0, together(m, n)), 0) / (n.end - n.start);
  const low = chords.length ? middle(chords.map(n => n.pitch)) : middle(upper.map(n => n.pitch)) - 12;
  const top = alone.filter(n => above(n) < 0.5), lofty = top.length ? middle(top.map(n => n.pitch)) : 0;
  const tune = top.length >= 3 && total(top) > total(upper) * 0.08 && top.length > onsets(chords, 0.05).length * 1.5;
  for (const n of upper) {
    const near = clamp((Math.abs(n.pitch - low) - Math.abs(n.pitch - lofty)) / 6, -1.5, 1.5);
    n.role = tune && n.pitch > lofty - 15 && near + (above(n) < 0.5 ? 0.7 : -0.7) + (size.get(n) === 1 ? 0.5 : size.get(n) === 2 ? 0 : -0.5) > 0.2 ? 'Melody' : 'Harmony';
  }

  // One line at a time for melody and bass: of two at once the louder one leads, and a note ends where the next begins
  for (const role of ['Melody', 'Bass']) {
    const own = notes.filter(n => n.role === role);
    for (const g of onsets(own, 0.06)) if (g.length > 1) {
      const lead = g.reduce((a, b) => a.loud * (1 + (role === 'Bass' ? -1 : 1) * (a.pitch - b.pitch) * 0.02) >= b.loud ? a : b);
      for (const n of g) if (n !== lead) n.role = role === 'Melody' && Math.abs(lead.pitch - n.pitch) > 2 && (lead.pitch - n.pitch) % 12 && n.loud > lead.loud * 0.4 ? 'Harmony' : 'none';
    }
    const left = own.filter(n => n.role === role);
    left.forEach((n, i) => { const next = left[i + 1]; if (next && next.start < n.end) n.end = Math.max(n.start + 0.05, next.start); });
  }
  notes = drop(notes, n => n.role === 'none');

  notes = [...notes, ...voice].sort((a, b) => a.start - b.start);

  // A part needs a few notes to be a part; otherwise they join the closest one there is
  const nearest = { Vocals: ['Melody', 'Harmony', 'Bass'], Melody: ['Vocals', 'Harmony', 'Bass'], Harmony: ['Melody', 'Vocals', 'Bass'], Bass: ['Harmony', 'Melody', 'Vocals'] };
  for (const role of Object.keys(nearest)) {
    const own = notes.filter(n => n.role === role), host = nearest[role].find(r => notes.some(n => n.role === r));
    if (own.length && host && (own.length < 3 || role !== 'Vocals' && total(own) < total(notes.filter(n => n.role !== 'Vocals')) * 0.04)) for (const n of own) n.role = host;
  }
  // A key that a part hardly ever plays is a passing noise or a slip
  for (const role of Object.keys(nearest)) {
    const own = notes.filter(n => n.role === role), all = total(own);
    if (own.length > 40) for (const pitch of new Set(own.map(n => n.pitch))) { const same = own.filter(n => n.pitch === pitch); if (total(same) < all * 0.02) for (const n of same) n.role = 'none'; }
  }
  return drop(notes, n => n.role === 'none');
}

// The picture must not stand still while something sounds. Where no part has anything new for a while, what is heard
// there is struck again: on the next rise in the sound, or on the beat if it only swells.
function keepMoving(notes, { frames, sec, keys }, drums, rises, { bpm, bars }, loudAt, duration) {
  const beat = clamp(60 / bpm, 0.4, 0.75), starts = notes.map(n => n.start).sort((a, b) => a - b), own = new Map();
  const used = [...new Set(notes.filter(n => n.role !== 'Vocals').map(n => n.role + ':' + n.pitch))].map(id => ({ role: id.split(':')[0], pitch: +id.split(':')[1] }));
  const level = (pitch, f) => { let v = 0; for (let i = f; i < Math.min(frames, f + Math.ceil(0.12 / sec)); i++) v = Math.max(v, keys[i * KEYS + pitch - LOWEST]); return v; };
  const strike = (t, until) => {
    const f = clamp(Math.round(t / sec), 0, frames - 1), held = notes.filter(n => n.role !== 'Vocals' && n.start < t - 0.1 && n.end > t + 0.1);
    if (held.length) {                                             // still sounding: hit the loudest one again, with its chord
      const lead = held.reduce((a, b) => level(a.pitch, f) >= level(b.pitch, f) ? a : b);
      for (const n of held) if (n.role === lead.role) { notes.push({ ...n, start: t, a: f }); n.end = t; n.b = f; }
      return;
    }
    const best = used.reduce((a, b) => level(a.pitch, f) >= level(b.pitch, f) ? a : b, used[0]);
    if (best && level(best.pitch, f) > 0) { const end = Math.min(until, t + beat); notes.push({ ...best, start: t, end, a: f, b: Math.max(f + 1, Math.round(end / sec)), loud: level(best.pitch, f) }); }
  };
  let last = -beat;
  for (const next of [...starts, duration]) {
    for (;;) {
      const busy = drums.some(d => d.pitch < 42 && d.start > last && d.start < next), most = beat * (busy ? 2.2 : 1.3);
      if (next - last < most) break;
      const within = r => r > last + Math.min(0.3, beat * 0.6) && r < Math.min(next - 0.15, last + most), { phase, length } = barAt(bars, Math.max(0, last + beat * 0.6));
      const t = rises.find(within) ?? Math.max(0, last + beat * 0.6) + (Math.ceil(phase * 4 - 0.01) / 4 - phase) * length;
      if (t > next - 0.12 || t > duration - 0.15) break;
      if (loudAt(t + 0.05) > 0.015) strike(Math.max(0, t), next);
      last = Math.max(t, last + 0.1);
    }
    last = next;
  }
  return notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

// The level that only the loudest few percent exceed
function high(v) {
  return Float32Array.from(v).sort()[Math.floor(v.length * 0.97)];
}

// Quick to rise, slow to fall, 0..1
function smoothLevel(level, loudest, sec) {
  const out = new Float32Array(level.length), fall = Math.exp(-sec / 0.16);
  let v = 0;
  for (let i = 0; i < level.length; i++) out[i] = v = Math.max(Math.min(1, level[i] / loudest), v * fall);
  return t => out[clamp(Math.round(t / sec), 0, out.length - 1)];
}

function peaks(flux, sec, least, gap) {
  const around = Math.round(0.35 / sec), apart = Math.round(gap / sec), floor = high(flux) * least, out = [];
  const total = new Float64Array(flux.length + 1);
  for (let i = 0; i < flux.length; i++) total[i + 1] = total[i] + flux[i];
  for (let i = 0; i < flux.length; i++) {
    const a = Math.max(0, i - around), b = Math.min(flux.length, i + around);
    if (flux[i] < floor || flux[i] < (total[b] - total[a]) / (b - a) * 1.5) continue;
    let top = true;
    for (let k = Math.max(0, i - 4); k <= Math.min(flux.length - 1, i + 4) && top; k++) top = flux[k] < flux[i] || k === i || (flux[k] === flux[i] && k > i);
    if (top && (!out.length || i - out[out.length - 1] >= apart)) out.push(i);
  }
  return out;
}

function addChroma(chroma, mag, hz, top = 1800) {
  for (let k = Math.ceil(60 / hz); k * hz < top; k++) {
    if (mag[k] <= mag[k - 1] || mag[k] < mag[k + 1]) continue;
    const [a, b, c] = [mag[k - 1], mag[k], mag[k + 1]].map(m => Math.log(m + 1e-9));
    const f = (k + (a - c) / (2 * (a - 2 * b + c) || 1)) * hz, pitch = Math.round(69 + 12 * Math.log2(f / 440));
    chroma[(pitch % 12 + 12) % 12] += mag[k];
  }
}

// Tempo from how the rises repeat, then bars. A loop is nearly always a whole number of bars, so if the length
// agrees with the tempo to within a few percent the length decides, which makes it exact.
function findBars(flux, kick, sec, duration) {
  const mean = flux.reduce((s, v) => s + v, 0) / flux.length, v = flux.map(f => Math.max(0, f - mean));
  const repeats = lag => {
    let s = 0;
    for (let i = lag; i < v.length; i++) s += v[i] * (v[i - lag] + 0.5 * (v[i - 2 * lag] || 0));
    return s * Math.exp(-0.5 * (Math.log2(lag * sec / 0.47) / 0.7) ** 2);           // most music sits around 90 to 170 bpm
  };
  let period = 0.5 / sec, best = -1;
  for (let lag = Math.round(0.3 / sec); lag <= Math.round(1 / sec) && lag < v.length; lag++) {
    const s = repeats(lag);
    if (s > best) best = s, period = lag;
  }
  const whole = beats => ({ bpm: 60 * beats / duration, bars: Array.from({ length: beats / 4 + 1 }, (_, i) => i * 4 * duration / beats) });
  const inBars = Math.round(duration / (period * sec) / 4) * 4;
  if (inBars >= 4 && inBars <= 256 && Math.abs(duration / inBars / (period * sec) - 1) < 0.04) return whole(inBars);
  // A loop whose length is no whole number of bars at that tempo has probably been heard by a rhythm across the beat,
  // such as dotted notes: then the strongest tempo that does fill whole bars wins if it repeats nearly as well.
  if (duration <= 40) {
    let fit = 0, most = -1;
    for (let beats = 4; beats <= 256; beats += 4) {
      const lag = duration / beats / sec;
      if (lag < 0.3 / sec || lag > 1 / sec) continue;
      const s = Math.max(repeats(Math.floor(lag)), repeats(Math.ceil(lag)));
      if (s > most) most = s, fit = beats;
    }
    if (fit && most >= best * LOOP_TEMPO) return whole(fit);
  }

  // Otherwise follow the beat through the recording
  const size = high(v) || 1, score = new Float32Array(v.length), from = new Int32Array(v.length).fill(-1);
  for (let i = 0; i < v.length; i++) {
    let top = 0;
    for (let j = i - Math.round(period * 1.5); j <= i - Math.round(period * 0.6); j++) {
      if (j < 0) continue;
      const s = score[j] - 12 * Math.log((i - j) / period) ** 2;
      if (s > top) top = s, from[i] = j;
    }
    score[i] = Math.min(1, v[i] / size) + top;
  }
  let at = v.length - 1;
  for (let i = Math.max(0, Math.round(v.length - period)); i < v.length; i++) if (score[i] > score[at]) at = i;
  const beats = [];
  for (; at >= 0; at = from[at]) beats.unshift(at);
  while (beats[0] - period > 0) beats.unshift(Math.round(beats[0] - period));
  const strength = [0, 1, 2, 3].map(o => beats.reduce((s, b, i) => i % 4 === o ? s + (kick[b] || 0) : s, 0));
  const first = strength.indexOf(Math.max(...strength)), steps = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b);
  return { bpm: 60 / ((steps[steps.length >> 1] || period) * sec), bars: beats.filter((_, i) => i % 4 === first).map(b => b * sec) };
}

// Windowed FFT: (samples, start) -> magnitudes of the lower half
function makeFft(n) {
  const re = new Float64Array(n), im = new Float64Array(n), transform = makeTransform(n);
  const win = new Float64Array(n).map((_, i) => (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)) * 2 / n);
  return (x, start) => {
    for (let i = 0; i < n; i++) { re[i] = (x[start + i] || 0) * win[i]; im[i] = 0; }
    transform(re, im);
    const mag = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
    return mag;
  };
}

// ---------- the frequency mode ----------

// The spectrum of any sound, written down like a song so every theme can show it: six bands from sub to highs are the stems,
// each with energy(t). A note is a moment where its band rises or its strongest frequency changes.
const BANDS = [['Sub', 28, 65], ['Bass', 65, 160], ['Low mids', 160, 450], ['Mids', 450, 1300], ['High mids', 1300, 4000], ['Highs', 4000, 13000]];
// Time-indexed envelopes. Analyse once per mix, change the response without another FFT.
const response = { sensitivity: 1, attack: 12, decay: 190, smoothing: 35 };
function analyseMix(audio) {
  const N=2048, dt=.016, frames=Math.ceil(audio.duration/dt)+1, binCount=8;
  const cells=BANDS.flatMap(([,a,b])=>Array.from({length:binCount},(_,i)=>({
    lo:a*(b/a)**(i/binCount), hi:a*(b/a)**((i+1)/binCount), data:new Float32Array(frames)
  })));
  const fft=makeFft(N);
  // Keep the stronger channel in each bin, so wide stereo sounds survive phase cancellation.
  for(let ch=0;ch<Math.min(2,audio.numberOfChannels);ch++){
    const input=audio.getChannelData(ch);
    for(const scale of [8,1]){
      const rate=audio.sampleRate/scale,x=new Float32Array(Math.ceil(input.length/scale)+N*2);
      for(let i=0;i<input.length;i++) x[N+Math.floor(i/scale)]+=input[i]/scale;
      const bins=cells.slice(scale===8?0:16,scale===8?16:cells.length).map(c=>{
        const a=Math.max(1,Math.round(c.lo*N/rate));
        return {a,b:Math.min(N/2,Math.max(a+1,Math.round(c.hi*N/rate))),data:c.data};
      });
      for(let j=0;j<frames;j++){
        const mag=fft(x,Math.round(j*dt*rate)+N/2);
        for(const {a,b,data} of bins){
          let sum=0,peak=0;
          for(let k=a;k<b;k++){const v=mag[k];sum+=v*v;peak=Math.max(peak,v)}
          data[j]=Math.max(data[j],.55*peak+.45*Math.sqrt(sum/Math.max(1,b-a)));
        }
      }
    }
  }
  return {cells,dt,frames,binCount};
}
function spectrumOf(audio,{bars,duration},raw=analyseMix(audio)){
  const {cells,dt,frames,binCount}=raw,parts=[],notes=[],bands=[];
  const smooth=ms=>1-Math.exp(-1000*dt/Math.max(ms,1));
  const read=(a,t)=>{const u=clamp(t/dt,0,frames-1),i=Math.floor(u);return lerp(a[i],a[Math.min(i+1,frames-1)],u-i)};
  const groups=BANDS.map((_,b)=>{
    const rows=cells.slice(b*binCount,(b+1)*binCount);
    const power=Float32Array.from({length:frames},(_,j)=>Math.sqrt(rows.reduce((s,c)=>s+c.data[j]**2,0)/binCount));
    return {rows,power,peak:Math.max(high(power),power.reduce((a,b)=>Math.max(a,b),0)*.20)};
  });
  const global=Math.max(1e-8,...groups.map(g=>g.peak));
  groups.forEach(({rows,power,peak},b)=>{
    const env=new Float32Array(frames),hit=new Float32Array(frames),focus=new Float32Array(frames);
    const energy=t=>read(env,t),impact=t=>read(hit,t);
    bands.push({energy,impact,focus:t=>read(focus,t)});
    if(peak<global*.0008)return;
    const floor=global*.00035,ref=Math.max(peak,global*.012);
    const attack=smooth(response.attack),release=smooth(response.decay),follow=smooth(response.smoothing);
    let local=0,level=0,base=0,last=-1,cell=-1,n=null,centre=3.5;
    const index=parts.length,name=BANDS[b][0];
    const end=t=>{if(n){n.release=n.end=Math.min(duration,t);notes.push(n);n=null}};
    for(let i=0;i<frames;i++){
      const t=i*dt,v=power[i],prev=power[Math.max(0,i-2)];
      local=Math.max(local*.988,v);
      const norm=ref*.38+local*.62;
      const target=clamp(Math.log1p(5*Math.max(0,v-floor)*response.sensitivity/norm)/1.8,0,1);
      const onset=clamp((v-prev)*2.8/norm,0,1);
      level+=(target-level)*(target>level?attack:release);
      base+=(level-base)*follow;
      env[i]=.65*base+.35*level;
      hit[i]=Math.max(onset,(hit[i-1]||0)*.82);
      let mass=0,moment=0;
      rows.forEach((c,j)=>{const e=c.data[i]**2;mass+=e;moment+=j*e});
      if(mass)centre+=(moment/mass-centre)*follow;
      focus[i]=centre/7;
      const pos=focus[i]*4;
      if(target<.075&&env[i]<.18){end(t);continue}
      const age=t-last;
      if(target>.10&&t<duration-.035&&(!n||age>.145&&onset>.32||age>.26&&Math.abs(pos-cell)>.78||age>.62&&onset>.09)){
        end(t);cell=Math.round(pos);last=t;
        const [,lo,hi]=BANDS[b],hz=lo*(hi/lo)**((cell+.5)/5);
        n={start:t,part:index,pitch:Math.round(69+12*Math.log2(hz/440)),vel:target,cell,drum:false};
      }
      if(n)n.vel=Math.max(n.vel,target);
    }
    end(duration);
    if(notes.at(-1)?.part===index)parts.push({name,drum:false,index,tint:b,energy,impact});
  });
  const at=t=>bands.map(b=>({level:b.energy(t),hit:b.impact(t),centre:b.focus(t)}));
  notes.sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
  for(const n of notes)n.force=clamp((n.vel-.65)/.35,-1,1);
  return {notes,parts,at,bands,bars,duration,spectrum:true,longest:notes.reduce((m,n)=>Math.max(m,n.end-n.start),0)};
}
