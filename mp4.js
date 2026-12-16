// Frame-exact MP4 export (H.264 + AAC) with the browser's own encoders. No libraries, nothing leaves the computer.

// draw(canvasContext, t) paints the frame for time t at width x height.
async function encodeMp4({ width, height, fps, duration, audio, bitrate=12e6, draw, onProgress = () => {}, cancelled = () => false }) {
  if (!window.VideoEncoder || !window.AudioEncoder) throw new Error('this browser cannot make MP4 files. Use a current Chrome or Edge');
  const size = { width, height, framerate: fps, bitrate, avc: { format: 'avc' } };
  let videoConfig = null;
  for (const codec of ['avc1.64002a', 'avc1.640032', 'avc1.4d402a', 'avc1.42002a', 'avc1.420032']) {
    const config = { ...size, codec };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => ({}))).supported) { videoConfig = config; break; }
  }
  if (!videoConfig) throw new Error('this computer has no H.264 encoder the browser can use');
  const rate = audio.sampleRate, audioConfig = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 192000 };
  if (!(await AudioEncoder.isConfigSupported(audioConfig).catch(() => ({}))).supported) throw new Error('this computer has no AAC encoder the browser can use');

  let failure = null;
  const track = () => ({ samples: [], config: null });
  const video = track(), sound = track();
  const collect = into => ({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      into.samples.push({ data, key: chunk.type === 'key', time: chunk.timestamp });
      if (meta?.decoderConfig) into.config = meta.decoderConfig;
    },
    error: e => { failure = e; },
  });
  const ve = new VideoEncoder(collect(video)), ae = new AudioEncoder(collect(sound));
  const check = () => { if (failure) throw failure; if (cancelled()) throw new DOMException('cancelled', 'AbortError'); };

  try {
    ve.configure(videoConfig);
    ae.configure(audioConfig);

    const left = audio.getChannelData(0), right = audio.getChannelData(Math.min(1, audio.numberOfChannels - 1)), BLOCK = 8192;
    for (let i = 0; i < audio.length; i += BLOCK) {
      const n = Math.min(BLOCK, audio.length - i), data = new Float32Array(n * 2);
      data.set(left.subarray(i, i + n), 0);
      data.set(right.subarray(i, i + n), n);
      const part = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / rate * 1e6), data });
      ae.encode(part);
      part.close();
    }

    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const c = canvas.getContext('2d', { alpha: false }), frames = Math.max(1, Math.round(duration * fps));
    for (let i = 0; i < frames; i++) {
      check();
      c.setTransform(1, 0, 0, 1, 0, 0);
      draw(c, i / fps);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i / fps * 1e6), duration: Math.round(1e6 / fps) });
      ve.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (ve.encodeQueueSize > 6 && !failure) await new Promise(r => ve.addEventListener('dequeue', r, { once: true }));
      if (i % 10 === 9) { onProgress(i / frames); await new Promise(r => { const m = new MessageChannel(); m.port1.onmessage = r; m.port2.postMessage(0); }); }
    }
    await Promise.all([ve.flush(), ae.flush()]);
    check();
  } finally {
    for (const e of [ve, ae]) if (e.state !== 'closed') e.close();
  }
  if (video.samples.some((s, i, all) => i && s.time <= all[i - 1].time)) throw new Error('the encoder returned frames out of order');
  onProgress(1);
  return writeMp4({ width, height, fps, duration, rate, video, sound, audioLength: audio.length });
}

// ---------- the MP4 container ----------

