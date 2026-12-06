import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, MousePointerClick, Volume2, VolumeX } from 'lucide-react';
import type { LabScene, SceneObject } from '@/lib/lab-engine';

export type LabAction =
  | { type: 'drop'; objectId: string; targetId: string }   // object placed on a slot/target
  | { type: 'drag'; objectId: string }                     // object moved freely
  | { type: 'rotate'; objectId: string }
  | { type: 'join'; a: string; b: string }
  | { type: 'swap'; objectId: string }
  | { type: 'slider'; name: string };

interface Props {
  scene: LabScene;
  vars: Record<string, number>;
  heat: number;                       // 0..1 animation energy from variables
  onAction: (a: LabAction) => void;
  onVarChange: (name: string, value: number) => void;
  muted: boolean;
  onToggleMute: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function LabStage({ scene, vars, heat, onAction, onVarChange, muted, onToggleMute }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [objects, setObjects] = useState<SceneObject[]>(scene.objects);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => { setObjects(scene.objects.map(o => ({ ...o }))); setSelected(null); }, [scene]);

  // ambient animation loop (particles bobbing, water flowing, molecules jiggling)
  useEffect(() => {
    const iv = setInterval(() => setTick(x => x + 1), 90);
    return () => clearInterval(iv);
  }, []);

  const lastPos = useRef<Record<string, { x: number; y: number }>>({});

