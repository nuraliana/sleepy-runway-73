// Synthesised sound: no audio files, everything is built from oscillators
// and filtered noise at run time, so the game stays fully offline.
// The context is created on the first user gesture; until then it is inert.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 26;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Wind: looped noise buffer through a band-pass.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 480;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    noise.start();
    return ctx;
  }

  function blip(freq, dur, type, vol, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function noiseBurst(dur, vol, filterFreq) {
    if (!ctx || muted) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (windGain) windGain.gain.value = 0;
      return muted;
    },
    isMuted() {
      return muted;
    },
    // Called every frame while flying; throttle 0..1, speed m/s, onWater bool.
    updateEngine(throttle, speed, onWater) {
      if (!ctx || muted) return;
      const rpm = 40 + throttle * 95 + speed * 0.35;
      engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.08);
      engineOsc2.frequency.setTargetAtTime(rpm * 0.5, ctx.currentTime, 0.08);
      const target = onWater ? 0.05 + throttle * 0.05 : 0.04 + throttle * 0.075;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.11, speed * 0.0011), ctx.currentTime, 0.15);
      windFilter.frequency.setTargetAtTime(320 + speed * 9, ctx.currentTime, 0.15);
    },
    silenceEngine() {
      if (!ctx) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    },
    ringChime(perfect) {
      blip(880, 0.22, 'sine', 0.16);
      blip(1318, 0.3, 'sine', 0.12, 0.07);
      if (perfect) blip(1760, 0.35, 'sine', 0.12, 0.14);
    },
    buoyTick() {
      blip(660, 0.12, 'triangle', 0.1);
    },
    splash() {
      noiseBurst(0.7, 0.3, 900);
    },
    crash() {
      noiseBurst(0.9, 0.5, 420);
      blip(55, 0.7, 'sine', 0.4);
    },
    legComplete() {
      [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.3, 'triangle', 0.14, i * 0.1));
    },
    warning() {
      blip(220, 0.18, 'square', 0.07);
    },
  };
}