function writeMp4({ width, height, fps, duration, rate, video, sound, audioLength }) {
  const VT = 90000, MT = 1000;                                       // video and movie clocks
  const u8 = (...v) => Uint8Array.from(v), u16 = v => u8(v >> 8 & 255, v & 255), u32 = v => u8(v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255);
  const text = s => Uint8Array.from(s, ch => ch.charCodeAt(0)), zero = n => new Uint8Array(n);
  const join = parts => {
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  };
  const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), text(type), body]); };
  const full = (type, version, flags, ...parts) => box(type, u32(version << 24 | flags), ...parts);
  const list = (type, rows) => full(type, 0, 0, u32(rows.length), ...rows.map(r => join(r.map(u32))));

  // Each frame lasts until the next; the last one fills out the exact cycle length.
  const total = Math.round(duration * VT);
  video.samples.forEach((s, i, all) => { s.long = (i + 1 < all.length ? Math.round((i + 1) / fps * VT) : total) - Math.round(i / fps * VT); });
  sound.samples.forEach(s => { s.long = 1024; });
  const primed = Math.max(0, sound.samples.length * 1024 - audioLength) >= 1024 ? AAC_PRIMING : 0;    // silence the encoder adds in front

  // Half-second runs of picture and sound, side by side
  const runs = [];
  for (const [t, scale] of [[video, VT], [sound, rate]]) {
    t.runs = [];
    let at = 0;
    for (const s of t.samples) {
      const n = Math.floor(at / scale / 0.5);
      if (!t.runs[n]) runs.push(t.runs[n] = { n, samples: [], order: t === video ? 0 : 1 });
      t.runs[n].samples.push(s);
      at += s.long;
    }
    t.runs = t.runs.filter(Boolean);
  }
  runs.sort((a, b) => a.n - b.n || a.order - b.order);

  const MATRIX = join([u32(0x10000), zero(12), u32(0x10000), zero(12), u32(0x40000000)]);
  const trak = (id, t, scale, long, handler, entry, skip) => box('trak',
    full('tkhd', 0, 3, zero(8), u32(id), zero(4), u32(Math.round(duration * MT)), zero(8), zero(4), u16(handler === 'soun' ? 0x100 : 0), zero(2), MATRIX,
      u32(handler === 'vide' ? width << 16 : 0), u32(handler === 'vide' ? height << 16 : 0)),
    box('edts', full('elst', 0, 0, u32(1), u32(Math.round(duration * MT)), u32(skip), u32(0x10000))),
    box('mdia', full('mdhd', 0, 0, zero(8), u32(scale), u32(long), u16(0x55c4), zero(2)),
      full('hdlr', 0, 0, zero(4), text(handler), zero(12), text(handler === 'vide' ? 'Video\0' : 'Sound\0')),
      box('minf', handler === 'vide' ? full('vmhd', 0, 1, zero(8)) : full('smhd', 0, 0, zero(4)),
        box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
        box('stbl', full('stsd', 0, 0, u32(1), entry),
          list('stts', t.samples.reduce((r, s) => { const last = r[r.length - 1]; last && last[1] === s.long ? last[0]++ : r.push([1, s.long]); return r; }, [])),
          ...(handler === 'vide' ? [list('stss', t.samples.flatMap((s, i) => s.key ? [[i + 1]] : []))] : []),
          list('stsc', t.runs.map((r, i) => [i + 1, r.samples.length, 1])),
          full('stsz', 0, 0, u32(0), u32(t.samples.length), ...t.samples.map(s => u32(s.data.length))),
          list('stco', t.runs.map(r => [r.offset || 0]))))));

  const cs = video.config.colorSpace || {}, pick = (v, map) => map[v] ?? 1;
  const colour = box('colr', text('nclx'), u16(pick(cs.primaries, { bt709: 1, bt470bg: 5, smpte170m: 6 })),
    u16(pick(cs.transfer, { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 })), u16(pick(cs.matrix, { bt709: 1, bt470bg: 5, smpte170m: 6 })), u8(cs.fullRange ? 128 : 0));
  const avc1 = box('avc1', zero(6), u16(1), zero(16), u16(width), u16(height), u32(0x480000), u32(0x480000), zero(4), u16(1), zero(32), u16(24), u16(0xffff),
    box('avcC', bytesOf(video.config.description)), colour);
  const tag = (id, ...parts) => { const body = join(parts); return join([u8(id, body.length), body]); };
  const asc = sound.config?.description ? bytesOf(sound.config.description)
    : u16(2 << 11 | [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000].indexOf(rate) << 7 | 2 << 3);
  const mp4a = box('mp4a', zero(6), u16(1), zero(8), u16(2), u16(16), zero(4), u16(rate), zero(2),
    full('esds', 0, 0, tag(3, u16(2), u8(0), tag(4, u8(0x40, 0x15, 0, 0, 0), u32(192000), u32(192000), tag(5, asc)), tag(6, u8(2)))));

  const moov = () => box('moov',
    full('mvhd', 0, 0, zero(8), u32(MT), u32(Math.round(duration * MT)), u32(0x10000), u16(0x100), zero(10), MATRIX, zero(24), u32(3)),
    trak(1, video, VT, total, 'vide', avc1, 0), trak(2, sound, rate, sound.samples.length * 1024, 'soun', mp4a, primed));
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'));
  let at = ftyp.length + moov().length + 8;                          // same size whatever the offsets are
  for (const r of runs) { r.offset = at; at += r.samples.reduce((s, x) => s + x.data.length, 0); }
  const head = moov(), media = runs.flatMap(r => r.samples.map(s => s.data));
  return new Blob([ftyp, head, u32(media.reduce((s, d) => s + d.length, 8)), text('mdat'), ...media], { type: 'video/mp4' });
}

const AAC_PRIMING = 1024;
const bytesOf = d => ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d);
