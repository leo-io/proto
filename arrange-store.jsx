// arrange-store.jsx — arrangement state model, bar-snapping, undo/redo history.
// A "clip" is a bar-aligned block placed in the arrangement lane.
//   { uid, srcId, label, type, offBars, bars, reps, fadeIn, fadeOut, rest, parts? }
// parts (merged/compound): [{ srcId, type, label, offBars, bars }]
const { useReducer: _useReducer, useCallback: _useCb, useRef: _useRef } = React;

let _uidN = 1;
const uid = () => "c" + _uidN++;
const snap = (b) => Math.round(b);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const REST_MAX = 64;

function srcOf(srcId) { return window.SONIC.sources[srcId]; }

// total bars of one clip (one rep) and full (with reps)
function clipUnitBars(c) {
  if (c.parts) return c.parts.reduce((s, p) => s + p.bars, 0);
  return c.bars;
}
function clipBars(c) { return clipUnitBars(c) * (c.reps || 1); }

// peak-segments for rendering a clip: [{peaks, type, label, hue, bars}]
function clipSegments(c) {
  if (c.rest) return [{ rest: true, type: "X", bars: c.bars }];
  if (c.parts) {
    return c.parts.map((p) => {
      const src = srcOf(p.srcId);
      const per = src.peaks.length / src.bars;
      const a = Math.floor(p.offBars * per), b = Math.floor((p.offBars + p.bars) * per);
      return { peaks: src.peaks.slice(a, b), type: p.type, label: p.label, hue: window.SONIC.TYPE_HUE[p.type], bars: p.bars };
    });
  }
  const src = srcOf(c.srcId);
  const per = src.peaks.length / src.bars;
  const a = Math.floor(c.offBars * per), b = Math.floor((c.offBars + c.bars) * per);
  return [{ peaks: src.peaks.slice(a, b), type: c.type, label: c.label, hue: window.SONIC.TYPE_HUE[c.type], bars: c.bars }];
}
window.clipBars = clipBars;
window.clipUnitBars = clipUnitBars;
window.clipSegments = clipSegments;

function clipFromSource(srcId) {
  const s = srcOf(srcId);
  return { uid: uid(), srcId, label: s.label, type: s.type, offBars: 0, bars: s.bars, reps: 1, fadeIn: false, fadeOut: false };
}
function restClip(bars) {
  return { uid: uid(), srcId: -1, label: "Rest", type: "X", offBars: 0, bars: clamp(snap(bars), 1, REST_MAX), reps: 1, fadeIn: false, fadeOut: false, rest: true };
}
window.clipFromSource = clipFromSource;

function initialClips() {
  return window.SONIC.sources.map((s) => clipFromSource(s.srcId));
}

