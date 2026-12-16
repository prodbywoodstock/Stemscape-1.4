// Getting a song ready: cutting empty ends, dropping empty stems, guessing stem names, and playing MIDI without audio.

// ---------- cut empty space ----------

// Returns { midi, audio, duration }. The cycle starts at the first sound and ends at the last one.
// If that is within a beat of a bar line it uses the bar line, so a loop stays in time.
function cutSilence(midi, audio) {
  const heard = audio && soundingPart(audio);
  let midiCut = 0, audioCut = heard ? heard.from : 0, end;
  if (midi) {
    const first = midi.notes.reduce((m, n) => Math.min(m, n.start), Infinity);
    if (!heard) midiCut = snapBack(midi.bars, first);
    else if (Math.abs(first - heard.from) < 0.12) midiCut = audioCut = snapBack(midi.bars, Math.min(first, heard.from));  // same timeline
    else midiCut = first;                                           // one has a longer lead-in: line up the first sounds
    end = snapOn(midi.bars, heard ? heard.to - audioCut + midiCut : midi.notes.reduce((m, n) => Math.max(m, n.release), 0)) - midiCut;
  } else end = heard.to - audioCut;

  if (midi) {
    const notes = midi.notes.map(n => ({ ...n, start: Math.max(0, n.start - midiCut), end: Math.min(end, n.end - midiCut), release: Math.min(end, n.release - midiCut) }))
      .filter(n => n.start < end - 0.01);
    midi = { ...midi, notes, bars: midi.bars.map(b => b - midiCut), duration: end };
  }
  return { midi: midi && dropEmptyStems(midi), audio: audio && cutAudio(audio, audioCut, end), duration: end };
}

function beatBefore(bars, t) {
  const { phase, length } = barAt(bars, t);
  return { start: t - phase * length, length, beat: length / 4 + 1e-3 };
}
function snapBack(bars, t) {
  const b = beatBefore(bars, t + 1e-4);
  return Math.max(0, Math.min(t, t - b.start <= b.beat ? b.start : t));
}
function snapOn(bars, t) {
  const b = beatBefore(bars, t - 0.02), next = b.start + b.length;
  return next - t <= b.beat ? next : t;
}

// Where the sound is, ignoring anything 60 dB below the loudest moment. Gaps under 30 ms are left alone.
function soundingPart(audio) {
  const channels = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
  let peak = 0;
  for (const d of channels) for (const v of d) if (v > peak) peak = v; else if (-v > peak) peak = -v;
  const loud = i => channels.some(d => Math.abs(d[i]) > peak * 0.001);
  let a = 0, b = audio.length - 1;
  while (a < b && !loud(a)) a++;
  while (b > a && !loud(b)) b--;
  const from = a / audio.sampleRate, to = (b + 1) / audio.sampleRate;
  return { from: from > 0.03 ? from : 0, to: audio.duration - to > 0.03 ? to : audio.duration };
}

function cutAudio(audio, from, duration) {
  const rate = audio.sampleRate, out = new AudioBuffer({ length: Math.max(1, Math.round(duration * rate)), numberOfChannels: audio.numberOfChannels, sampleRate: rate });
  const at = Math.round(from * rate);
  for (let c = 0; c < audio.numberOfChannels; c++) out.copyToChannel(audio.getChannelData(c).subarray(at, at + out.length), c);
  return out;
}

function dropEmptyStems(midi) {
  const used = midi.parts.map((_, i) => midi.notes.some(n => n.part === i)), index = used.map((u, i) => u ? used.slice(0, i).filter(Boolean).length : -1);
  return { ...midi, parts: midi.parts.filter((_, i) => used[i]).map((p, i) => ({ ...p, index: i })), notes: midi.notes.map(n => ({ ...n, part: index[n.part] })) };
}

// ---------- key ----------

const keyName = (root, minor) => NOTE_NAMES[(root % 12 + 12) % 12] + (minor ? ' minor' : ' major');

