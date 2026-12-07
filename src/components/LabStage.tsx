import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn, ZoomOut, Maximize2, Pause, Play, Eye, EyeOff,
  RotateCcw, Move, RotateCw, DoorOpen, CheckCircle2,
} from 'lucide-react';
import type { FlowStream, LabComponent, LabEnvironment, SvgPrimitive } from '@/lib/lab-engine';

export interface ComponentRuntimeState {
  offsetX: number; // in SVG units (0..1000)
  offsetY: number; // in SVG units (0..620)
  rotation: number;
  isOpen: boolean;
}

interface Props {
  environment: LabEnvironment;
  vars: Record<string, number>;
  selectedId: string | null;
  componentStates: Record<string, ComponentRuntimeState>;
  solvedObjectIds: string[];
  onSelectComponent: (componentId: string) => void;
  onUpdateComponentState: (componentId: string, patch: Partial<ComponentRuntimeState>) => void;
  onResetScene: () => void;
  onVarChange: (name: string, value: number) => void;
}

const VIEW_W = 1000;
const VIEW_H = 620;

export default function LabStage({
  environment,
  vars,
  selectedId,
  componentStates,
  solvedObjectIds,
  onSelectComponent,
  onUpdateComponentState,
  onResetScene,
  onVarChange,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showLabels, setShowLabels] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const panDragRef = useRef<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null);
  const objDragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origOffsetX: number;
    origOffsetY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [environment.title]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setTick(t => t + dt);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toSvgDelta = useCallback(
    (dxPx: number, dyPx: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return { dx: 0, dy: 0 };
      return {
        dx: (dxPx / rect.width) * (VIEW_W / zoom),
        dy: (dyPx / rect.height) * (VIEW_H / zoom),
      };
    },
    [zoom],
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (objDragRef.current) {
        const d = objDragRef.current;
        const dxPx = e.clientX - d.startClientX;
        const dyPx = e.clientY - d.startClientY;
        if (Math.hypot(dxPx, dyPx) > 4) {
          d.moved = true;
        }
        if (d.moved) {
          const { dx, dy } = toSvgDelta(dxPx, dyPx);
          onUpdateComponentState(d.id, {
            offsetX: Math.max(-360, Math.min(360, d.origOffsetX + dx)),
            offsetY: Math.max(-220, Math.min(220, d.origOffsetY + dy)),
          });
        }
        return;
      }
      if (panDragRef.current) {
        const p = panDragRef.current;
        const { dx, dy } = toSvgDelta(e.clientX - p.startX, e.clientY - p.startY);
        setPan({
          x: Math.max(-340, Math.min(340, p.origPanX + dx)),
          y: Math.max(-220, Math.min(220, p.origPanY + dy)),
        });
      }
    };

    const onUp = () => {
      if (objDragRef.current) {
        const d = objDragRef.current;
        objDragRef.current = null;
        if (!d.moved) {
          onSelectComponent(d.id);
        }
      }
      panDragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [onSelectComponent, onUpdateComponentState, toSvgDelta]);

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleComponentPointerDown = (e: React.PointerEvent, comp: LabComponent) => {
    e.stopPropagation();
    const state = componentStates[comp.id] ?? {
      offsetX: 0,
      offsetY: 0,
      rotation: comp.initialRotation ?? 0,
      isOpen: comp.initialOpen ?? true,
    };
    if (comp.canMove) {
      objDragRef.current = {
        id: comp.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origOffsetX: state.offsetX,
        origOffsetY: state.offsetY,
        moved: false,
      };
    } else {
      onSelectComponent(comp.id);
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > 0) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        setZoom(z => Number(Math.min(2.6, Math.max(0.75, z * factor)).toFixed(2)));
      }
    };
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => el.removeEventListener('wheel', onWheelNative);
  }, []);

  const viewBoxStr = useMemo(() => {
    const vw = VIEW_W / zoom;
    const vh = VIEW_H / zoom;
    const vx = (VIEW_W - vw) / 2 - pan.x;
    const vy = (VIEW_H - vh) / 2 - pan.y;
    return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
  }, [zoom, pan]);

  const gradId = useMemo(
    () => `lab-bg-${Math.abs(environment.title.split('').reduce((a, c) => a + c.charCodeAt(0), 0))}`,
    [environment.title],
  );

  // Compute global intensity multiplier if variables like Heart Rate / Speed / Sunlight exist
  const varScale = useMemo(() => {
    if (!environment.variables.length) return 1;
    const v0 = environment.variables[0];
    const current = vars[v0.name] ?? v0.initial;
    const ratio = (current - v0.min) / Math.max(1e-5, v0.max - v0.min);
    return 0.45 + ratio * 1.35;
  }, [environment.variables, vars]);

  return (
    <div className="space-y-3">
      {/* Stage toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span>Click any highlighted part to inspect and answer a tailored question</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums font-medium text-ink-body">{Math.round(zoom * 100)}% zoom</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="btn-ghost !px-2.5 !py-2 text-xs min-h-[40px]"
            onClick={() => setZoom(z => Number(Math.min(2.6, z + 0.25).toFixed(2)))}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            className="btn-ghost !px-2.5 !py-2 text-xs min-h-[40px]"
            onClick={() => setZoom(z => Number(Math.max(0.75, z - 0.25).toFixed(2)))}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            className="btn-ghost !px-2.5 !py-2 text-xs min-h-[40px]"
            onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
            title="Fit to screen"
            aria-label="Reset zoom and pan"
          >
            <Maximize2 size={15} />
          </button>
          <button
            type="button"
            className="btn-ghost !px-2.5 !py-2 text-xs min-h-[40px] whitespace-nowrap"
            onClick={() => setShowLabels(s => !s)}
            title={showLabels ? 'Hide component labels' : 'Show component labels'}
          >
            {showLabels ? <Eye size={14} /> : <EyeOff size={14} />}
            <span className="hidden sm:inline">{showLabels ? 'Labels' : 'Hidden'}</span>
          </button>
          {environment.flows.length > 0 && (
            <button
              type="button"
              className="btn-ghost !px-2.5 !py-2 text-xs min-h-[40px] whitespace-nowrap"
              onClick={() => setPlaying(p => !p)}
              title={playing ? 'Pause motion' : 'Play motion'}
            >
              {playing ? <Pause size={14} /> : <Play size={14} />}
              <span className="hidden sm:inline">{playing ? 'Pause' : 'Play'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-ghost !px-2.5 !py-2 text-xs min-h-[40px] whitespace-nowrap"
            onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); onResetScene(); }}
            title="Reset scene"
          >
            <RotateCcw size={14} />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* Main interactive visual environment */}
      <div
        ref={containerRef}
        onPointerDown={handleStagePointerDown}
        className="relative w-full aspect-[16/10] min-h-[320px] max-h-[560px] rounded-2xl border border-white/10 overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${environment.backdropGradient[1]}, ${environment.backdropGradient[0]})`,
        }}
      >
        <svg
          ref={svgRef}
          className="w-full h-full block"
          viewBox={viewBoxStr}
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={environment.backdropGradient[0]} />
              <stop offset="100%" stopColor={environment.backdropGradient[1]} />
            </linearGradient>
            <filter id="lab-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill={`url(#${gradId})`} />

          {/* Optional domain grid overlay */}
          <GridOverlay kind={environment.gridOverlay} />

          {/* Background structural illustration */}
          <g aria-hidden="true">
            {environment.backdropShapes.map((p, idx) => renderPrimitive(p, `bg-${idx}`))}
          </g>

          {/* Animated scientific/conceptual flows */}
          <g aria-hidden="true">
            {environment.flows.map(flow => {
              const gateOpen = flow.requiresOpenId
                ? (componentStates[flow.requiresOpenId]?.isOpen ?? true)
                : true;
              const vVal = flow.variableKey && vars[flow.variableKey] !== undefined
                ? (() => {
                    const meta = environment.variables.find(v => v.name === flow.variableKey);
                    if (!meta) return 1;
                    return 0.4 + ((vars[flow.variableKey] - meta.min) / Math.max(1e-5, meta.max - meta.min)) * 1.4;
                  })()
                : varScale;
              return (
                <FlowRenderer
                  key={flow.id}
                  flow={flow}
                  active={gateOpen}
                  speedScale={vVal}
                  tick={tick}
                />
              );
            })}
          </g>

          {/* Interactive independent components */}
          {environment.components.map(comp => {
            const state = componentStates[comp.id] ?? {
              offsetX: 0,
              offsetY: 0,
              rotation: comp.initialRotation ?? 0,
              isOpen: comp.initialOpen ?? true,
            };
            const cx = comp.x * 10;
            const cy = comp.y * 6.2;
            const bw = comp.w * 10;
            const bh = comp.h * 6.2;
            const isSelected = selectedId === comp.id;
            const isHovered = hoveredId === comp.id;
            const isSolved = solvedObjectIds.includes(comp.id);
            const activeShapes = state.isOpen && comp.openShapes?.length ? comp.openShapes : comp.shapes;

            return (
              <g
                key={comp.id}
                role="button"
                tabIndex={0}
                aria-label={`${comp.name}: ${comp.category}`}
                className="cursor-pointer focus:outline-none"
                transform={`translate(${state.offsetX}, ${state.offsetY}) rotate(${state.rotation}, ${cx}, ${cy})`}
                onPointerDown={e => handleComponentPointerDown(e, comp)}
                onPointerEnter={() => setHoveredId(comp.id)}
                onPointerLeave={() => setHoveredId(h => (h === comp.id ? null : h))}
                onDoubleClick={e => {
                  e.stopPropagation();
                  if (comp.canRotate) {
                    onUpdateComponentState(comp.id, { rotation: (state.rotation + 15) % 360 });
                  } else if (comp.canOpenClose) {
                    onUpdateComponentState(comp.id, { isOpen: !state.isOpen });
                  }
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectComponent(comp.id);
                  }
                }}
              >
                {/* Component artwork */}
                <g
                  filter={isSelected ? 'url(#lab-glow)' : undefined}
                  opacity={comp.canOpenClose && !comp.openShapes?.length && state.isOpen ? 0.55 : 1}
                >
                  {activeShapes.map((p, idx) => renderPrimitive(p, `${comp.id}-${idx}`))}
                </g>

                {comp.canOpenClose && (
                  <g transform={`translate(${cx - bw / 2 + 24}, ${cy - bh / 2 + 11})`} pointerEvents="none">
                    <rect
                      x="-20"
                      y="-9"
                      width="40"
                      height="18"
                      rx="5"
                      fill={state.isOpen ? 'rgba(16, 185, 129, 0.9)' : 'rgba(245, 158, 11, 0.9)'}
                    />
                    <text x="0" y="3" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0B0F17">
                      {state.isOpen ? 'OPEN' : 'SHUT'}
                    </text>
                  </g>
                )}

                {/* Interactive hit zone & visual selection ring */}
                <rect
                  x={cx - bw / 2}
                  y={cy - bh / 2}
                  width={bw}
                  height={bh}
                  rx={14}
                  fill="rgba(255,255,255,0.001)"
                  stroke={isSelected ? comp.accentColor : isHovered ? `${comp.accentColor}AA` : 'rgba(255,255,255,0.12)'}
                  strokeWidth={isSelected ? 3 : isHovered ? 2 : 1}
                  strokeDasharray={isSelected ? undefined : '5 4'}
                />

                {/* Corner status indicator */}
                {isSolved && (
                  <g transform={`translate(${cx + bw / 2 - 8}, ${cy - bh / 2 + 8})`}>
                    <circle cx="0" cy="0" r="9" fill="#10B981" stroke="#0F172A" strokeWidth="2" />
                    <path d="M -3.5 0 L -1 2.8 L 4 -2.5" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </g>
                )}

                {/* Label pill */}
                {showLabels && (
                  <g transform={`translate(${cx}, ${cy + bh / 2 + 16})`} pointerEvents="none">
                    <rect
                      x={-Math.max(46, comp.shortLabel.length * 4.2 + 12)}
                      y={-11}
                      width={Math.max(92, comp.shortLabel.length * 8.4 + 24)}
                      height={22}
                      rx={6}
                      fill={isSelected ? comp.accentColor : 'rgba(13, 10, 24, 0.86)'}
                      stroke={isSelected ? '#FFFFFF' : `${comp.accentColor}88`}
                      strokeWidth="1.2"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight="700"
                      fill={isSelected ? '#0F0A1A' : '#F3EEFF'}
                    >
                      {comp.shortLabel}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Bottom-left live formula overlay when present */}
        {environment.dynamicFormula?.expression && (
          <div className="pointer-events-none absolute left-3 bottom-3 rounded-xl bg-ink-card/90 backdrop-blur-md border hairline shadow-card px-3 py-1.5 text-xs">
            <span className="text-ink-muted mr-2">{environment.dynamicFormula.label}:</span>
            <span className="font-mono text-primary-200">{environment.dynamicFormula.expression}</span>
          </div>
        )}
      </div>

      {/* Quick component explorer buttons (accessible on mobile & keyboard) */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-ink-muted mr-1">Parts in scene:</span>
        {environment.components.map(comp => {
          const isSelected = selectedId === comp.id;
          const isSolved = solvedObjectIds.includes(comp.id);
          return (
            <button
              key={comp.id}
              type="button"
              onClick={() => onSelectComponent(comp.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors min-h-[36px] ${
                isSelected
                  ? 'bg-primary-500/25 border-primary-300 text-ink-text font-semibold'
                  : 'bg-ink-bg2 border hairline text-ink-body hover:border-primary-300/40'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: comp.accentColor }}
                aria-hidden="true"
              />
              <span>{comp.name}</span>
              {isSolved && <CheckCircle2 size={13} className="text-success-400 shrink-0" />}
              {comp.canOpenClose && <DoorOpen size={12} className="text-ink-muted shrink-0" />}
              {comp.canRotate && <RotateCw size={12} className="text-ink-muted shrink-0" />}
              {comp.canMove && <Move size={12} className="text-ink-muted shrink-0" />}
            </button>
          );
        })}
      </div>

      {/* Environment variable sliders */}
      {environment.variables.length > 0 && (
        <div className="card p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          {environment.variables.map(v => {
            const val = vars[v.name] ?? v.initial;
            return (
              <div key={v.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ink-text">{v.name}</span>
                  <span className="font-mono tabular-nums text-primary-300 font-semibold">
                    {val} {v.unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={v.min}
                  max={v.max}
                  step={v.step}
                  value={val}
                  onChange={e => onVarChange(v.name, Number(e.target.value))}
                  className="w-full accent-[#9F7BE0] cursor-pointer"
                />
                {v.effectSummary && (
                  <p className="text-[11px] text-ink-muted leading-snug">{v.effectSummary}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* =========================== SVG Helpers =========================== */

function GridOverlay({ kind }: { kind: LabEnvironment['gridOverlay'] }) {
  if (kind === 'none') return null;

  if (kind === 'orbital') {
    return (
      <g opacity="0.22" stroke="#9F7BE0" strokeWidth="1" fill="none">
        <circle cx="500" cy="310" r="95" strokeDasharray="4 6" />
        <circle cx="500" cy="310" r="175" strokeDasharray="4 6" />
        <circle cx="500" cy="310" r="255" strokeDasharray="4 6" />
        <circle cx="500" cy="310" r="345" strokeDasharray="4 6" />
      </g>
    );
  }

  if (kind === 'timeline') {
    return (
      <g opacity="0.25" stroke="#B69AEF" strokeWidth="1">
        <line x1="60" y1="310" x2="940" y2="310" strokeDasharray="6 4" />
        {[150, 325, 500, 675, 850].map(x => (
          <line key={x} x1={x} y1="295" x2={x} y2="325" />
        ))}
      </g>
    );
  }

  // coordinate or blueprint
  const stroke = kind === 'blueprint' ? 'rgba(96, 165, 250, 0.16)' : 'rgba(182, 154, 239, 0.14)';
  return (
    <g stroke={stroke} strokeWidth="1">
      {Array.from({ length: 19 }, (_, i) => (
        <line key={`vx-${i}`} x1={(i + 1) * 50} y1="0" x2={(i + 1) * 50} y2={VIEW_H} />
      ))}
      {Array.from({ length: 11 }, (_, i) => (
        <line key={`hy-${i}`} x1="0" y1={(i + 1) * 50} x2={VIEW_W} y2={(i + 1) * 50} />
      ))}
      {kind === 'coordinate' && (
        <>
          <line x1="500" y1="20" x2="500" y2="600" stroke="rgba(196, 165, 255, 0.38)" strokeWidth="1.5" />
          <line x1="20" y1="310" x2="980" y2="310" stroke="rgba(196, 165, 255, 0.38)" strokeWidth="1.5" />
        </>
      )}
    </g>
  );
}

function FlowRenderer({
  flow,
  active,
  speedScale,
  tick,
}: {
  flow: FlowStream;
  active: boolean;
  speedScale: number;
  tick: number;
}) {
  const pathRef = useRef<SVGPathElement>(null);
  const [length, setLength] = useState(0);

  useEffect(() => {
    if (!pathRef.current) return;
    try {
      const len = pathRef.current.getTotalLength();
      if (Number.isFinite(len) && len > 0) setLength(len);
    } catch {
      setLength(0);
    }
  }, [flow.pathD]);

  const points = useMemo(() => {
    if (!active || length <= 0 || !pathRef.current) return [];
    const count = Math.max(2, Math.min(12, flow.particleCount));
    const speed = flow.baseSpeed * speedScale;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < count; i++) {
      const progress = ((tick * speed * 0.22) + i / count) % 1;
      try {
        const pt = pathRef.current.getPointAtLength(progress * length);
        pts.push({ x: pt.x, y: pt.y });
      } catch {
        /* ignore invalid path */
      }
    }
    return pts;
  }, [active, length, flow.particleCount, flow.baseSpeed, speedScale, tick]);

  return (
    <g>
      <path
        ref={pathRef}
        d={flow.pathD}
        fill="none"
        stroke={flow.color}
        strokeOpacity={active ? 0.32 : 0.12}
        strokeWidth="3"
        strokeDasharray="6 6"
        strokeLinecap="round"
      />
      {points.map((pt, i) => (
        <circle
          key={i}
          cx={pt.x}
          cy={pt.y}
          r={4.2}
          fill={flow.color}
          opacity={0.92}
        />
      ))}
    </g>
  );
}

function renderPrimitive(p: SvgPrimitive, key: string) {
  const common = {
    fill: p.fill ?? 'rgba(159, 123, 224, 0.25)',
    stroke: p.stroke ?? 'rgba(196, 165, 255, 0.7)',
    strokeWidth: p.strokeWidth ?? 2,
    opacity: p.opacity ?? 1,
    strokeDasharray: p.dashed ? '6 4' : undefined,
    transform: p.rotation ? `rotate(${p.rotation} ${p.cx ?? (p.x ?? 0) + (p.w ?? 0) / 2} ${p.cy ?? (p.y ?? 0) + (p.h ?? 0) / 2})` : undefined,
  };

  switch (p.kind) {
    case 'rect':
      return (
        <rect
          key={key}
          x={p.x ?? 0}
          y={p.y ?? 0}
          width={p.w ?? 60}
          height={p.h ?? 40}
          rx={p.rxCorner ?? 6}
          {...common}
        />
      );
    case 'circle':
      return <circle key={key} cx={p.cx ?? 500} cy={p.cy ?? 310} r={p.r ?? 30} {...common} />;
    case 'ring':
      return (
        <circle
          key={key}
          cx={p.cx ?? 500}
          cy={p.cy ?? 310}
          r={p.r ?? 60}
          {...common}
          fill="none"
        />
      );
    case 'ellipse':
      return (
        <ellipse
          key={key}
          cx={p.cx ?? 500}
          cy={p.cy ?? 310}
          rx={p.rx ?? 60}
          ry={p.ry ?? 35}
          {...common}
        />
      );
    case 'polygon':
      return <polygon key={key} points={p.points ?? '500,250 550,340 450,340'} {...common} />;
    case 'path':
      return (
        <path
          key={key}
          d={p.d ?? ''}
          strokeLinecap="round"
          strokeLinejoin="round"
          {...common}
        />
      );
    case 'line':
      return (
        <line
          key={key}
          x1={p.x1 ?? 0}
          y1={p.y1 ?? 0}
          x2={p.x2 ?? 100}
          y2={p.y2 ?? 100}
          strokeLinecap="round"
          {...common}
        />
      );
    case 'text':
      return (
        <text
          key={key}
          x={p.x ?? 500}
          y={p.y ?? 310}
          fontSize={p.fontSize ?? 14}
          fontWeight="600"
          fill={p.fill && p.fill !== 'none' ? p.fill : '#E6DDF7'}
          opacity={p.opacity ?? 0.9}
          textAnchor="middle"
        >
          {p.text ?? ''}
        </text>
      );
    default:
      return null;
  }
}
