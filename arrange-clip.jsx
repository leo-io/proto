// arrange-clip.jsx — a single arrangement clip: waveform, header, inline action
// cluster (revealed on select), edge trim handles, in-clip split targeting.
const { useState: _cS, useRef: _cR } = React;

function ClipControls({ clip, onPlay, isPlay, onSplitArm, splitArmed, onDuplicate, onLoop, onFade, onDelete, onMerge, canSplit }) {
  const reps = clip.reps || 1;
  return (
    <div className="clip__bar" onPointerDown={(e) => e.stopPropagation()}>
      <button className="cbtn" title={isPlay ? "Pause" : "Preview"} onClick={onPlay}>
        <Icon name={isPlay ? "pause" : "play"} size={16} fill />
      </button>
      <span className="cbtn__sep" />
      {canSplit && (
        <button className={"cbtn" + (splitArmed ? " cbtn--armed" : "")} title="Split at bar" onClick={onSplitArm}>
          <Icon name="split" size={16} />
        </button>
      )}
      <button className="cbtn" title="Duplicate" onClick={onDuplicate}><Icon name="duplicate" size={16} /></button>
      <div className="cloop" title="Repeat / loop">
        <button className="cloop__b" onClick={() => onLoop(reps - 1)} disabled={reps <= 1}>−</button>
        <span className="cloop__n">×{reps}</span>
        <button className="cloop__b" onClick={() => onLoop(reps + 1)} disabled={reps >= 8}>+</button>
      </div>
      <span className="cbtn__sep" />
      <button className={"cbtn" + (clip.fadeIn ? " cbtn--on" : "")} title="Fade in" onClick={() => onFade("fadeIn")}>
        <span style={{ display: "inline-flex", transform: "scaleX(-1)" }}><Icon name="fade" size={16} /></span>
      </button>
      <button className={"cbtn" + (clip.fadeOut ? " cbtn--on" : "")} title="Fade out" onClick={() => onFade("fadeOut")}>
        <Icon name="fade" size={16} />
      </button>
      <span className="cbtn__sep" />
      <button className="cbtn cbtn--danger" title="Delete" onClick={onDelete}><Icon name="trash" size={16} /></button>
    </div>
  );
}

