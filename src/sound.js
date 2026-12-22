// 소리: 녹음 반복음(assets/snd). 첫 키·터치 뒤에 받기 시작. 받지 못한 소리만 합성음으로 대신함
import { region, F } from './region.js';
const FILES = ['tuk_idle', 'tuk_run', 'traffic', 'market', 'wok', 'horn'];
const VOL = .62, S = region.sound;
const USE = { tuk_idle: S.engine !== 'off', tuk_run: S.engine !== 'off', traffic: S.traffic, market: S.market, wok: S.wok && F.stalls, horn: true }, ENG = S.engine === 'tuk' ? [1, 1] : [.45, .62];   // ENG = 엔진 소리 크기와 높이. 승용차는 툭툭 소리를 낮고 작게

// 이음매가 들리지 않게 끝 0.35초를 앞부분에 겹쳐 섞은 반복용 buffer
function seamless(ac, src) {
  const sr = src.sampleRate, x = Math.min(Math.floor(sr * .35), src.length >> 2), n = src.length - x, out = ac.createBuffer(src.numberOfChannels, n, sr);
  for (let c = 0; c < src.numberOfChannels; c++) {
    const a = src.getChannelData(c), b = out.getChannelData(c); b.set(a.subarray(0, n));
    for (let i = 0; i < x; i++) { const k = i / x; b[i] = a[i] * Math.sqrt(k) + a[n + i] * Math.sqrt(1 - k); }
  }
  return out;
}

