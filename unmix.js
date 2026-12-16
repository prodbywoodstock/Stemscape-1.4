// Takes the sound of some stems out of a finished recording, as far as that is possible.
// Every note says which pitches ring and when, so the sound is explained as a sum of those notes (non-negative matrix
// factorisation, held to the score) and the share of the muted stems is removed. With audio alone the notes are the ones
// listen() heard, so it is only as good as they are.
// Drums are whatever bursts above the level just before and after each hit. The recording is treated as a loop.

async function unmix(audio, midi, isStale = () => false) {
  const { notes, parts } = midi, off = parts.map(p => !!p.muted), rate = audio.sampleRate, length = audio.length;
  const out = new AudioBuffer({ length, numberOfChannels: Math.min(2, audio.numberOfChannels), sampleRate: rate });
  if (off.every(Boolean)) return out;                              // everything muted: silence

  const N = 4096, HALF = N / 2, frames = Math.max(4, Math.ceil(length / 1024)), hz = rate / N, transform = makeTransform(N);
  const left = audio.getChannelData(0), right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const middle = f => Math.round(f * length / frames), frameOf = t => Math.round(t * rate * frames / length), loop = f => (f % frames + frames) % frames;
  const re = new Float64Array(N), im = new Float64Array(N);
  const load = f => {                                              // left and right go through one transform together
    let p = ((middle(f) - HALF) % length + length) % length;
    for (let i = 0; i < N; i++) { re[i] = left[p] * win[i]; im[i] = right[p] * win[i]; if (++p === length) p = 0; }
    transform(re, im);
  };
  let breath = performance.now();
  const rest = async () => {                                       // keeps the page responsive; false means stop
    if (performance.now() - breath > 30) { await new Promise(r => setTimeout(r)); breath = performance.now(); }
    return !isStale();
  };

  // 1. How loud every frequency is in every frame
  const bins = Math.min(HALF, Math.round(14000 / hz)), seen = new Float32Array(frames * bins);
  for (let f = 0; f < frames; f++) {
    load(f);
    for (let k = 1; k < bins; k++) seen[f * bins + k] = Math.sqrt(re[k] ** 2 + im[k] ** 2 + re[N - k] ** 2 + im[N - k] ** 2);
    if (!await rest()) return null;
  }

  // 2. How much of it to keep, leaving drums aside
  const voices = await explain(seen, frames, bins, hz, notes.filter(n => !n.drum), frameOf, loop, rest);
  if (!voices) return null;
  const gone = new Float32Array(seen.length), stay = new Float32Array(seen.length);
  for (const v of voices) {
    const into = off[v.part] ? gone : stay;
    for (const [f, loud] of v.loud) v.shape.forEach((w, j) => { into[f * bins + v.bins[j]] += w * loud; });
  }
  const keepAt = (f, k) => {
    if (k >= bins) return 1;
    const i = f * bins + k, g = gone[i];
    if (!g) return 1;
    const other = stay[i], unknown = Math.max(0, seen[i] - g - other);
    return (other * other + unknown * unknown) / (g * g + other * other + unknown * unknown);
  };

  // 3. Around each drum hit: the part that is there before and after is not the drum
  const drumPart = parts.findIndex(p => p.drum), drumsOn = !off[drumPart], steady = new Map();
  if (drumPart >= 0) for (const n of notes) if (n.drum) {
    const at = frameOf(n.start);
    for (let f = at - 2; f <= at + 8; f++) if (!steady.has(loop(f))) steady.set(loop(f), [loop(at - 3), loop(at + 9)]);
  }

  // 4. Put it back together
  const sum = [new Float64Array(length), new Float64Array(length)], weight = new Float64Array(length);
  for (let f = 0; f < frames; f++) {
    load(f);
    const around = steady.get(f);
    for (let k = 0; k <= HALF; k++) {
      let keep = keepAt(f, k);
      if (around && k < bins) {
        const held = Math.min(1, Math.max(seen[around[0] * bins + k], seen[around[1] * bins + k]) / (seen[f * bins + k] + 1e-9));
        keep = keep * held + (drumsOn ? 1 - held : 0);
      } else if (around) keep = drumsOn ? 1 : 0.2;
      re[k] *= keep; im[k] *= keep;
      if (k && k < HALF) { re[N - k] *= keep; im[N - k] *= keep; }
    }
    transform(im, re);                                             // swapped: the inverse
    let p = ((middle(f) - HALF) % length + length) % length;
    for (let i = 0; i < N; i++) {
      sum[0][p] += re[i] * win[i] / N; sum[1][p] += im[i] * win[i] / N; weight[p] += win[i] ** 2;
      if (++p === length) p = 0;
    }
    if (!await rest()) return null;
  }
  for (let c = 0; c < out.numberOfChannels; c++) out.copyToChannel(Float32Array.from(sum[c], (v, i) => v / (weight[i] || 1)), c);
  return out;
}

