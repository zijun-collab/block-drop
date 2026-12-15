// Surf Stack sound engine — every sound is synthesized with the Web Audio API (no audio files).
window.SurfAudio = (() => {
  const PREF_KEY = 'surfstack-sound';
  let prefs = { muted: false, ocean: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF_KEY)) || {}); } catch {}
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch {} };

  let ac = null, master, sfxBus, oceanBus, noiseBuf, ocean = null;
  const listeners = [];
  const notify = () => listeners.forEach(fn => fn({ ...prefs }));

  // Browsers only allow audio after a user gesture, so the context is created lazily.
  function unlock() {
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = prefs.muted ? 0 : 0.7;
      master.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.6; sfxBus.connect(master);
      oceanBus = ac.createGain(); oceanBus.gain.value = 0; oceanBus.connect(master);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      if (prefs.ocean) startOcean();
    }
    if (ac.state === 'suspended') ac.resume();
  }
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, unlock, { capture: true }));

  // ---------- building blocks ----------
  function env(param, t, peak, attack, decay) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(peak, t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function tone({ type = 'sine', freq, freqEnd, at = 0, attack = 0.005, decay = 0.15, gain = 0.2, filter }) {
    const t = ac.currentTime + at;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
    env(g.gain, t, gain, attack, decay);
    let node = o;
    if (filter) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filter, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(200, filter / 4), t + attack + decay);
      o.connect(f); node = f;
    }
    node.connect(g).connect(sfxBus);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  function noise({ at = 0, attack = 0.01, decay = 0.2, gain = 0.2, type = 'bandpass', from = 1000, to, q = 1 }) {
    const t = ac.currentTime + at;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    const g = ac.createGain();
    env(g.gain, t, gain, attack, decay);
    src.connect(f).connect(g).connect(sfxBus);
    src.start(t, Math.random());
    src.stop(t + attack + decay + 0.05);
    return f;
  }

  // Plucked-string feel: bright triangle that darkens quickly.
  const pluck = (freq, at, gain = 0.18) =>
    tone({ type: 'triangle', freq, at, attack: 0.004, decay: 0.35, gain, filter: 3200 });

  // ---------- the sounds ----------
  const SOUNDS = {
    move() {                               // soft wooden tick
      tone({ freq: 620, freqEnd: 420, decay: 0.05, gain: 0.08 });
      noise({ decay: 0.02, gain: 0.04, from: 2500, q: 4 });
    },
    rotate() {                             // short swish
      noise({ attack: 0.03, decay: 0.09, gain: 0.12, from: 900, to: 3500, q: 2 });
    },
    land() {                               // board on sand
      tone({ freq: 150, freqEnd: 60, decay: 0.14, gain: 0.3 });
      noise({ decay: 0.08, gain: 0.08, type: 'lowpass', from: 900 });
    },
    drop() {                               // hard drop: whoosh then a heavier thud
      noise({ attack: 0.02, decay: 0.06, gain: 0.1, from: 3000, to: 800, q: 1.5 });
      tone({ freq: 170, freqEnd: 50, at: 0.05, decay: 0.2, gain: 0.45 });
      noise({ at: 0.05, decay: 0.12, gain: 0.12, type: 'lowpass', from: 1200 });
    },
    clear() {                              // wave crash: swell up, break, wash out
      noise({ attack: 0.28, decay: 0.75, gain: 0.32, type: 'lowpass', from: 350, to: 2600, q: 0.7 });
      noise({ at: 0.25, attack: 0.05, decay: 0.6, gain: 0.12, type: 'highpass', from: 3000, to: 1500 });
    },
    bigclear() {                           // four rows: bigger wave plus a rising chime
      noise({ attack: 0.3, decay: 1.1, gain: 0.42, type: 'lowpass', from: 300, to: 3200, q: 0.7 });
      noise({ at: 0.28, attack: 0.05, decay: 0.9, gain: 0.16, type: 'highpass', from: 3500, to: 1500 });
      [1047, 1319, 1568, 2093].forEach((f, i) =>
        tone({ freq: f, at: 0.35 + i * 0.09, attack: 0.005, decay: 0.5, gain: 0.09 }));
    },
    levelup() {                            // little ukulele-style arpeggio
      [392, 494, 587, 784].forEach((f, i) => pluck(f, i * 0.08));
      pluck(988, 0.34, 0.14);
    },
    gameover() {                           // falling notes, then a wipeout splash
      [523, 440, 349, 262].forEach((f, i) => pluck(f, i * 0.16, 0.16));
      noise({ at: 0.7, attack: 0.04, decay: 0.9, gain: 0.35, type: 'lowpass', from: 2500, to: 300 });
    },
    start() {
      pluck(523, 0); pluck(784, 0.07);
    },
  };

  function play(name) {
    if (!ac || prefs.muted || ac.state !== 'running') return;
    const fn = SOUNDS[name];
    if (fn) fn();
  }

  // ---------- ambient ocean ----------
  function startOcean() {
    if (!ac || ocean) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 0.5;
    const swell = ac.createGain(); swell.gain.value = 0.5;
    // Slow LFOs: waves rolling in (volume) and brightening as they break (filter).
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.11;
    const lfoAmt = ac.createGain(); lfoAmt.gain.value = 0.4;
    lfo.connect(lfoAmt).connect(swell.gain);
    const lfo2 = ac.createOscillator(); lfo2.frequency.value = 0.11;
    const lfo2Amt = ac.createGain(); lfo2Amt.gain.value = 300;
    lfo2.connect(lfo2Amt).connect(lp.frequency);
    src.connect(lp).connect(swell).connect(oceanBus);
    src.start(); lfo.start(); lfo2.start();
    oceanBus.gain.setTargetAtTime(0.22, ac.currentTime, 0.8);
    ocean = { src, lfo, lfo2 };
  }

  function stopOcean() {
    if (!ocean) return;
    const o = ocean; ocean = null;
    oceanBus.gain.setTargetAtTime(0, ac.currentTime, 0.3);
    const end = ac.currentTime + 1.5;
    o.src.stop(end); o.lfo.stop(end); o.lfo2.stop(end);
  }

  function toggleMute() {
    unlock();
    prefs.muted = !prefs.muted;
    if (master) master.gain.setTargetAtTime(prefs.muted ? 0 : 0.7, ac.currentTime, 0.02);
    savePrefs(); notify();
  }

  function toggleOcean() {
    unlock();
    prefs.ocean = !prefs.ocean;
    prefs.ocean ? startOcean() : stopOcean();
    savePrefs(); notify();
  }

  return {
    play, unlock, toggleMute, toggleOcean,
    get prefs() { return { ...prefs }; },
    onChange(fn) { listeners.push(fn); fn({ ...prefs }); },
  };
})();
