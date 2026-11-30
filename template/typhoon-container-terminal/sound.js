/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The storm, synthesised in Web Audio so the page ships no recordings: rain
// hissing on concrete and drumming on steel roofs, wind gusting through the
// stacks with the lashing gear whistling, loose metal banging, thunder that
// arrives after each flash, and your own footsteps in the water.
// Starts only after a click or tap (browsers require it).

function noiseBuffer(ctx, seconds, color, rand) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = rand() * 2 - 1;
      if (color === "pink") {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      } else if (color === "brown") {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      } else d[i] = w * 0.5;
    }
  }
  return buf;
}

export function createSound({ storm, rand }) {
  let ctx = null;
  let nodes = null;
  let muted = false;
  let nextBang = 0;
  let lastStep = 0;
  const thunderAt = new Set();

  const loop = (buf, rate = 1) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(ctx.currentTime + rand() * 0.05, rand() * buf.duration);
    return s;
  };
  const filter = (type, f, q = 0.7) => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  };
  const gain = (v) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = gain(muted ? 0 : 0.9);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);
    const pink = noiseBuffer(ctx, 6, "pink", rand);
    const brown = noiseBuffer(ctx, 6, "brown", rand);
    const white = noiseBuffer(ctx, 3, "white", rand);
    // rain on concrete: broad hiss
    const rain = gain(0.42 * (0.4 + storm * 0.6));
    loop(pink).connect(filter("highpass", 380)).connect(filter("lowpass", 8500)).connect(rain).connect(master);
    // rain drumming on container roofs: brighter, grainy
    const drum = gain(0.12 * storm);
    const drumAm = gain(0.6);
    loop(white, 0.7).connect(filter("bandpass", 2600, 0.9)).connect(drumAm).connect(drum).connect(master);
    // wind body and the whistle in the lashing bars
    const wind = gain(0.0);
    const windBand = filter("bandpass", 420, 1.2);
    loop(brown).connect(windBand).connect(wind).connect(master);
    const whistle = gain(0.0);
    const whistleBand = filter("bandpass", 1350, 18);
    loop(pink, 1.1).connect(whistleBand).connect(whistle).connect(master);
    const rumble = gain(0.35 * storm);
    loop(brown, 0.5).connect(filter("lowpass", 90)).connect(rumble).connect(master);
    nodes = { master, rain, drum, drumAm, wind, windBand, whistle, whistleBand, white, brown, pink };
  }

  function bang(pan, power) {
    // a loose lashing bar or a door clanging against its keeper
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = nodes.white;
    const env = gain(0);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    const f1 = filter("bandpass", 380 + rand() * 900, 22);
    const f2 = filter("bandpass", 1900 + rand() * 1800, 30);
    src.connect(f1).connect(env);
    src.connect(f2).connect(env);
    env.connect(p).connect(nodes.master);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(power, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0008, t + 0.9 + rand() * 0.8);
    src.start(t, rand());
    src.stop(t + 2);
  }

  function thunder(delay, power) {
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = nodes.brown;
    const env = gain(0);
    const lp = filter("lowpass", 160 + power * 200, 0.8);
    src.connect(lp).connect(env).connect(nodes.master);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(power * 1.4, t + 0.25);
    env.gain.setTargetAtTime(power * 0.6, t + 0.4, 0.5);
    env.gain.setTargetAtTime(0.0001, t + 1.6, 1.4);
    src.start(t, rand() * 3);
    src.stop(t + 9);
  }

  function step(speed) {
    // a boot landing in a puddle: a slap and a splash
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = nodes.white;
    const env = gain(0);
    src.connect(filter("bandpass", 1500 + rand() * 900, 1.4)).connect(env).connect(nodes.master);
    const lv = 0.16 + Math.min(1, speed / 3) * 0.12;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(lv, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.start(t, rand() * 2);
    src.stop(t + 0.3);
  }

  return {
    get started() {
      return !!ctx;
    },
    start() {
      if (!ctx) build();
      if (ctx.state === "suspended") ctx.resume();
    },
    setMuted(v) {
      muted = v;
      if (nodes) nodes.master.gain.setTargetAtTime(v ? 0 : 0.9, ctx.currentTime, 0.05);
    },
    get muted() {
      return muted;
    },
    /** gust: 0..1 wind strength now; stepPhase: walker's stride phase. */
    update(t, { gust, speed, stepPhase, strikes, openness }) {
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const g = Math.max(0, Math.min(1, gust));
      nodes.wind.gain.setTargetAtTime((0.18 + g * 0.55) * storm * (0.6 + openness * 0.5), now, 0.25);
      nodes.windBand.frequency.setTargetAtTime(260 + g * 520, now, 0.4);
      nodes.whistle.gain.setTargetAtTime(Math.max(0, g - 0.45) * 0.1 * storm, now, 0.3);
      nodes.whistleBand.frequency.setTargetAtTime(1150 + g * 500, now, 0.5);
      nodes.rain.gain.setTargetAtTime(0.42 * (0.4 + storm * 0.6) * (0.75 + g * 0.4), now, 0.3);
      nodes.drumAm.gain.setTargetAtTime(0.4 + 0.6 * Math.abs(Math.sin(t * 7.3)) * g, now, 0.05);
      if (t > nextBang) {
        if (nextBang > 0) bang(rand() * 1.6 - 0.8, (0.08 + rand() * 0.25) * storm);
        nextBang = t + 2.5 + rand() * 7 * (1.2 - storm);
      }
      for (const s of strikes) {
        if (thunderAt.has(s.t) || t < s.t || t > s.t + 0.5) continue;
        thunderAt.add(s.t);
        thunder(s.dist * 0.6, Math.min(1, 1.3 / Math.sqrt(s.dist)));
      }
      const cycle = Math.floor(stepPhase / Math.PI);
      if (speed > 0.3 && cycle !== lastStep) step(speed);
      lastStep = cycle;
    },
  };
}
