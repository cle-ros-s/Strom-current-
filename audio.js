const StromAudio = (() => {
  let ctx = null;
  let masterGain = null;
  let muted = false;
  let initialized = false;

  function createNoiseBuffer(duration = 2) {
    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function startAmbience() {
    const noiseBuffer = createNoiseBuffer(3);

    // 1. Heavy Rain (bandpass/highpass filtered noise)
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = noiseBuffer;
    rainSource.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = "bandpass";
    rainFilter.frequency.value = 1800;
    rainFilter.Q.value = 0.6;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.14;
    rainSource.connect(rainFilter).connect(rainGain).connect(masterGain);
    rainSource.start();

    // 2. Ocean Waves (lowpass noise modulated by slow LFO)
    const waveSource = ctx.createBufferSource();
    waveSource.buffer = noiseBuffer;
    waveSource.loop = true;
    const waveFilter = ctx.createBiquadFilter();
    waveFilter.type = "lowpass";
    waveFilter.frequency.value = 340;
    const waveGain = ctx.createGain();
    waveGain.gain.value = 0.16;

    const waveLfo = ctx.createOscillator();
    waveLfo.frequency.value = 0.16;
    const waveLfoGain = ctx.createGain();
    waveLfoGain.gain.value = 0.1;
    waveLfo.connect(waveLfoGain).connect(waveGain.gain);

    waveSource.connect(waveFilter).connect(waveGain).connect(masterGain);
    waveSource.start();
    waveLfo.start();

    // 3. Storm Wind (sweeping bandpass noise)
    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 520;
    windFilter.Q.value = 2.2;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.08;

    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.11;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 220;
    windLfo.connect(windLfoGain).connect(windFilter.frequency);

    windSource.connect(windFilter).connect(windGain).connect(masterGain);
    windSource.start();
    windLfo.start();

    // 4. Survival Background Music (moody minor drone)
    const notes = [110, 130.81, 164.81]; // A2, C3, E3
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.05 : 0.025;
      osc.connect(g).connect(masterGain);
      osc.start();
    });
  }

  function init() {
    if (initialized) {
      if (ctx && ctx.state === "suspended") ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.7;
    masterGain.connect(ctx.destination);

    startAmbience();
    initialized = true;
  }

  function toggleMute() {
    muted = !muted;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.05);
    }
    return muted;
  }

  function playCollect() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  function playLevelComplete() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.16, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
      osc.connect(gain).connect(masterGain);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.36);
    });
  }

  return { init, toggleMute, playCollect, playLevelComplete };
})();