// One voice per stem and pitch: a shape (how strong each overtone is) and how loud it is in each frame it can sound.
async function explain(seen, frames, bins, hz, notes, frameOf, loop, rest) {
  const voices = new Map();
  for (const n of notes) {
    const key = n.part + ':' + n.pitch;
    if (!voices.has(key)) {
      const shape = new Map(), base = 440 * 2 ** ((n.pitch - 69) / 12) / hz;
      for (let h = 1; h * base < bins - 3 && h <= 40; h++)
        for (let k = Math.max(1, Math.ceil(h * base - 2.5)); k <= h * base + 2.5; k++)
          shape.set(k, (shape.get(k) || 0) + (1 - ((k - h * base) / 2.8) ** 2) / h);
      voices.set(key, { part: n.part, bins: [...shape.keys()], shape: [...shape.values()], loud: new Map() });
    }
    const { loud } = voices.get(key);
    for (let f = frameOf(n.start - 0.04); f <= frameOf(Math.min(n.release, n.end + 0.5) + 0.25); f++) loud.set(loop(f), 1);
  }
  const all = [...voices.values()], model = new Float32Array(seen.length);
  const build = () => {
    model.fill(1e-6);
    for (const v of all) for (const [f, loud] of v.loud) for (let j = 0; j < v.bins.length; j++) model[f * bins + v.bins[j]] += v.shape[j] * loud;
  };
  for (let round = 0; round < 24; round++) {
    build();
    for (const v of all) {
      const total = v.shape.reduce((a, b) => a + b, 0) + 1e-9;
      for (const [f, loud] of v.loud) {
        let s = 0;
        for (let j = 0; j < v.bins.length; j++) { const i = f * bins + v.bins[j]; s += v.shape[j] * seen[i] / model[i]; }
        v.loud.set(f, loud * s / total);
      }
    }
    build();
    for (const v of all) {
      let total = 1e-9;
      const up = new Float64Array(v.bins.length);
      for (const [f, loud] of v.loud) {
        total += loud;
        for (let j = 0; j < v.bins.length; j++) { const i = f * bins + v.bins[j]; up[j] += loud * seen[i] / model[i]; }
      }
      v.shape = v.shape.map((w, j) => w * up[j] / total);
    }
    if (!await rest()) return null;
  }
  return all;
}

// FFT in place. Call it with the two arrays swapped for the inverse (without the 1 / n).
function makeTransform(n) {
  const bits = Math.log2(n), cos = new Float64Array(n / 2).map((_, i) => Math.cos(2 * Math.PI * i / n)), sin = new Float64Array(n / 2).map((_, i) => Math.sin(2 * Math.PI * i / n));
  const flip = new Uint32Array(n).map((_, i) => { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); return r; });
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = flip[i]; if (j > i) { let v = re[i]; re[i] = re[j]; re[j] = v; v = im[i]; im[i] = im[j]; im[j] = v; } }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2, stride = n / size;
      for (let i = 0; i < n; i += size) for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, c = cos[k * stride], s = sin[k * stride];
        const tr = re[b] * c + im[b] * s, ti = im[b] * c - re[b] * s;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  };
}