function reducer(clips, a) {
  switch (a.type) {
    case "init": return initialClips();
    case "set": return a.clips;

    case "reorder": {
      const i = clips.findIndex((c) => c.uid === a.uid);
      if (i < 0) return clips;
      const next = clips.slice();
      const [m] = next.splice(i, 1);
      next.splice(clamp(a.to, 0, next.length), 0, m);
      return next;
    }

    case "bounds": { // absolute trim {uid, offBars, bars}
      return clips.map((c) => {
        if (c.uid !== a.uid || c.parts) return c;
        if (c.rest) return { ...c, bars: clamp(snap(a.bars), 1, REST_MAX) };
        const src = srcOf(c.srcId);
        const off = clamp(snap(a.offBars), 0, src.bars - 1);
        const bars = clamp(snap(a.bars), 1, src.bars - off);
        return { ...c, offBars: off, bars };
      });
    }

    case "seam": { // move boundary between two adjacent clips
      const li = clips.findIndex((c) => c.uid === a.leftUid);
      const ri = clips.findIndex((c) => c.uid === a.rightUid);
      if (li < 0 || ri < 0) return clips;
      const L = clips[li], R = clips[ri];
      if (L.parts || R.parts || (L.reps || 1) > 1 || (R.reps || 1) > 1) return clips;
      const d = snap(a.deltaBars); // +d => left grows, right shrinks
      const next = clips.slice();
      // left grows
      if (L.rest) next[li] = { ...L, bars: clamp(L.bars + d, 1, REST_MAX) };
      else {
        const src = srcOf(L.srcId);
        next[li] = { ...L, bars: clamp(L.bars + d, 1, src.bars - L.offBars) };
      }
      // right shrinks from its left edge
      if (R.rest) next[ri] = { ...R, bars: clamp(R.bars - d, 1, REST_MAX) };
      else {
        const src = srcOf(R.srcId);
        const off = clamp(R.offBars + d, 0, src.bars - 1);
        next[ri] = { ...R, offBars: off, bars: clamp(R.bars - d, 1, src.bars - off) };
      }
      return next;
    }

    case "split": { // split clip at atBars within the clip (1..unit-1)
      const i = clips.findIndex((c) => c.uid === a.uid);
      if (i < 0) return clips;
      const c = clips[i];
      if (c.parts || (c.reps || 1) > 1) return clips;
      const at = clamp(snap(a.atBars), 1, clipUnitBars(c) - 1);
      const left = { ...c, uid: uid(), bars: at, fadeOut: false };
      const right = { ...c, uid: uid(), offBars: (c.offBars || 0) + at, bars: clipUnitBars(c) - at, fadeIn: false };
      const next = clips.slice();
      next.splice(i, 1, left, right);
      return next;
    }

    case "duplicate": {
      const i = clips.findIndex((c) => c.uid === a.uid);
      if (i < 0) return clips;
      const next = clips.slice();
      next.splice(i + 1, 0, { ...clips[i], uid: uid() });
      return next;
    }

    case "loop": return clips.map((c) => c.uid === a.uid ? { ...c, reps: clamp(a.reps, 1, 8) } : c);

    case "fade": return clips.map((c) => c.uid === a.uid ? { ...c, [a.which]: !c[a.which] } : c);

    case "delete": {
      const set = new Set(a.uids);
      return clips.filter((c) => !set.has(c.uid));
    }

    case "insertRest": {
      const next = clips.slice();
      next.splice(clamp(a.index, 0, next.length), 0, restClip(a.bars || 4));
      return next;
    }

    case "addSource": {
      const next = clips.slice();
      next.splice(a.index == null ? next.length : clamp(a.index, 0, next.length), 0, clipFromSource(a.srcId));
      return next;
    }

    case "merge": {
      const order = clips.map((c) => c.uid).filter((u) => a.uids.includes(u));
      if (order.length < 2) return clips;
      const sel = order.map((u) => clips.find((c) => c.uid === u));
      const parts = [];
      sel.forEach((c) => {
        const reps = c.reps || 1;
        const segs = c.parts || [{ srcId: c.srcId, type: c.type, label: c.label, offBars: c.offBars, bars: c.bars }];
        for (let r = 0; r < reps; r++) parts.push(...segs.map((p) => ({ ...p })));
      });
      const firstIdx = Math.min(...sel.map((c) => clips.indexOf(c)));
      const merged = { uid: uid(), srcId: -1, label: "Group", type: parts[0].type, offBars: 0, bars: 0, reps: 1, fadeIn: false, fadeOut: false, parts };
      const set = new Set(a.uids);
      const next = [];
      clips.forEach((c, idx) => {
        if (idx === firstIdx) next.push(merged);
        if (!set.has(c.uid)) next.push(c);
      });
      return next;
    }

    default: return clips;
  }
}

// History wrapper: checkpoint() before a drag gesture; run() commits a discrete
// action; preview() applies live (no history) during drags.
function useArrangement() {
  const past = _useRef([]);
  const future = _useRef([]);
  const [clips, rawDispatch] = _useReducer(reducer, undefined, () => {
    try {
      const saved = JSON.parse(localStorage.getItem("sonic_arr") || "null");
      if (saved && Array.isArray(saved) && saved.length) {
        _uidN = Math.max(_uidN, ...saved.map((c) => parseInt(String(c.uid).slice(1)) || 0)) + 1;
        return saved;
      }
    } catch (e) {}
    return initialClips();
  });
  const [, force] = _useReducer((x) => x + 1, 0);
  const clipsRef = _useRef(clips); clipsRef.current = clips;

  const persist = (c) => { try { localStorage.setItem("sonic_arr", JSON.stringify(c)); } catch (e) {} };

  const apply = (action, pushHistory) => {
    const before = clipsRef.current;
    const after = reducer(before, action);
    if (after === before) return;
    if (pushHistory) { past.current.push(before); future.current = []; }
    rawDispatch({ type: "set", clips: after });
    persist(after);
  };

  const run = _useCb((action) => apply(action, true), []);
  const preview = _useCb((action) => apply(action, false), []);
  const checkpoint = _useCb(() => { past.current.push(clipsRef.current); future.current = []; force(); }, []);

  const undo = _useCb(() => {
    if (!past.current.length) return;
    future.current.push(clipsRef.current);
    const prev = past.current.pop();
    rawDispatch({ type: "set", clips: prev }); persist(prev); force();
  }, []);
  const redo = _useCb(() => {
    if (!future.current.length) return;
    past.current.push(clipsRef.current);
    const nxt = future.current.pop();
    rawDispatch({ type: "set", clips: nxt }); persist(nxt); force();
  }, []);
  const reset = _useCb(() => { past.current.push(clipsRef.current); future.current = []; const init = initialClips(); rawDispatch({ type: "set", clips: init }); persist(init); force(); }, []);

  return { clips, run, preview, checkpoint, undo, redo, reset,
    canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}
window.useArrangement = useArrangement;