function Clip(props) {
  const { clip, w, pxPerBar, selected, sole, isPlay, progress, density,
    onBodyDown, onEdgeDown, onClick, onSplit, onPlay, onDuplicate, onLoop, onFade, onDelete } = props;
  const [splitArmed, setSplitArmed] = _cS(false);
  const [splitBar, setSplitBar] = _cS(null);
  const ref = _cR(null);

  const segs = clipSegments(clip);
  const unit = clipUnitBars(clip);
  const reps = clip.reps || 1;
  const isRest = !!clip.rest;
  const isGroup = !!clip.parts;
  const frameType = isGroup ? "G" : clip.type;
  const frameHue = isRest ? 0 : (isGroup ? 262 : window.SONIC.TYPE_HUE[clip.type]);
  const T = tones(frameHue, isRest);
  const canTrim = !isGroup;
  const canSplit = !isGroup && reps === 1 && unit > 1;

  const wide = w > 86;
  const showWave = w > 26 && !isRest;

  const style = {
    flex: `0 0 ${w}px`, width: w,
    "--ct": T.container, "--cth": T.containerHi, "--ca": T.accent,
    "--cad": T.accentDeep, "--coc": T.onContainer,
  };

  function bodyMove(e) {
    if (!splitArmed || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const frac = clamp01((e.clientX - r.left) / r.width);
    const b = clamp(Math.round(frac * unit), 1, unit - 1);
    setSplitBar(b);
  }
  function bodyClick(e) {
    if (splitArmed && splitBar != null) {
      e.stopPropagation();
      onSplit(clip.uid, splitBar);
      setSplitArmed(false); setSplitBar(null);
      return;
    }
    onClick(e);
  }

  return (
    <div ref={ref}
      className={"clip" + (selected ? " clip--sel" : "") + (isPlay ? " clip--play" : "") +
        (isRest ? " clip--rest" : "") + (isGroup ? " clip--group" : "") + (splitArmed ? " clip--split" : "")}
      style={style}
      onPointerDown={(e) => { if (!splitArmed) onBodyDown(clip.uid, e); }}
      onMouseMove={bodyMove}
      onClick={bodyClick}>

      {/* header */}
      <div className="clip__hd">
        <span className="clip__name" style={{ color: T.onContainer }}>
          {isRest ? "Rest" : isGroup ? `Group · ${segs.length}` : clip.label}
        </span>
        {wide && <span className="clip__len">{reps > 1 ? `${unit}×${reps}` : `${unit} bar${unit > 1 ? "s" : ""}`}</span>}
      </div>

      {/* waveform / rest body */}
      <div className="clip__wave">
        {isRest ? (
          <div className="clip__restbody"><span /></div>
        ) : showWave ? (
          <div className="clip__segs">
            {segs.map((s, i) => {
              const segHue = window.SONIC.TYPE_HUE[s.type];
              const st = tones(segHue, false);
              const count = Math.max(4, Math.round((s.bars / unit) * Math.min(360, Math.round(w / 3.2))));
              // progress within whole clip mapped to this segment
              let segProg = -1;
              if (isPlay && progress >= 0) {
                const start = segs.slice(0, i).reduce((a, x) => a + x.bars, 0) / unit;
                const end = start + s.bars / unit;
                const repProg = (progress * reps) % 1;
                segProg = repProg <= start ? -1 : repProg >= end ? 1 : (repProg - start) / (end - start);
                if (segProg < 0 && !(repProg > start)) segProg = -1;
              }
              return (
                <div key={i} className="clip__seg" style={{ flex: `${s.bars} 1 0`, borderRight: isGroup && i < segs.length - 1 ? "1px solid rgba(255,255,255,.55)" : "none" }}>
                  <WaveBars peaks={s.peaks} tone={st} count={count}
                    progress={segProg} fade={{ in: i === 0 && clip.fadeIn, out: i === segs.length - 1 && clip.fadeOut }} />
                </div>
              );
            })}
          </div>
        ) : null}

        {/* bar and beat markers */}
        <div className="clip__markers">
          {Array.from({ length: unit * reps }, (_, barIdx) => (
            <React.Fragment key={`bar-${barIdx}`}>
              <span className="clip__marker clip__marker--bar" style={{ left: `${(barIdx / (unit * reps)) * 100}%` }} />
              {barIdx < unit * reps && [1, 2, 3].map(beat => (
                <span key={`beat-${barIdx}-${beat}`} className="clip__marker clip__marker--beat"
                  style={{ left: `${((barIdx + beat / 4) / (unit * reps)) * 100}%` }} />
              ))}
            </React.Fragment>
          ))}
        </div>

        {/* loop rep dividers */}
        {reps > 1 && Array.from({ length: reps - 1 }, (_, i) => (
          <span key={i} className="clip__rep" style={{ left: `${((i + 1) / reps) * 100}%` }} />
        ))}

        {/* split target line */}
        {splitArmed && splitBar != null && (
          <span className="clip__splitline" style={{ left: `${(splitBar / unit) * 100}%` }}>
            <em>{splitBar}</em>
          </span>
        )}

        {/* hover preview play (when not selected) */}
        {!selected && !isRest && wide && (
          <button className="clip__hoverplay" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onPlay(); }} title="Preview">
            <Icon name={isPlay ? "pause" : "play"} size={18} fill />
          </button>
        )}
      </div>

      {/* trim edges */}
      {canTrim && <span className="clip__edge clip__edge--l" onPointerDown={(e) => { e.stopPropagation(); onEdgeDown(clip.uid, "L", e); }} />}
      {canTrim && <span className="clip__edge clip__edge--r" onPointerDown={(e) => { e.stopPropagation(); onEdgeDown(clip.uid, "R", e); }} />}

      {/* sole selection → inline action cluster floats above */}
      {sole && (
        <ClipControls clip={clip} isPlay={isPlay} splitArmed={splitArmed} canSplit={canSplit}
          onPlay={(e) => { e.stopPropagation(); onPlay(); }}
          onSplitArm={(e) => { e.stopPropagation(); setSplitArmed((s) => !s); setSplitBar(null); }}
          onDuplicate={(e) => { e.stopPropagation(); onDuplicate(); }}
          onLoop={(r) => onLoop(clamp(r, 1, 8))}
          onFade={(which) => onFade(which)}
          onDelete={(e) => { e.stopPropagation(); onDelete(); }} />
      )}
    </div>
  );
}
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
window.Clip = Clip;
window.ClipControls = ClipControls;
