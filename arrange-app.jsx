// arrange-app.jsx — wires store + playback engine + selection + tweaks.
const { useState: aS, useEffect: aE, useRef: aR, useMemo: aM } = React;

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "density": "regular",
  "accent": "#5b54d6",
  "grid": true
}/*EDITMODE-END*/;

function App() {
  const D = window.SONIC;
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  const store = useArrangement();
  const { clips } = store;

  const [selected, setSelected] = aS([]);
  const [showPreview, setShowPreview] = aS(false);
  const [playing, setPlaying] = aS(false);
  const [loopOn, setLoopOn] = aS(false);
  const [volume, setVolume] = aS(80);
  const [playheadBar, setPlayheadBar] = aS(() => {
    const v = parseFloat(localStorage.getItem("sonic_ph")); return isNaN(v) ? 0 : v;
  });
  const stopAt = aR(Infinity);

  const totalBars = aM(() => clips.reduce((s, c) => s + clipBars(c), 0), [clips]);
  const starts = aM(() => { const a = []; let acc = 0; clips.forEach((c) => { a.push(acc); acc += clipBars(c); }); return a; }, [clips]);
  const phIdx = clips.findIndex((c, i) => playheadBar >= starts[i] && playheadBar < starts[i] + clipBars(c));
  const playingUid = phIdx >= 0 ? clips[phIdx].uid : null;
  const currentLabel = phIdx >= 0 ? (clips[phIdx].rest ? "Rest" : clips[phIdx].parts ? "Group" : clips[phIdx].label) : null;

  // playback loop (playhead measured in bars)
  const raf = aR(0), last = aR(0);
  aE(() => {
    if (!playing) return;
    last.current = performance.now();
    const tick = (now) => {
      const dt = (now - last.current) / 1000; last.current = now;
      setPlayheadBar((p) => {
        let np = p + dt / D.BAR_DUR;
        if (np >= stopAt.current) {
          if (loopOn && stopAt.current >= totalBars - 1e-6) return 0;
          setPlaying(false); return Math.min(np, stopAt.current);
        }
        if (np >= totalBars) { if (loopOn) return 0; setPlaying(false); return totalBars; }
        return np;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, loopOn, totalBars]);

  aE(() => { localStorage.setItem("sonic_ph", String(playheadBar)); }, [playheadBar]);
  aE(() => { document.documentElement.dataset.density = t.density; document.documentElement.style.setProperty("--primary", t.accent); document.documentElement.dataset.grid = t.grid ? "on" : "off"; }, [t.density, t.accent, t.grid]);

  function playPause() { stopAt.current = totalBars; setPlaying((p) => !p); }
  function stop() { setPlaying(false); setPlayheadBar(0); }
  function seek(bar) { setPlayheadBar(clamp(bar, 0, totalBars)); }
  function playClip(uid) {
    const i = clips.findIndex((c) => c.uid === uid);
    if (i < 0) return;
    if (playingUid === uid && playing) { setPlaying(false); return; }
    setPlayheadBar(starts[i]); stopAt.current = starts[i] + clipBars(clips[i]); setPlaying(true);
  }

  function selectClip(uid, additive) {
    setSelected((s) => additive ? (s.includes(uid) ? s.filter((x) => x !== uid) : [...s, uid]) : (s.length === 1 && s[0] === uid ? [] : [uid]));
  }
  const clearSel = () => setSelected([]);

  // keep selection valid as clips change
  aE(() => { setSelected((s) => s.filter((u) => clips.some((c) => c.uid === u))); }, [clips]);

  function deleteSel() { if (selected.length) { store.run({ type: "delete", uids: selected }); setSelected([]); } }
  function mergeSel() { if (selected.length >= 2) { store.run({ type: "merge", uids: selected }); setSelected([]); } }
  function dupSel() { selected.slice().reverse().forEach((u) => store.run({ type: "duplicate", uid: u })); }

  // keyboard
  aE(() => {
    const onKey = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.code === "Space") { e.preventDefault(); playPause(); }
      else if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); store.redo(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && selected.length) { e.preventDefault(); deleteSel(); }
      else if (e.key === "Escape") { clearSel(); setShowPreview(false); }
      else if (e.key === "ArrowLeft") setPlayheadBar((p) => clamp(Math.round(p) - 1, 0, totalBars));
      else if (e.key === "ArrowRight") setPlayheadBar((p) => clamp(Math.round(p) + 1, 0, totalBars));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, totalBars, playing]);

  const selectedClips = aM(() => clips.filter((c) => selected.includes(c.uid)), [clips, selected]);

  return (
    <div className="app">
      <AppBar onUndo={store.undo} onRedo={store.redo} canUndo={store.canUndo} canRedo={store.canRedo}
        onReset={() => { store.reset(); setSelected([]); }} totalBars={totalBars} />

      <Lane store={store} selected={selected} onSelect={selectClip} onClearSel={clearSel}
        onPlayClip={playClip} playingUid={playingUid} playheadBar={playheadBar} playing={playing}
        density={t.density} />

      <Transport playing={playing} playheadBar={playheadBar} totalBars={totalBars}
        onPlayPause={playPause} onStop={stop} onSeek={seek}
        loopOn={loopOn} onLoop={() => setLoopOn((l) => !l)}
        volume={volume} setVolume={setVolume} currentLabel={currentLabel} />

      {selected.length >= 2 && (
        <SelectionBar count={selected.length}
          onPreview={() => setShowPreview(true)} onMerge={mergeSel}
          onDuplicate={dupSel} onDelete={deleteSel} onClear={clearSel} />
      )}

      {showPreview && selectedClips.length > 0 && (
        <PreviewModal clips={selectedClips} onClose={() => setShowPreview(false)} />
      )}

      <TweaksUI t={t} setTweak={setTweak} />
    </div>
  );
}

function TweaksUI({ t, setTweak }) {
  return (
    <TweaksPanel title="Tweaks">
      <TweakSection label="Layout" />
      <TweakRadio label="Density" value={t.density} options={["compact", "regular", "comfy"]} onChange={(v) => setTweak("density", v)} />
      <TweakToggle label="Bar grid" value={t.grid} onChange={(v) => setTweak("grid", v)} />
      <TweakSection label="Theme" />
      <TweakColor label="Accent" value={t.accent}
        options={["#5b54d6", "#1f8a8a", "#c2570f", "#9333a8"]}
        onChange={(v) => setTweak("accent", v)} />
    </TweaksPanel>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