// How much of each note there is, compared with what every major and minor key typically uses (Krumhansl).
// Notes outside a key count against it. A major key and its relative minor share all their notes, so the bass
// note the song opens on gets a say: loops nearly always start at home.
function predictKey(midi) {
  const first = onsets(midi.notes.filter(n => !n.drum))[0] || [], opening = midi.opening ?? (first.length ? Math.min(...first.map(n => n.pitch)) % 12 : -1);
  const weight = midi.chroma ? [...midi.chroma] : new Array(12).fill(0);
  if (!midi.chroma) for (const group of onsets(midi.notes.filter(n => !n.drum)))
    group.forEach(n => { weight[n.pitch % 12] += (n.end - n.start) * (n.pitch === Math.min(...group.map(x => x.pitch)) ? 1.5 : 1); });   // bass notes say more
  const PROFILE = [[6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]];
  const centred = v => { const m = v.reduce((a, b) => a + b, 0) / 12, c = v.map(x => x - m), size = Math.hypot(...c) || 1; return c.map(x => x / size); };
  const heard = centred(weight), floor = Math.min(...weight), total = weight.reduce((s, v) => s + v - floor, 0) || 1;
  const SCALE = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10, 11]];
  let best = { fit: 0.2, name: '' };                               // too unclear to say: leave it blank
  for (let root = 0; root < 12; root++) PROFILE.map(centred).forEach((p, minor) => {
    const outside = weight.reduce((s, v, i) => SCALE[minor].includes((i - root + 12) % 12) ? s : s + v - floor, 0) / total;
    const fit = p.reduce((s, v, i) => s + v * heard[(i + root) % 12], 0) - outside * 2 + (root === opening ? 0.2 : 0);
    if (fit > best.fit) best = { fit, name: keyName(root, minor) };
  });
  return best.name;
}

// ---------- what is each stem? ----------

const STEM_WORDS = [
  [/vocal|\bvox\b|singer|acap|^voice$/i, 'Vocals'], [/kick|\bbd\b/i, 'Kick'], [/snare|clap|\brim/i, 'Snare'], [/\bhats?\b|hi-?hat|\bhh\b|cymbal|\bride\b|crash/i, 'Hats'], [/drum|perc|\bkit\b/i, 'Drums'],
  [/808|\bsub\b|bass/i, 'Bass'], [/\bpads?\b|string|choir|atmos/i, 'Pad'], [/\barp/i, 'Arp'], [/pluck/i, 'Pluck'], [/lead|melod/i, 'Lead'],
  [/chord|\bstab/i, 'Chords'], [/piano|\bkeys?\b|rhodes|organ|wurli/i, 'Keys'], [/guitar|\bgtr\b/i, 'Guitar'], [/brass|horn|trumpet|\bsax/i, 'Brass'],
  [/\bbells?\b|\bmallet/i, 'Bells'], [/\bfx\b|riser|sweep|impact/i, 'FX'], [/synth/i, 'Synth'],
];
// General MIDI instrument families, eight programs each
const GM_FAMILY = ['Keys', 'Bells', 'Organ', 'Guitar', 'Bass', 'Strings', 'Strings', 'Brass', 'Woodwind', 'Woodwind', 'Lead', 'Pad', 'FX', 'Plucked', 'Drums', 'FX'];

// Producers often export a kick or a snare as an ordinary track. Those are drums too: hits, not notes.
function markDrums(midi) {
  const names = guessStems(midi);
  midi.parts.forEach((part, i) => {
    const kind = /^(Kick|Snare|Hats|Drums)/.exec(names[i])?.[1];
    if (part.drum || !kind) return;
    part.drum = true;
    const own = midi.notes.filter(n => n.part === i), lowest = Math.min(...own.map(n => n.pitch)), kit = new Set(own.map(n => n.pitch)).size > 2;
    for (const n of own) { n.drum = true; n.pitch = kind === 'Kick' ? 36 : kind === 'Snare' ? 38 : kind === 'Hats' ? 42 : kit ? n.pitch : n.pitch === lowest ? 36 : 38; }
  });
}