export function makeSound() {
  let ac, master, on = true, open = false, asked = false, next = 7, hornBuf = null, fail = 0;
  const ch = {}, syn = {};                              // ch = 녹음 채널 {src, gain, pan}, syn = 합성 대체음
  const glide = (p, v, k = .12) => p.setTargetAtTime(v, ac.currentTime, k);

  function noise(f, q, g) {                             // 합성 거리 소음
    if (!syn.buf) {
      const n = ac.sampleRate * 4, buf = syn.buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0); let b = 0;
      for (let i = 0; i < n; i++) { b = b * .985 + (Math.random() * 2 - 1) * .015; d[i] = b * 6 * (1 - Math.max(0, i - n + 4000) / 4000) * Math.min(1, i / 4000); }
    }
    const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), v = ac.createGain();
    s.buffer = syn.buf; s.loop = true; s.playbackRate.value = .8 + f / 3000; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; v.gain.value = g;
    s.connect(bp).connect(v).connect(master); s.start();
  }
  function synth(name) {
    fail++;
    if (name === 'traffic') noise(180, .5, .22);
    else if (name === 'market') { noise(620, 1.4, .1); noise(1500, 1, .05); }
    else if (name.startsWith('tuk') && !syn.eng) {
      const eng = syn.eng = ac.createOscillator(), beat = syn.beat = ac.createOscillator(), depth = ac.createGain(), g = syn.gain = ac.createGain(), f = syn.filt = ac.createBiquadFilter();
      eng.type = 'sawtooth'; beat.type = 'square'; f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = .05; depth.gain.value = .03;
      beat.connect(depth).connect(g.gain); eng.connect(f).connect(g).connect(master); eng.start(); beat.start();
    }
  }
  async function load(name) {
    try {
      const res = await fetch(`assets/snd/${name}.mp3`); if (!res.ok) throw 0;
      const raw = await res.arrayBuffer(), buf = await new Promise((ok, no) => { const p = ac.decodeAudioData(raw, ok, no); p?.catch?.(no); });   // 옛 Safari는 callback 방식만 지원
      if (name === 'horn') { hornBuf = buf; return; }
      const src = ac.createBufferSource(), gain = ac.createGain(), pan = ac.createStereoPanner?.() || ac.createGain();
      src.buffer = seamless(ac, buf); src.loop = true; gain.gain.value = 0; src.connect(gain).connect(pan).connect(master); src.start(0, Math.random() * src.buffer.duration);
      ch[name] = { src, gain, pan };
    } catch { synth(name); }
  }
  const go = () => { if (ac && open && !asked) { asked = true; FILES.filter(n => USE[n]).reduce((p, n) => p.then(() => load(n)), Promise.resolve()); } };   // 하나씩 받아 화면이 끊기지 않게 함

  // 경적: vol 크기, side 좌우(-1~1), far면 먼 소리처럼 먹먹하게
  function honk(vol, side, far) {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime, v = ac.createGain(), lp = ac.createBiquadFilter(), p = ac.createStereoPanner?.() || ac.createGain();
    lp.type = 'lowpass'; lp.frequency.value = far ? 1100 : 9000; if (p.pan) p.pan.value = side; lp.connect(v).connect(p).connect(master);
    if (hornBuf) { const s = ac.createBufferSource(); s.buffer = hornBuf; s.playbackRate.value = far ? .82 + Math.random() * .3 : 1; v.gain.value = vol; s.connect(lp); s.start(t, .44, .62); return; }
    const len = far ? .12 + Math.random() * .3 : .35, a = vol * .1; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(a, t + .02); v.gain.setValueAtTime(a, t + len); v.gain.linearRampToValueAtTime(0, t + len + .08);
    for (const f of [392, 494]) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(lp); o.start(t); o.stop(t + len + .1); }
  }
  const api = {
    get on() { return on; },
    get info() { return { state: ac?.state || 'none', loaded: Object.keys(ch).concat(hornBuf ? 'horn' : []), fallback: fail, gain: Object.fromEntries(Object.entries(ch).map(([k, c]) => [k, +c.gain.gain.value.toFixed(3)])), rate: ch.tuk_run?.src.playbackRate.value }; },
    // 첫 입력마다 불러도 됨: 휴대전화가 소리를 멈췄으면 다시 켬
    start() {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        try { ac = new AC({ latencyHint: 'playback' }); } catch { ac = null; return; }
        master = ac.createGain(); master.gain.value = on ? VOL : 0; const c = ac.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; master.connect(c).connect(ac.destination); go();
      } else if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {});
    },
    ready() { open = true; go(); },                     // 화면이 열린 뒤에만 파일을 받음
    toggle() { on = !on; if (master) glide(master.gain, on ? VOL : 0, .06); return on; },
    pause() { ac?.suspend?.().catch(() => {}); },
    resume() { ac?.resume?.().catch(() => {}); },
    horn() { honk(2.2, 0, false); },
    // near = { market, wok, wokPan, cars } 0~1. 없으면 기본 거리 소음만
    update(speed, gas, time, near = {}) {
      if (!ac) return; const v = on ? VOL * (near.vol ?? 1) : 0; if (Math.abs(v - (syn.vol ?? -1)) > .004) { syn.vol = v; glide(master.gain, v, .1); }
      const s = Math.min(1, Math.abs(speed) / 13), run = Math.min(1, s * 1.5 + gas * .45), set = (n, v, rate, pan) => { const c = ch[n]; if (!c) return; glide(c.gain.gain, v, .14); if (rate) glide(c.src.playbackRate, rate, .16); if (pan !== undefined && c.pan.pan) glide(c.pan.pan, pan, .2); };
      set('tuk_idle', .42 * ENG[0] * Math.cos(run * 1.57), ENG[1] * (.96 + s * .5 + gas * .08));
      set('tuk_run', (.3 + s * .16) * ENG[0] * Math.sin(run * 1.57), ENG[1] * (.74 + s * .56 + gas * .07));
      set('traffic', .5 + .45 * (near.cars || 0)); set('market', .22 + .95 * (near.market || 0)); set('wok', .85 * (near.wok || 0), 0, near.wokPan || 0);
      if (syn.eng) { glide(syn.eng.frequency, 46 + s * 91 + gas * 10); glide(syn.beat.frequency, 11 + s * 31); glide(syn.filt.frequency, 260 + s * 780 + gas * 200); glide(syn.gain.gain, .05 + gas * .035); }
      if (S.honks && time > next) { if (time - next < 3) honk(.28 + Math.random() * .3, Math.random() * 1.6 - .8, true); next = time + 7 + Math.random() * 14; }
    },
  };
  return api;
}
