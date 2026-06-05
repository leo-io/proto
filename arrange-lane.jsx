// arrange-lane.jsx — the arrangement timeline: bar ruler, clip row with
// reorder / trim / seam-drag gestures, playhead, insert-rest buttons, and the
// source "blocks" tray. Everything snaps to bars.
const { useState: _lS, useRef: _lR, useEffect: _lE, useLayoutEffect: _lLE } = React;

function useMeasure() {
  const ref = _lR(null);
  const [w, setW] = _lS(1200);
  _lLE(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((es) => setW(es[0].contentRect.width));
    ro.observe(ref.current);
    setW(ref.current.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function BarRuler({ totalBars, pxPerBar, playheadBar }) {
  const ticks = [];
  for (let b = 0; b <= totalBars; b++) {
    const major = b % 4 === 0;
    ticks.push(
      <span key={b} className={"rul__tick" + (major ? " rul__tick--maj" : "")} style={{ left: b * pxPerBar }}>
        {major && b < totalBars && <em>{b + 1}</em>}
      </span>
    );
  }
  return (
    <div className="rul" style={{ width: totalBars * pxPerBar }}>
      {ticks}
      <span className="rul__ph" style={{ left: playheadBar * pxPerBar }} />
    </div>
  );
}

function Lane(props) {
  const { store, selected, onSelect, onClearSel, onPlayClip, playingUid, playheadBar, playing, density } = props;
  const { clips, run, preview, checkpoint } = store;
  const [host, hostW] = useMeasure();
  const totalBars = clips.reduce((s, c) => s + clipBars(c), 0);

  const pad = 24;
  const avail = Math.max(320, hostW - pad);
  const BARS_PER_ROW = 96;
  const pxPerBar = avail / BARS_PER_ROW;

  const starts = [];
  { let acc = 0; clips.forEach((c) => { starts.push(acc); acc += clipBars(c); }); }

  const [ghost, setGhost] = _lS(null);
  const [dropAt, setDropAt] = _lS(null);
  const gref = _lR({});
  const suppress = _lR(false);

  function onBodyDown(uid, e) {
    if (e.button !== 0) return;
    const idx = clips.findIndex((c) => c.uid === uid);
    gref.current = { kind: "pending", uid, idx, x0: e.clientX, y0: e.clientY, started: false };
    window.addEventListener("pointermove", onBodyMove);
    window.addEventListener("pointerup", onBodyUp);
  }
  function onBodyMove(e) {
    const g = gref.current;
    if (!g.started) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5) return;
      g.started = true; suppress.current = true;
      const c = clips[g.idx];
      g.w = clipBars(c) * pxPerBar;
      g.label = c.rest ? "Rest" : c.parts ? "Group" : c.label;
    }
    const r = host.current.getBoundingClientRect();
    const localY = e.clientY - r.top + host.current.scrollTop;
    let ins = clips.length;
    for (let i = 0; i < clips.length; i++) {
      const mid = i * 80 + 40;
      if (localY < mid) { ins = i; break; }
    }
    setDropAt(ins);
    setGhost({ label: g.label, x: e.clientX, y: e.clientY, w: g.w });
  }
  function onBodyUp() {
    const g = gref.current;
    window.removeEventListener("pointermove", onBodyMove);
    window.removeEventListener("pointerup", onBodyUp);
    if (g.started && dropAtRef.current != null) {
      let to = dropAtRef.current;
      if (to > g.idx) to -= 1;
      if (to !== g.idx) run({ type: "reorder", uid: g.uid, to });
    }
    setGhost(null); setDropAt(null);
    gref.current = {};
    setTimeout(() => { suppress.current = false; }, 0);
  }
  const dropAtRef = _lR(null); dropAtRef.current = dropAt;

  function onEdgeDown(uid, side, e) {
    if (e.button !== 0) return;
    const c = clips.find((x) => x.uid === uid);
    checkpoint();
    const g = { kind: "trim", uid, side, x0: e.clientX, off0: c.offBars || 0, bars0: c.bars };
    const move = (ev) => {
      const d = Math.round((ev.clientX - g.x0) / pxPerBar);
      if (side === "L") preview({ type: "bounds", uid, offBars: g.off0 + d, bars: g.bars0 - d });
      else preview({ type: "bounds", uid, offBars: g.off0, bars: g.bars0 + d });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    e.preventDefault();
  }

  function onSeamDown(li, e) {
    if (e.button !== 0) return;
    const L = clips[li], R = clips[li + 1];
    if (!L || !R || L.parts || R.parts || (L.reps || 1) > 1 || (R.reps || 1) > 1) return;
    checkpoint();
    const g = { x0: e.clientX, Lbars: L.bars, Roff: R.offBars || 0, Rbars: R.bars };
    const move = (ev) => {
      const d = Math.round((ev.clientX - g.x0) / pxPerBar);
      preview({ type: "bounds", uid: L.uid, offBars: L.offBars || 0, bars: g.Lbars + d });
      preview({ type: "bounds", uid: R.uid, offBars: g.Roff + d, bars: g.Rbars - d });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    e.preventDefault(); e.stopPropagation();
  }

  function clipClick(uid, e) {
    if (suppress.current) return;
    onSelect(uid, e.metaKey || e.ctrlKey || e.shiftKey);
  }

  const phIdx = clips.findIndex((c, i) => playheadBar >= starts[i] && playheadBar < starts[i] + clipBars(c));

  return (
    <div className="lane-wrap">
      <div className="lane-scroll" ref={host}>
        <div className="lane-inner">
          <div className="lane" onClick={(e) => { if (e.target.classList.contains("lane") || e.target.classList.contains("lane__grid")) onClearSel(); }}>
            <div className="lane__grid" style={{ backgroundSize: `${pxPerBar * 4}px 100%, ${pxPerBar}px 100%` }} />

            <div className="lane__row">
              {clips.map((c, i) => {
                const w = clipBars(c) * pxPerBar;
                const prog = phIdx === i ? (playheadBar - starts[i]) / clipBars(c) : -1;
                return (
                  <Clip key={c.uid} clip={c} w={w} pxPerBar={pxPerBar} density={density}
                    selected={selected.includes(c.uid)} sole={selected.length === 1 && selected[0] === c.uid}
                    isPlay={playingUid === c.uid && playing} progress={prog}
                    onBodyDown={onBodyDown} onEdgeDown={onEdgeDown}
                    onClick={(e) => clipClick(c.uid, e)}
                    onSplit={(uid, at) => run({ type: "split", uid, atBars: at })}
                    onPlay={() => onPlayClip(c.uid)}
                    onDuplicate={() => run({ type: "duplicate", uid: c.uid })}
                    onLoop={(reps) => run({ type: "loop", uid: c.uid, reps })}
                    onFade={(which) => run({ type: "fade", uid: c.uid, which })}
                    onDelete={() => run({ type: "delete", uids: [c.uid] })} />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {ghost && (
        <div className="ghost" style={{ left: ghost.x, top: ghost.y, width: Math.max(60, Math.min(220, ghost.w)) }}>{ghost.label}</div>
      )}

      <SectionTray clips={clips} onPlayClip={onPlayClip} playingUid={playingUid} playing={playing} run={run} />
    </div>
  );
}

function SectionTray({ clips, onPlayClip, playingUid, playing, run }) {
  const [dragIdx, setDragIdx] = _lS(null);
  const [dropIdx, setDropIdx] = _lS(null);
  const trayRef = _lR(null);
  const [trayW, setTrayW] = _lS(1200);

  _lE(() => {
    if (!trayRef.current) return;
    const ro = new ResizeObserver((es) => setTrayW(es[0].contentRect.width));
    ro.observe(trayRef.current);
    setTrayW(trayRef.current.clientWidth);
    return () => ro.disconnect();
  }, []);

  const totalBars = clips.reduce((s, c) => s + clipBars(c), 0);
  const pxPerBar = (trayW - 36) / Math.max(totalBars, 1);

  function onDragStart(e, idx) {
    setDragIdx(idx);
    e.dataTransfer.effectAllowed = 'move';
  }

  function onDragOver(e, idx) {
    e.preventDefault();
    setDropIdx(idx);
  }

  function onDrop(e, toIdx) {
    e.preventDefault();
    if (dragIdx !== null && dragIdx !== toIdx) {
      const clip = clips[dragIdx];
      run({ type: "reorder", uid: clip.uid, to: toIdx });
    }
    setDragIdx(null);
    setDropIdx(null);
  }

  function onDragEnd() {
    setDragIdx(null);
    setDropIdx(null);
  }

  return (
    <div className="tray" ref={trayRef}>
      <div className="tray__chips">
        {clips.map((c, idx) => {
          const isRest = !!c.rest;
          const isGroup = !!c.parts;
          const hue = isRest ? 0 : (isGroup ? 262 : window.SONIC.TYPE_HUE[c.type]);
          const T = tones(hue, isRest);
          const bars = clipBars(c);
          const w = bars * pxPerBar;
          const isPlaying = playingUid === c.uid && playing;
          return (
            <div key={c.uid}
              className={"chipx" + (dragIdx === idx ? " chipx--dragging" : "") + (dropIdx === idx ? " chipx--drop" : "") + (isPlaying ? " chipx--playing" : "")}
              style={{ "--ct": T.container, "--ca": T.accent, "--cad": T.accentDeep, "--coc": T.onContainer, flex: `0 0 ${w}px`, width: w }}
              draggable
              onDragStart={(e) => onDragStart(e, idx)}
              onDragOver={(e) => onDragOver(e, idx)}
              onDrop={(e) => onDrop(e, idx)}
              onDragEnd={onDragEnd}>
              <button className="chipx__play" onClick={() => onPlayClip(c.uid)} title={isPlaying ? "Pause" : "Play"}>
                <Icon name={isPlaying ? "pause" : "play"} size={14} fill />
              </button>
              <span className="chipx__name">{c.rest ? "Rest" : c.parts ? "Group" : c.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
window.Lane = Lane;
window.SectionTray = SectionTray;
