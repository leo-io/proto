// arrange-chrome.jsx — top app bar, bottom transport, multi-select action bar,
// group-preview modal.
const { useRef: _hR, useState: _hS, useEffect: _hE } = React;
const _S = () => window.SONIC;

function AppBar({ onUndo, onRedo, canUndo, canRedo, onReset, totalBars }) {
  return (
    <header className="appbar">
      <div className="appbar__brand">
        <span className="brand__mark" />
        <span className="brand__name">Sonic</span>
        <span className="brand__tag">Arranger</span>
      </div>
      <div className="appbar__meta">
        <span className="meta__file">{_S().file.name}</span>
        <span className="meta__dot">·</span>
        <span>{_S().BPM} BPM</span>
        <span className="meta__dot">·</span>
        <span>{_S().fmtClock(totalBars)}</span>
      </div>
      <div className="appbar__actions">
        <button className="iconbtn" onClick={onUndo} disabled={!canUndo} title="Undo"><Icon name="undo" size={18} /></button>
        <button className="iconbtn" onClick={onRedo} disabled={!canRedo} title="Redo"><Icon name="redo" size={18} /></button>
        <button className="textbtn" onClick={onReset} title="Reset to detected structure"><Icon name="reset" size={16} /> Reset</button>
        <button className="fbtn" title="Export arrangement"><Icon name="export" size={17} /> Export</button>
      </div>
    </header>
  );
}
window.AppBar = AppBar;

function Transport({ playing, playheadBar, totalBars, onPlayPause, onStop, onSeek, loopOn, onLoop, volume, setVolume, currentLabel }) {
  const ref = _hR(null);
  function seek(e) {
    const r = ref.current.getBoundingClientRect();
    const frac = clamp((e.clientX - r.left) / r.width, 0, 1);
    onSeek(frac * totalBars);
  }
  const frac = totalBars ? playheadBar / totalBars : 0;
  return (
    <footer className="transport">
      <div className="tp__controls">
        <button className="tp__play" onClick={onPlayPause} title={playing ? "Pause" : "Play"}><Icon name={playing ? "pause" : "play"} size={20} fill /></button>
        <button className={"tp__loop" + (loopOn ? " tp__loop--on" : "")} onClick={onLoop} title="Loop arrangement"><Icon name="loop" size={18} /></button>
      </div>
      <div className="tp__time">
        <span className="tp__cur">{_S().fmtClockMs(playheadBar)}</span>
        <span className="tp__sep">/</span>
        <span className="tp__tot">{_S().fmtClock(totalBars)}</span>
      </div>
      <div className="tp__bar" ref={ref}
        onPointerDown={(e) => { seek(e); const mv = (ev) => seek(ev); const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); }}>
        <div className="tp__fill" style={{ width: frac * 100 + "%" }} />
        <div className="tp__head" style={{ left: frac * 100 + "%" }} />
      </div>
      <div className="tp__now">
        <span className="tp__now-l">{loopOn ? "LOOP" : "PLAYING"}</span>
        <span className="tp__now-n">{currentLabel || "—"}</span>
      </div>
      <div className="tp__snap" title="All edits snap to bars"><Icon name="grid" size={15} /> Bars</div>
    </footer>
  );
}
window.Transport = Transport;

function SelectionBar({ count, onPreview, onMerge, onDuplicate, onDelete, onClear }) {
  return (
    <div className="selbar">
      <button className="selbar__x" onClick={onClear} title="Clear selection"><Icon name="close" size={16} /></button>
      <span className="selbar__n">{count} selected</span>
      <span className="selbar__sep" />
      <button className="selbar__b selbar__b--primary" onClick={onPreview}><Icon name="play" size={15} fill /> Preview sequence</button>
      <button className="selbar__b" onClick={onMerge} disabled={count < 2}><Icon name="merge" size={16} /> Merge</button>
      <button className="selbar__b" onClick={onDuplicate}><Icon name="duplicate" size={16} /> Duplicate</button>
      <button className="selbar__b selbar__b--danger" onClick={onDelete}><Icon name="trash" size={16} /> Delete</button>
    </div>
  );
}
window.SelectionBar = SelectionBar;

// --- Group preview modal: plays the selected clips in order ----------------
function PreviewModal({ clips, onClose }) {
  const [phBar, setPhBar] = _hS(0);
  const [playing, setPlaying] = _hS(true);
  const raf = _hR(0), last = _hR(0);
  const total = clips.reduce((s, c) => s + clipBars(c), 0);
  const BAR = _S().BAR_DUR;

  _hE(() => {
    if (!playing) return;
    last.current = performance.now();
    const tick = (now) => {
      const dt = (now - last.current) / 1000; last.current = now;
      setPhBar((p) => { let np = p + dt / BAR; if (np >= total) np = 0; return np; });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, total]);

  const starts = []; { let a = 0; clips.forEach((c) => { starts.push(a); a += clipBars(c); }); }
  const phIdx = clips.findIndex((c, i) => phBar >= starts[i] && phBar < starts[i] + clipBars(c));

  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal__hd">
          <div>
            <div className="modal__title">Sequence preview</div>
            <div className="modal__sub">{clips.length} blocks · {_S().fmtClock(total)} · plays in arrangement order</div>
          </div>
          <button className="iconbtn" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <div className="modal__lane">
          {clips.map((c, i) => {
            const hue = c.rest ? 0 : (c.parts ? 262 : _S().TYPE_HUE[c.type]);
            const T = tones(hue, !!c.rest);
            const segs = clipSegments(c);
            const prog = phIdx === i ? (phBar - starts[i]) / clipBars(c) : -1;
            const w = Math.max(46, (clipBars(c) / total) * 760);
            return (
              <div key={c.uid} className={"pclip" + (phIdx === i ? " pclip--on" : "")} style={{ flex: `${clipBars(c)} 1 0`, minWidth: 40, "--ct": T.container, "--ca": T.accent, "--coc": T.onContainer }}>
                <span className="pclip__name">{c.rest ? "Rest" : c.parts ? "Group" : c.label}</span>
                <div className="pclip__wave" style={{ height: 48 }}>
                  {c.rest ? <div className="clip__restbody"><span /></div> :
                    <div className="clip__segs">{segs.map((s, j) => {
                      const st = tones(_S().TYPE_HUE[s.type], false);
                      return <div key={j} className="clip__seg" style={{ flex: `${s.bars} 1 0` }}><WaveBars peaks={s.peaks} tone={st} count={Math.max(8, Math.round(w / 4))} height={48} progress={phIdx === i ? prog : -1} /></div>;
                    })}</div>}
                </div>
              </div>
            );
          })}
          <div className="modal__ph" style={{ left: `${(phBar / total) * 100}%` }} />
        </div>
        <div className="modal__ctrl">
          <button className="tp__play" onClick={() => setPlaying((p) => !p)}><Icon name={playing ? "pause" : "play"} size={20} fill /></button>
          <button className="tp__stop" onClick={() => { setPhBar(0); setPlaying(false); }}><Icon name="stop" size={15} fill /></button>
          <span className="modal__time">{_S().fmtClockMs(phBar)} / {_S().fmtClock(total)}</span>
          <span style={{ flex: 1 }} />
          <span className="modal__hint">Tip: Merge these into one block from the selection bar.</span>
        </div>
      </div>
    </div>
  );
}
window.PreviewModal = PreviewModal;
