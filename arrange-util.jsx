// arrange-util.jsx — color (oklch→sRGB), M3 tonal tones per section type,
// waveform renderer, play glyph, icon set. Exports to window.
const { useMemo: _useMemo } = React;

// shared math helpers (referenced bare across Babel files via the global object)
window.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
window.clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---- oklch -> sRGB --------------------------------------------------------
function oklchToRgb(L, C, Hdeg) {
  const h = (Hdeg * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  let bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const toG = (c) => { c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.max(0, Math.min(1, c)); };
  return `rgb(${Math.round(toG(r) * 255)}, ${Math.round(toG(g) * 255)}, ${Math.round(toG(bb) * 255)})`;
}

// M3-style tonal container set for a section type hue.
function tones(hue, isRest) {
  const C = isRest ? 0 : 0.11;
  const Cs = isRest ? 0 : 0.16;
  return {
    container:    oklchToRgb(0.945, C * 0.62, hue),
    containerHi:  oklchToRgb(0.905, C, hue),
    accent:       oklchToRgb(0.60,  Cs, hue),
    accentDeep:   oklchToRgb(0.50,  Cs, hue),
    onContainer:  oklchToRgb(0.40,  Cs * 0.85, hue),
    wave:         oklchToRgb(0.66,  Cs * 0.95, hue),
    wavePlayed:   oklchToRgb(0.46,  Cs, hue),
    waveFaint:    oklchToRgb(0.80,  C * 0.7, hue),
  };
}
window.oklchToRgb = oklchToRgb;
window.tones = tones;

// ---- downsample -----------------------------------------------------------
function downsample(peaks, n) {
  if (!peaks || !peaks.length || n <= 0) return [];
  const out = new Array(n);
  const step = peaks.length / n;
  for (let i = 0; i < n; i++) {
    let mx = 0;
    const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step));
    for (let j = a; j < b && j < peaks.length; j++) if (peaks[j] > mx) mx = peaks[j];
    out[i] = mx;
  }
  return out;
}
window.downsample = downsample;

// ---- waveform (centered bars, fills parent height) -----------------------
// progress: 0..1 played fraction, or -1 if not active. fade: {in,out} bools.
function WaveBars({ peaks, tone, count, progress = -1, fade }) {
  const bars = _useMemo(() => downsample(peaks, count), [peaks, count]);
  return (
    <div className="wv">
      {bars.map((p, i) => {
        const frac = (i + 0.5) / count;
        let col;
        if (progress < 0) col = tone.wave;
        else if (frac <= progress) col = tone.wavePlayed;
        else col = tone.waveFaint;
        let h = Math.max(4, p * 92);
        if (fade) {
          if (fade.in && frac < 0.28) h *= 0.22 + (frac / 0.28) * 0.78;
          if (fade.out && frac > 0.72) h *= 0.22 + ((1 - frac) / 0.28) * 0.78;
        }
        return <span key={i} className="wv__bar" style={{ height: h + "%", background: col }} />;
      })}
    </div>
  );
}
window.WaveBars = WaveBars;

// ---- icons (M3 rounded, 24 grid, strokes) ---------------------------------
const Ico = ({ d, fill, size = 18, sw = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"}
    stroke={fill ? "none" : "currentColor"} strokeWidth={sw} strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const ICONS = {
  play:   (p) => <Ico {...p} fill d={<path d="M8 5.5v13l11-6.5z" />} />,
  pause:  (p) => <Ico {...p} fill d={<g><rect x="6.5" y="5" width="3.6" height="14" rx="1.1" /><rect x="13.9" y="5" width="3.6" height="14" rx="1.1" /></g>} />,
  stop:   (p) => <Ico {...p} fill d={<rect x="6" y="6" width="12" height="12" rx="2.4" />} />,
  split:  (p) => <Ico {...p} d={<g><path d="M12 3v18" /><path d="M7 8 4 12l3 4" /><path d="M17 8l3 4-3 4" /></g>} />,
  duplicate: (p) => <Ico {...p} d={<g><rect x="9" y="9" width="11" height="11" rx="2.4" /><path d="M5 15V5.8C5 5.4 5.4 5 5.8 5H15" /></g>} />,
  loop:   (p) => <Ico {...p} d={<g><path d="M4 9a5 5 0 0 1 5-5h7l-2.5-2.5M20 15a5 5 0 0 1-5 5H8l2.5 2.5" /></g>} />,
  trash:  (p) => <Ico {...p} d={<g><path d="M4 7h16" /><path d="M9 7V4.8c0-.4.4-.8.8-.8h4.4c.4 0 .8.4.8.8V7" /><path d="M6 7l1 12.2c0 .4.4.8.8.8h8.4c.4 0 .8-.4.8-.8L18 7" /></g>} />,
  fade:   (p) => <Ico {...p} d={<g><path d="M3 19h18" /><path d="M3 19 21 6" /></g>} />,
  merge:  (p) => <Ico {...p} d={<g><path d="M4 6h6c2 0 3 1 5 3l4 3" /><path d="M4 18h6c2 0 3-1 5-3" /><path d="M16 9l3 3-3 3" /></g>} />,
  add:    (p) => <Ico {...p} d={<g><path d="M12 5v14M5 12h14" /></g>} />,
  close:  (p) => <Ico {...p} d={<g><path d="M6 6l12 12M18 6 6 18" /></g>} />,
  undo:   (p) => <Ico {...p} d={<g><path d="M9 7 4 12l5 5" /><path d="M4 12h11a5 5 0 0 1 0 10h-1" /></g>} />,
  redo:   (p) => <Ico {...p} d={<g><path d="m15 7 5 5-5 5" /><path d="M20 12H9a5 5 0 0 0 0 10h1" /></g>} />,
  export: (p) => <Ico {...p} d={<g><path d="M12 3v12" /><path d="m8 7 4-4 4 4" /><path d="M5 14v4.2c0 .4.4.8.8.8h12.4c.4 0 .8-.4.8-.8V14" /></g>} />,
  reset:  (p) => <Ico {...p} d={<g><path d="M4 5v5h5" /><path d="M4.5 10a8 8 0 1 1-1 5" /></g>} />,
  grid:   (p) => <Ico {...p} d={<g><path d="M3 12h18M3 7h18M3 17h18" /></g>} sw={1.6} />,
};
function Icon({ name, size = 18, fill = false }) {
  const C = ICONS[name];
  return C ? C({ size, fill }) : null;
}
window.Icon = Icon;
