// sonic-data.js — bar-aligned source song + M3 tonal color system + waveform peaks
// Everything is quantized to bars so the arrangement editor can guarantee
// clips start/end on bar lines. Exposes window.SONIC.

(function () {
  const BPM = 120;
  const BEATS_PER_BAR = 4;
  const BEAT_DUR = 60 / BPM;          // 0.5s
  const BAR_DUR = BEAT_DUR * BEATS_PER_BAR; // 2.0s
  const PEAKS_PER_BAR = 16;

  // The "detected" song structure. label, type, bars. Types:
  //   A verse · B chorus · C bridge · N transition/intro/outro
  const RAW = [
    ["Intro",            "N", 32],
    ["Groove A",         "A", 32],
    ["Groove B / Vocal", "B", 32],
    ["Breakdown",        "N", 16],
    ["Drop",             "B", 32],
    ["Development",      "C", 32],
    ["Breakdown 2",      "N", 16],
    ["Final Drop",       "B", 32],
    ["Outro",            "N", 32],
  ];

  // Hue per type. All share L/C so they harmonize as M3 tonal containers.
  const TYPE_HUE = { A: 25, B: 70, C: 152, N: 268, X: 0 };
  const TYPE_NAME = { A: "Verse", B: "Chorus", C: "Bridge", N: "Transition", X: "Rest" };

  // ---- waveform peaks -------------------------------------------------------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function genPeaks(seed, n, profile) {
    const rnd = mulberry32(seed * 2654435761);
    const peaks = new Array(n);
    let env = 0.5;
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      let shape;
      if (profile === "swell") shape = Math.sin(x * Math.PI) * 0.9 + 0.12;
      else if (profile === "build") shape = Math.pow(x, 0.7) * 0.9 + 0.1;
      else if (profile === "decay") shape = Math.pow(1 - x, 0.8) * 0.9 + 0.1;
      else shape = 0.6 + 0.28 * Math.sin(x * Math.PI * 2 + seed); // sustain
      const transient = Math.pow(rnd(), 1.7);
      env = env * 0.6 + (0.35 + 0.65 * transient) * 0.4;
      let v = shape * (0.45 + 0.7 * env) * (0.72 + 0.45 * rnd());
      if (rnd() > 0.94) v = Math.min(1, v * 1.5);
      peaks[i] = Math.max(0.05, Math.min(1, v));
    }
    return peaks;
  }
  const PROFILE = { Intro: "build", Outro: "decay",
                    "Groove A": "sustain", "Groove B / Vocal": "sustain",
                    Breakdown: "swell", "Breakdown 2": "swell",
                    Drop: "sustain", "Final Drop": "sustain",
                    Development: "swell" };

  // ---- build source sections ------------------------------------------------
  let bar = 0;
  const sources = RAW.map((r, i) => {
    const [label, type, bars] = r;
    const startBar = bar; bar += bars;
    return {
      srcId: i, label, type, bars,
      startBar, endBar: bar,
      peaks: genPeaks(i + 5, bars * PEAKS_PER_BAR, PROFILE[label] || "sustain"),
    };
  });
  const totalBars = bar;

  // ---- formatting -----------------------------------------------------------
  function fmtClock(bars) {
    const secs = Math.max(0, bars * BAR_DUR);
    const m = Math.floor(secs / 60), s = Math.floor(secs % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  function fmtClockMs(bars) {
    const secs = Math.max(0, bars * BAR_DUR);
    const m = Math.floor(secs / 60), s = Math.floor(secs % 60);
    const ms = Math.floor((secs % 1) * 1000);
    return `${m}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
  }
  function fmtBars(bars) {
    return bars === 1 ? "1 bar" : `${bars} bars`;
  }

  window.SONIC = {
    BPM, BEATS_PER_BAR, BEAT_DUR, BAR_DUR, PEAKS_PER_BAR,
    sources, totalBars, TYPE_HUE, TYPE_NAME,
    file: { name: "bourgie.wav", sampleRate: 44100, channels: 2, bitDepth: 16 },
    fmtClock, fmtClockMs, fmtBars,
  };
})();