// A name for each stem, from its own name if that says it, then its instrument number, then how it plays.
function guessStems(midi) {
  const beat = barAt(midi.bars, 0).length / 4;
  const stems = midi.parts.map((part, i) => {
    const notes = midi.notes.filter(n => n.part === i), groups = onsets(notes), mean = f => notes.reduce((s, n) => s + f(n), 0) / notes.length;
    const gaps = groups.slice(1).map((g, k) => g[0].start - groups[k][0].start).sort((a, b) => a - b), gap = gaps[gaps.length >> 1] ?? Infinity;
    return {
      name: part.drum ? /^(Kick|Snare|Hats)$/.exec(STEM_WORDS.find(([re]) => re.test(part.name))?.[1])?.[0] ?? 'Drums' : STEM_WORDS.find(([re]) => re.test(part.name))?.[1] ?? (part.program > 0 ? GM_FAMILY[part.program >> 3] : null),
      pitch: mean(n => n.pitch), length: mean(n => n.end - n.start) / beat, chord: notes.length / groups.length,
      pitches: new Set(notes.map(n => n.pitch)).size, gap: gap / beat, count: groups.length,
      even: gaps.filter(x => Math.abs(x - gap) < 0.02).length / (gaps.length || 1),
    };
  });
  const open = () => stems.filter(s => !s.name);
  for (const s of open()) {
    if (s.pitches <= 2 && s.length < 0.4 && s.count >= 8 && s.chord < 1.2) s.name = 'Drums';
    else if (s.chord >= 1.6) s.name = s.length >= 2.5 ? 'Pad' : 'Chords';
  }
  const lowest = open().sort((a, b) => a.pitch - b.pitch)[0];
  if (lowest && lowest.pitch < 60 && !stems.some(s => s.name === 'Bass')) lowest.name = 'Bass';
  for (const s of open()) if (s.gap <= 0.3 && s.even > 0.75 && s.count >= 16) s.name = 'Arp';
  const top = open().sort((a, b) => b.pitch - a.pitch)[0];
  if (top && !stems.some(s => s.name === 'Lead')) top.name = 'Lead';
  for (const s of open()) s.name = s.length >= 3 ? 'Pad' : 'Synth';
  return stems.map((s, i) => {
    const same = stems.filter(x => x.name === s.name);
    return same.length > 1 ? `${s.name} ${same.indexOf(s) + 1}` : s.name;
  });
}

// ---------- a simple synth, for MIDI without a recording ----------

async function playToBuffer(midi, duration, rate) {
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.round(duration * rate)), rate);
  const wave = ctx.createPeriodicWave(new Float32Array(9), new Float32Array([0, 1, .5, .3, .16, .1, .06, .04, .02]));
  const noise = ctx.createBuffer(1, rate, rate);
  noise.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });
  const out = ctx.createDynamicsCompressor();
  out.connect(ctx.destination);

  for (const n of midi.notes) {
    const gain = ctx.createGain(), level = gain.gain;
    let node, stop;
    if (n.drum) {
      const kick = n.pitch === 35 || n.pitch === 36, hat = [42, 44, 46].includes(n.pitch), length = kick ? 0.12 : hat ? 0.03 : 0.07;
      if (kick) {
        node = ctx.createOscillator();
        node.frequency.setValueAtTime(140, n.start);
        node.frequency.exponentialRampToValueAtTime(45, n.start + 0.1);
      } else {
        node = ctx.createBufferSource();
        node.buffer = noise;
      }
      level.setValueAtTime(n.vel * (kick ? 0.6 : hat ? 0.08 : 0.2), n.start);
      level.setTargetAtTime(0, n.start, length);
      stop = n.start + length * 7;
    } else {
      node = ctx.createOscillator();
      node.setPeriodicWave(wave);
      const hz = pitch => 440 * 2 ** ((pitch - 69) / 12);
      node.frequency.setValueAtTime(hz(n.from ?? n.pitch), n.start);
      if (n.from !== undefined) node.frequency.exponentialRampToValueAtTime(hz(n.pitch), n.start + n.glide);
      const until = Math.max(n.release, n.start + 0.05);
      level.setValueAtTime(0, n.start);
      level.linearRampToValueAtTime(0.05 + 0.2 * n.vel ** 1.5, n.start + 0.005);
      level.setTargetAtTime(0, n.start + 0.005, 1.4 * 2 ** ((60 - n.pitch) / 24));
      level.setTargetAtTime(0, until, 0.06);
      stop = until + 0.4;
    }
    node.connect(gain).connect(out);
    node.start(n.start);
    node.stop(stop);
  }
  const buffer = await ctx.startRendering(), data = buffer.getChannelData(0), fade = Math.round(rate * 0.01);
  for (let i = 0; i < fade; i++) data[data.length - 1 - i] *= i / fade;      // no click where the cycle ends
  return buffer;
}
