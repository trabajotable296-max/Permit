// Web Audio engine for the push-to-talk radio: squelch, roger beep, carrier hiss, simulated voice blips,
// plus live voice: microphone capture and gap-free playback of what other convoy members send.
import { CHUNK, RATE, createDownsampler } from "./live.js";

export function createRadio() {
  let ctx = null;
  let master = null;
  let analyser = null;
  let noiseBuf = null;
  let volume = 0.6;
  let voiceIn = null;
  let nextAt = 0;
  let stream = null;
  let micNodes = null;
  let micAnalyser = null;
  let capCb = null;

  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.6;
      // Received voice is shaped like a two-way radio: narrow band, a touch of grit.
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 300;
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3400;
      hp.connect(lp); lp.connect(master);
      voiceIn = hp;
      master.connect(analyser);
      analyser.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };

  const noiseSource = () => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    return s;
  };

  const squelch = () => {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const src = noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t); src.stop(t + 0.2);
  };

  const tone = (freq, start, dur, peak = 0.3, type = "sine") => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + 0.008);
    g.gain.setValueAtTime(peak, start + dur - 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(master);
    o.start(start); o.stop(start + dur + 0.02);
  };

  const rogerBeep = () => {
    if (!ensure()) return;
    const t = ctx.currentTime + 0.05;
    tone(1318, t, 0.09, 0.28);
    tone(988, t + 0.11, 0.12, 0.28);
  };

  const tick = () => {
    if (!ensure()) return;
    tone(880, ctx.currentTime, 0.05, 0.2, "square");
  };

  // Quiet carrier hiss while transmitting. Returns a stop function.
  const startCarrier = () => {
    if (!ensure()) return () => {};
    const t = ctx.currentTime;
    const src = noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.2);
    // slow wobble so the visualizer is alive
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 5.5; lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain); lfoGain.connect(g.gain);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t); lfo.start(t);
    return () => {
      const n = ctx.currentTime;
      g.gain.cancelScheduledValues(n);
      g.gain.setTargetAtTime(0.0001, n, 0.03);
      src.stop(n + 0.15); lfo.stop(n + 0.15);
    };
  };

  // Simulated received speech: syllable-like bursts through formant filters.
  const speak = (duration) =>
    new Promise((resolve) => {
      if (!ensure()) return resolve();
      const t0 = ctx.currentTime + 0.02;
      const base = 105 + Math.random() * 60;
      const osc = ctx.createOscillator();
      osc.type = "sawtooth"; osc.frequency.value = base;
      const f1 = ctx.createBiquadFilter(); f1.type = "bandpass"; f1.frequency.value = 650; f1.Q.value = 5;
      const f2 = ctx.createBiquadFilter(); f2.type = "bandpass"; f2.frequency.value = 1500; f2.Q.value = 7;
      const mix = ctx.createGain(); mix.gain.value = 1;
      const env = ctx.createGain(); env.gain.value = 0.0001;
      const hiss = noiseSource();
      const hissG = ctx.createGain(); hissG.gain.value = 0.03;
      osc.connect(f1); osc.connect(f2); f1.connect(mix); f2.connect(mix);
      mix.connect(env); hiss.connect(hissG); hissG.connect(master); env.connect(master);
      let t = t0;
      while (t < t0 + duration) {
        const syl = 0.09 + Math.random() * 0.12;
        const f = base * (0.85 + Math.random() * 0.45);
        osc.frequency.setValueAtTime(f, t);
        f1.frequency.setValueAtTime(450 + Math.random() * 450, t);
        f2.frequency.setValueAtTime(1100 + Math.random() * 1100, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.55, t + syl * 0.3);
        env.gain.linearRampToValueAtTime(0.0001, t + syl);
        t += syl + (Math.random() < 0.18 ? 0.14 : 0.025);
      }
      osc.start(t0); hiss.start(t0);
      const end = t0 + duration + 0.1;
      osc.stop(end); hiss.stop(end);
      setTimeout(resolve, (end - ctx.currentTime) * 1000);
    });

  // ---- live voice ----
  const micSupported = () => Boolean(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext));

  const enableMic = async () => {
    if (micNodes) return true;
    const c = ensure();
    if (!c) throw new Error("no audio");
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const src = c.createMediaStreamSource(stream);
    micAnalyser = c.createAnalyser();
    micAnalyser.fftSize = 1024;
    micAnalyser.smoothingTimeConstant = 0.6;
    const proc = c.createScriptProcessor(2048, 1, 1);
    const mute = c.createGain();
    mute.gain.value = 0; // keeps the microphone running without playing it back
    const ds = createDownsampler(c.sampleRate);
    let buf = new Float32Array(CHUNK);
    let n = 0;
    proc.onaudioprocess = (ev) => {
      if (!capCb) { n = 0; return; }
      ds(ev.inputBuffer.getChannelData(0), (v) => {
        buf[n++] = v;
        if (n === CHUNK) { capCb(buf); buf = new Float32Array(CHUNK); n = 0; }
      });
    };
    proc.flush = () => { if (capCb && n > 0) capCb(buf.slice(0, n)); buf = new Float32Array(CHUNK); n = 0; };
    src.connect(micAnalyser);
    src.connect(proc); proc.connect(mute); mute.connect(c.destination);
    micNodes = { src, proc, mute };
    stream.getAudioTracks().forEach((t) => { t.enabled = false; });
    return true;
  };

  // While capturing, each 0.2 s of voice is handed to onChunk as 8 kHz samples.
  const startCapture = (onChunk) => {
    if (!micNodes) return false;
    stream.getAudioTracks().forEach((t) => { t.enabled = true; });
    capCb = onChunk;
    return true;
  };
  const stopCapture = () => {
    if (!micNodes) return;
    micNodes.proc.flush();
    capCb = null;
    stream.getAudioTracks().forEach((t) => { t.enabled = false; });
  };
  const releaseMic = () => {
    capCb = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (micNodes) { micNodes.proc.onaudioprocess = null; micNodes.src.disconnect(); micNodes.proc.disconnect(); micNodes.mute.disconnect(); }
    stream = null; micNodes = null; micAnalyser = null;
  };

  // Plays one received burst right after the previous one, with a small cushion against network jitter.
  const playPcm = (samples) => {
    if (!ensure() || !samples.length) return;
    const buf = ctx.createBuffer(1, samples.length, RATE);
    buf.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(voiceIn);
    const now = ctx.currentTime;
    if (nextAt < now + 0.02) nextAt = now + 0.3;
    src.start(nextAt);
    nextAt += buf.duration;
  };
  const endPlayback = () => { nextAt = 0; };
  const playbackLeft = () => (ctx ? Math.max(0, nextAt - ctx.currentTime) : 0);

  return {
    ensure,
    micSupported, enableMic, startCapture, stopCapture, releaseMic, playPcm, endPlayback, playbackLeft,
    micReady: () => Boolean(micNodes),
    squelch,
    rogerBeep,
    tick,
    startCarrier,
    speak,
    getAnalyser: () => (capCb && micAnalyser ? micAnalyser : analyser),
    setVolume: (v) => {
      volume = v;
      if (master) master.gain.value = v;
    },
    close: () => {
      releaseMic();
      if (ctx) ctx.close();
      ctx = null; master = null; analyser = null; voiceIn = null; nextAt = 0;
    },
  };
}