  const onPointerDown = (e: React.PointerEvent, o: SceneObject) => {
    e.stopPropagation();
    setSelected(o.id);
    const rect = areaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    lastPos.current[o.id] = { x: o.x, y: o.y };
    setDrag({ id: o.id, dx: px - o.x, dy: py - o.y, moved: false });
    if (!started) setStarted(true);
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const rect = areaRef.current?.getBoundingClientRect();
      if (!rect) return;
      const px = ((e.clientX - rect.left) / rect.width) * 100;
      const py = ((e.clientY - rect.top) / rect.height) * 100;
      setObjects(prev => prev.map(o => o.id === drag.id
        ? { ...o, x: clamp(px - drag.dx, 2, 96), y: clamp(py - drag.dy, 2, 94) }
        : o));
      setDrag(d => (d ? { ...d, moved: true } : d));
      // hover detection for slots
      const target = objects.find(o =>
        o.id !== drag.id && o.kind === 'slot' &&
        px >= o.x - 2 && px <= o.x + o.w + 2 && py >= o.y - 2 && py <= o.y + o.h + 2);
      setHoverTarget(target?.id ?? null);
    };
    const up = () => {
      if (drag.moved) {
        const dropped = objects.find(o => o.id === hoverTarget);
        const moved = objects.find(o => o.id === drag.id);
        if (dropped && moved && dropped.kind === 'slot') {
          onAction({ type: 'drop', objectId: moved.id, targetId: dropped.id });
        } else {
          onAction({ type: 'drag', objectId: drag.id });
        }
      }
      setDrag(null);
      setHoverTarget(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [drag, objects, hoverTarget, onAction]);

  const snapInto = (movedId: string, slotId: string) => {
    setObjects(prev => prev.map(o => {
      if (o.id === movedId) { const s = prev.find(p => p.id === slotId)!; return { ...o, x: s.x, y: s.y }; }
      return o;
    }));
  };

  useEffect(() => {
    if (!objects.length) return;
    // snap dropped objects into their slots (visual confirmation)
    const pairs: Array<[string, string]> = [];
    for (const o of objects) {
      const slot = objects.find(s => s.kind === 'slot' && Math.abs(s.x - o.x) < 6 && Math.abs(s.y - o.y) < 6 && s.id !== o.id && o.kind !== 'slot');
      if (slot) pairs.push([o.id, slot.id]);
    }
    for (const [movedId, slotId] of pairs) snapInto(movedId, slotId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objects.length]);

  const playSfx = useCallback((kind: 'drop' | 'correct' | 'wrong' | 'click') => {
    if (muted) return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const freq = { drop: 320, correct: 660, wrong: 180, click: 440 }[kind];
      osc.frequency.value = freq;
      osc.type = kind === 'wrong' ? 'sawtooth' : 'sine';
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
      setTimeout(() => ctx.close(), 400);
    } catch { /* audio unsupported */ }
  }, [muted]);

  const sel = objects.find(o => o.id === selected);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30">
          <MousePointerClick size={13} /> Drag objects · drop into slots · select to rotate
        </span>
        <div className="ml-auto flex gap-1.5">
          <button className="btn-ghost !p-2.5" title={muted ? 'Unmute sounds' : 'Mute sounds'} onClick={onToggleMute}>
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <button className="btn-ghost !p-2.5" title="Reset the scene" onClick={() => { setObjects(scene.objects.map(o => ({ ...o }))); setSelected(null); playSfx('click'); }}>
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      <div className="flex gap-3">
        <div
          ref={areaRef}
          className="relative flex-1 h-[380px] rounded-2xl border border-white/10 bg-ink-bg2 overflow-hidden select-none touch-none"
          onPointerDown={() => setSelected(null)}
        >
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            <SceneBackdrop scene={scene} vars={vars} tick={tick} heat={heat} objects={objects} />
          </svg>
          {objects.map(o => (
            <div
              key={o.id}
              className={`absolute cursor-grab active:cursor-grabbing transition-shadow ${selected === o.id ? 'ring-2 ring-primary-300 rounded-xl' : ''} ${o.kind === 'slot' && hoverTarget === o.id ? 'ring-2 ring-success-400 rounded-xl animate-pulse' : ''}`}
              style={{ left: `${o.x}%`, top: `${o.y}%`, width: `${o.w}%`, height: `${o.h}%` }}
              onPointerDown={e => onPointerDown(e, o)}
              onDoubleClick={() => {
                const next = (o.rot + 30) % 360;
                setObjects(prev => prev.map(p => p.id === o.id ? { ...p, rot: next } : p));
                onAction({ type: 'rotate', objectId: o.id });
                playSfx('click');
              }}
            />
          ))}
          {objects.map(o => (
            <span
              key={`label-${o.id}`}
              className="absolute pointer-events-none text-[9px] font-semibold text-ink-body/90 bg-ink-bg/70 rounded px-1 -translate-x-1/2"
              style={{ left: `${o.x + o.w / 2}%`, top: `${o.y - 3.5}%` }}
            >
              {o.kind === 'slot' ? '' : o.label}
            </span>
          ))}
        </div>

        <div className="w-44 shrink-0 space-y-3">
          {scene.variables.length > 0 && (
            <div className="rounded-xl bg-ink-card border border-white/10 p-3 space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-primary-300">Controls</p>
              {scene.variables.map(v => (
                <div key={v.name}>
                  <div className="flex justify-between text-[10px] text-ink-muted mb-0.5"><span>{v.name}</span><span>{vars[v.name] ?? v.initial}{v.unit}</span></div>
                  <input
                    type="range" min={v.min} max={v.max} step={v.step} value={vars[v.name] ?? v.initial}
                    onChange={e => { onVarChange(v.name, Number(e.target.value)); playSfx('click'); }}
                    onPointerUp={() => onAction({ type: 'slider', name: v.name })}
                    className="w-full accent-[#9F7BE0]"
                  />
                </div>
              ))}
            </div>
          )}
          <div className="rounded-xl bg-ink-card border border-white/10 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-primary-300 mb-1">Selected</p>
            {sel ? (
              <div className="space-y-1.5">
                <p className="text-sm font-semibold">{sel.label}</p>
                <p className="text-[11px] text-ink-muted">Drag to move · double-click to rotate ({sel.rot}°)</p>
              </div>
            ) : <p className="text-xs text-ink-muted">Click any object to select it.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/* Backdrop + object visuals per scene kind */
function SceneBackdrop({ scene, vars, tick, heat, objects }: {
  scene: LabScene; vars: Record<string, number>; tick: number; heat: number; objects: SceneObject[];
}) {
  const jig = (i: number, amp: number) => Math.sin(tick * 0.35 + i * 1.7) * amp * (0.4 + heat);
  switch (scene.kind) {
    case 'motion': {
      const F = vars['Force'] ?? 0, m = vars['Mass'] ?? 1, fr = vars['Friction'] ?? 0;
      const a = Math.max(0, (F - fr) / m);
      return (
        <g>
          <line x1="2" y1="82" x2="98" y2="82" stroke="rgba(189,176,214,0.5)" strokeWidth="0.8" />
          <text x="6" y="12" fill="#B69AEF" fontSize="3.8">a = (F − f)/m = ({F} − {fr})/{m} = {a.toFixed(2)} m/s²</text>
          <text x="6" y="90" fill="#71677F" fontSize="3">Energy of motion grows with speed — watch the trolley cover more ground per second.</text>
        </g>
      );
    }
    case 'circuit': {
      const V = vars['Voltage'] ?? 0, R = vars['Resistance'] ?? 1;
      const I = V / R;
      const glow = Math.min(1, I / 2);
      return (
        <g>
          <rect x="4" y="8" width="92" height="70" rx="4" fill="none" stroke="rgba(159,123,224,0.5)" strokeWidth="0.7" />
          {Array.from({ length: 10 }, (_, i) => (
            <circle key={i} cx={8 + ((i * 9.5 + tick * (0.4 + I * 0.5)) % 84)} cy={43 + Math.sin(tick * 0.3 + i) * 12} r={0.9 + glow} fill={`rgba(196,165,255,${0.3 + glow * 0.5})`} />
          ))}
          <text x="6" y="90" fill="#71677F" fontSize="3">I = V/R = {V}/{R} = {I.toFixed(2)} A — moving dots are charge carriers; their speed is the current.</text>
        </g>
      );
    }
    case 'cell':
      return (
        <g>
          {objects.filter(o => o.kind === 'membrane').map(o => (
            <ellipse key={o.id} cx={o.x + o.w / 2} cy={o.y + o.h / 2} rx={o.w / 2} ry={o.h / 2} fill="rgba(76,201,141,0.10)" stroke="#4CC98D" strokeWidth="0.8" />
          ))}
          <text x="6" y="94" fill="#71677F" fontSize="3">Drag each organelle to its labelled spot — position matters because function follows location.</text>
        </g>
      );
    case 'molecules': {
      const T = vars['Temperature'] ?? 20;
      return (
        <g>
          {Array.from({ length: 14 }, (_, i) => (
            <circle key={i} cx={12 + ((i * 6.7 + tick * (0.2 + heat * 1.4)) % 78)} cy={30 + 45 * ((i % 5) / 5) + jig(i, 3)} r="1.3" fill="rgba(196,165,255,0.55)" />
          ))}
          <text x="6" y="94" fill="#71677F" fontSize="3">At {T}°C the particles’ average speed is {T < 30 ? 'slow' : T < 70 ? 'moderate' : 'fast'} — temperature measures that motion.</text>
        </g>
      );
    }
    case 'geometry':
      return (
        <g>
          <line x1="4" y1="94" x2="96" y2="94" stroke="rgba(189,176,214,0.3)" strokeWidth="0.4" />
          <text x="6" y="90" fill="#71677F" fontSize="3">Rotation and scaling never distort a shape — they move or resize it rigidly.</text>
        </g>
      );
    case 'cycle': {
      const h = vars['Heat'] ?? 50;
      return (
        <g>
          {Array.from({ length: 8 }, (_, i) => (
            <line key={i} x1={26 + i * 2} y1={30 + ((tick * (0.3 + h / 60) + i * 7) % 40)} x2={26 + i * 2} y2={36 + ((tick * (0.3 + h / 60) + i * 7) % 40)} stroke="rgba(105,180,255,0.5)" strokeWidth="0.6" />
          ))}
          <text x="6" y="94" fill="#71677F" fontSize="3">Rising blue streaks are water vapour leaving the surface — faster when heat is higher.</text>
        </g>
      );
    }
    case 'market': {
      const ds = (vars['Demand shift'] ?? 0) / 100;
      return (
        <g>
          <line x1="8" y1="88" x2="94" y2="88" stroke="rgba(189,176,214,0.4)" strokeWidth="0.5" />
          <line x1="8" y1="10" x2="8" y2="88" stroke="rgba(189,176,214,0.4)" strokeWidth="0.5" />
          <text x="80" y="94" fill="#71677F" fontSize="3">Quantity →</text>
          <text x="1" y="9" fill="#71677F" fontSize="3">Price</text>
          <text x="30" y={20 - ds * 6} fill="#B69AEF" fontSize="3.4">Demand curve {ds >= 0 ? 'shifted right' : 'shifted left'}</text>
        </g>
      );
    }
    case 'sorting':
      return (
        <g>
          <line x1="8" y1="78" x2="92" y2="78" stroke="rgba(182,154,239,0.45)" strokeWidth="0.6" strokeDasharray="3 2" />
          <text x="6" y="90" fill="#71677F" fontSize="3">Drag and arrange items in order — compare positions step by step.</text>
        </g>
      );
    default:
      return null;
  }
}
