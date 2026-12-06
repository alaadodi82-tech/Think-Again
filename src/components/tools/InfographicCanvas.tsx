import { forwardRef } from 'react';
import type { InfographicNode, SavedInfographicArtifact } from '@/lib/study-store';

interface InfographicCanvasProps {
  data: SavedInfographicArtifact;
  theme: 'dark' | 'light';
  rtl?: boolean;
}

const ACCENTS = ['#9F7BE0', '#4CC98D', '#F5B04C', '#60A5FA', '#F472B6', '#34D399'];

function wrapSvgLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (cand.length <= maxChars) {
      cur = cand;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length + 4) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(4, maxChars - 1)) + '…';
  }
  return lines;
}

function NodeGlyph({ x, y, kind, color }: { x: number; y: number; kind?: string; color: string }) {
  switch (kind) {
    case 'clock':
      return (
        <g transform={`translate(${x},${y})`} stroke={color} strokeWidth="2" fill="none">
          <circle cx="0" cy="0" r="9" />
          <path d="M0 -4 V0 L3 2" strokeLinecap="round" />
        </g>
      );
    case 'calc':
      return (
        <g transform={`translate(${x},${y})`} stroke={color} strokeWidth="2" fill="none">
          <rect x="-8" y="-9" width="16" height="18" rx="3" />
          <line x1="-4" y1="-4" x2="4" y2="-4" />
          <circle cx="-3" cy="2" r="1" fill={color} />
          <circle cx="3" cy="2" r="1" fill={color} />
        </g>
      );
    case 'bolt':
      return (
        <g transform={`translate(${x},${y})`} stroke={color} strokeWidth="2" fill="none">
          <polygon points="1,-9 -6,1 0,1 -2,9 6,-1 0,-1" strokeLinejoin="round" />
        </g>
      );
    case 'globe':
      return (
        <g transform={`translate(${x},${y})`} stroke={color} strokeWidth="1.8" fill="none">
          <circle cx="0" cy="0" r="9" />
          <ellipse cx="0" cy="0" rx="4" ry="9" />
          <line x1="-9" y1="0" x2="9" y2="0" />
        </g>
      );
    case 'check':
      return (
        <g transform={`translate(${x},${y})`} stroke={color} strokeWidth="2.2" fill="none">
          <circle cx="0" cy="0" r="9" />
          <path d="M-4 0 L-1 3 L5 -3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case 'target':
      return (
        <g transform={`translate(${x},${y})`} stroke={color} strokeWidth="1.8" fill="none">
          <circle cx="0" cy="0" r="9" />
          <circle cx="0" cy="0" r="4" />
          <circle cx="0" cy="0" r="1.5" fill={color} />
        </g>
      );
    default:
      return (
        <g transform={`translate(${x},${y})`} stroke={color} strokeWidth="1.8" fill="none">
          <circle cx="0" cy="0" r="3" fill={color} />
          <ellipse cx="0" cy="0" rx="9" ry="4" transform="rotate(30)" />
          <ellipse cx="0" cy="0" rx="9" ry="4" transform="rotate(-30)" />
        </g>
      );
  }
}

export const InfographicCanvas = forwardRef<SVGSVGElement, InfographicCanvasProps>(function InfographicCanvas(
  { data, theme, rtl = false },
  ref,
) {
  const dark = theme === 'dark';
  const palette = dark
    ? {
        bg: '#120C22',
        bg2: '#1C1333',
        card: '#1F1638',
        border: '#3E2D6B',
        title: '#FFFFFF',
        body: '#DED6EE',
        muted: '#B5A6CE',
        accentSoft: 'rgba(159,123,224,0.18)',
        footerBg: '#271B47',
      }
    : {
        bg: '#F8F5FD',
        bg2: '#EFE8FA',
        card: '#FFFFFF',
        border: '#DDD0F2',
        title: '#241A3E',
        body: '#3B3056',
        muted: '#6F6390',
        accentSoft: 'rgba(118,82,200,0.10)',
        footerBg: '#EFE7FB',
      };

  const W = 1040;
  const H = 720;
  const nodes = (data.nodes ?? []).slice(0, 6);
  const layout = data.layout;

  const renderCard = (
    node: InfographicNode,
    idx: number,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    const color = ACCENTS[idx % ACCENTS.length];
    const titleLines = wrapSvgLines(node.title, Math.max(16, Math.floor(w / 10)), 2);
    const detailLines = wrapSvgLines(node.detail, Math.max(20, Math.floor(w / 7.8)), 3);

    return (
      <g key={node.id || idx}>
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={16}
          fill={palette.card}
          stroke={color}
          strokeOpacity="0.6"
          strokeWidth="1.8"
        />
        {/* Left or top color accent bar */}
        <rect x={x} y={y} width={w} height={6} rx={3} fill={color} />

        {/* Icon circle */}
        <circle cx={x + 26} cy={y + 32} r={16} fill={color} fillOpacity="0.16" />
        <NodeGlyph x={x + 26} y={y + 32} kind={node.iconKind} color={color} />

        {/* Badge pill */}
        <rect x={x + 50} y={y + 20} width={Math.min(w - 64, Math.max(66, node.badge.length * 7.5 + 20))} height={22} rx={11} fill={color} fillOpacity="0.18" />
        <text
          x={x + 60}
          y={y + 35}
          fontSize="11"
          fontWeight="700"
          fill={color}
          fontFamily="Inter, system-ui, sans-serif"
        >
          {node.badge.slice(0, 18)}
        </text>

        {node.metric && (
          <text
            x={x + w - 14}
            y={y + 35}
            textAnchor="end"
            fontSize="11"
            fontWeight="800"
            fill={color}
            fontFamily="Inter, system-ui, sans-serif"
          >
            {node.metric.slice(0, 14)}
          </text>
        )}

        {/* Title */}
        {titleLines.map((ln, li) => (
          <text
            key={li}
            x={rtl ? x + w - 16 : x + 16}
            y={y + 66 + li * 18}
            textAnchor={rtl ? 'end' : 'start'}
            fontSize="14.5"
            fontWeight="800"
            fill={palette.title}
            fontFamily="Inter, Tajawal, system-ui, sans-serif"
          >
            {ln}
          </text>
        ))}

        {/* Detail */}
        {detailLines.map((ln, li) => (
          <text
            key={li}
            x={rtl ? x + w - 16 : x + 16}
            y={y + 68 + titleLines.length * 18 + 10 + li * 16}
            textAnchor={rtl ? 'end' : 'start'}
            fontSize="12"
            fontWeight="400"
            fill={palette.body}
            fontFamily="Inter, Tajawal, system-ui, sans-serif"
          >
            {ln}
          </text>
        ))}
      </g>
    );
  };

  const renderDiagram = () => {
    if (layout === 'timeline') {
      // Connected alternating zigzag timeline along central spine
      const startX = 70;
      const endX = W - 70;
      const spineY = 345;
      const step = nodes.length > 1 ? (endX - startX) / (nodes.length - 1) : 0;

      return (
        <g>
          <line x1={startX} y1={spineY} x2={endX} y2={spineY} stroke="#9F7BE0" strokeWidth="4" strokeLinecap="round" />
          <polygon points={`${endX + 12},${spineY} ${endX - 4},${spineY - 8} ${endX - 4},${spineY + 8}`} fill="#9F7BE0" />
          {nodes.map((node, i) => {
            const cx = nodes.length === 1 ? W / 2 : startX + i * step;
            const top = i % 2 === 0;
            const cardW = 240;
            const cardH = 152;
            const cardX = Math.max(28, Math.min(W - cardW - 28, cx - cardW / 2));
            const cardY = top ? 142 : 395;
            const color = ACCENTS[i % ACCENTS.length];
            return (
              <g key={node.id || i}>
                <line
                  x1={cx}
                  y1={spineY}
                  x2={cx}
                  y2={top ? cardY + cardH : cardY}
                  stroke={color}
                  strokeWidth="2.5"
                  strokeDasharray="4 4"
                />
                <circle cx={cx} cy={spineY} r={14} fill={palette.bg} stroke={color} strokeWidth="3.5" />
                <text x={cx} y={spineY + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={color}>
                  {i + 1}
                </text>
                {renderCard(node, i, cardX, cardY, cardW, cardH)}
              </g>
            );
          })}
        </g>
      );
    }

    if (layout === 'cycle') {
      const cx = W / 2;
      const cy = 350;
      const rx = 315;
      const ry = 175;
      return (
        <g>
          <ellipse cx={cx} cy={cy} rx={rx - 30} ry={ry - 18} fill="none" stroke="#9F7BE0" strokeWidth="2.5" strokeDasharray="7 6" opacity="0.55" />
          {/* Central Core Hub */}
          <circle cx={cx} cy={cy} r={82} fill={palette.card} stroke="#9F7BE0" strokeWidth="3" />
          <circle cx={cx} cy={cy} r={72} fill={palette.accentSoft} />
          {wrapSvgLines(data.centerLabel || data.topic, 16, 3).map((ln, li, arr) => (
            <text
              key={li}
              x={cx}
              y={cy - ((arr.length - 1) * 9) + li * 19}
              textAnchor="middle"
              fontSize="14"
              fontWeight="800"
              fill={palette.title}
              fontFamily="Inter, Tajawal, system-ui, sans-serif"
            >
              {ln}
            </text>
          ))}

          {nodes.map((node, i) => {
            const angle = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, nodes.length);
            const nx = cx + rx * Math.cos(angle);
            const ny = cy + ry * Math.sin(angle);
            const cardW = 246;
            const cardH = 140;
            const cardX = Math.max(24, Math.min(W - cardW - 24, nx - cardW / 2));
            const cardY = Math.max(115, Math.min(555 - cardH, ny - cardH / 2));
            const color = ACCENTS[i % ACCENTS.length];
            // Connector line from hub toward node
            const ux = Math.cos(angle);
            const uy = Math.sin(angle);
            return (
              <g key={node.id || i}>
                <line
                  x1={cx + ux * 82}
                  y1={cy + uy * 82}
                  x2={nx - ux * 55}
                  y2={ny - uy * 45}
                  stroke={color}
                  strokeWidth="2.2"
                />
                {renderCard(node, i, cardX, cardY, cardW, cardH)}
              </g>
            );
          })}
        </g>
      );
    }

    if (layout === 'comparison') {
      const leftNodes = nodes.filter(n => n.group?.toLowerCase() === 'left');
      const rightNodes = nodes.filter(n => n.group?.toLowerCase() === 'right');
      const L = leftNodes.length ? leftNodes : nodes.slice(0, Math.ceil(nodes.length / 2));
      const R = rightNodes.length ? rightNodes : nodes.slice(Math.ceil(nodes.length / 2));

      return (
        <g>
          {/* Left column header */}
          <rect x={40} y={120} width={420} height={42} rx={12} fill="#9F7BE0" fillOpacity="0.18" stroke="#9F7BE0" strokeOpacity="0.45" />
          <text x={250} y={146} textAnchor="middle" fontSize="14" fontWeight="800" fill={palette.title}>
            {L[0]?.badge || 'Side A'}
          </text>
          {/* Right column header */}
          <rect x={W - 460} y={120} width={420} height={42} rx={12} fill="#4CC98D" fillOpacity="0.18" stroke="#4CC98D" strokeOpacity="0.45" />
          <text x={W - 250} y={146} textAnchor="middle" fontSize="14" fontWeight="800" fill={palette.title}>
            {R[0]?.badge || 'Side B'}
          </text>

          {/* Center VS Spine */}
          <line x1={W / 2} y1={135} x2={W / 2} y2={560} stroke={palette.border} strokeWidth="2" strokeDasharray="5 5" />
          <circle cx={W / 2} cy={345} r={28} fill="#7652C8" />
          <text x={W / 2} y={350} textAnchor="middle" fontSize="14" fontWeight="900" fill="#FFFFFF">VS</text>

          {L.slice(0, 3).map((n, i) => renderCard(n, i * 2, 40, 178 + i * 134, 420, 122))}
          {R.slice(0, 3).map((n, i) => renderCard(n, i * 2 + 1, W - 460, 178 + i * 134, 420, 122))}
        </g>
      );
    }

    if (layout === 'cause-effect') {
      const causes = nodes.filter(n => n.group?.toLowerCase() === 'cause');
      const effects = nodes.filter(n => n.group?.toLowerCase() === 'effect');
      const L = causes.length ? causes : nodes.slice(0, Math.ceil(nodes.length / 2));
      const R = effects.length ? effects : nodes.slice(Math.ceil(nodes.length / 2));

      return (
        <g>
          <rect x={40} y={120} width={390} height={38} rx={10} fill="#F5B04C" fillOpacity="0.18" stroke="#F5B04C" strokeOpacity="0.45" />
          <text x={235} y={144} textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#F5B04C">CAUSES / INPUTS</text>

          <rect x={W - 430} y={120} width={390} height={38} rx={10} fill="#4CC98D" fillOpacity="0.18" stroke="#4CC98D" strokeOpacity="0.45" />
          <text x={W - 235} y={144} textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#4CC98D">EFFECTS / OUTCOMES</text>

          {/* Central convergence hub */}
          <rect x={W / 2 - 68} y={288} width={136} height={96} rx={18} fill={palette.card} stroke="#9F7BE0" strokeWidth="2.5" />
          {wrapSvgLines(data.centerLabel || data.topic, 14, 3).map((ln, li, arr) => (
            <text
              key={li}
              x={W / 2}
              y={336 - ((arr.length - 1) * 8) + li * 18}
              textAnchor="middle"
              fontSize="13"
              fontWeight="800"
              fill={palette.title}
            >
              {ln}
            </text>
          ))}

          {L.slice(0, 3).map((n, i) => {
            const cy = 176 + i * 134 + 60;
            return (
              <g key={n.id || i}>
                <path d={`M 430 ${cy} C 455 ${cy}, 452 336, ${W / 2 - 70} 336`} fill="none" stroke="#F5B04C" strokeWidth="2.2" />
                {renderCard(n, 2, 40, 176 + i * 134, 390, 120)}
              </g>
            );
          })}
          {R.slice(0, 3).map((n, i) => {
            const cy = 176 + i * 134 + 60;
            return (
              <g key={n.id || i}>
                <path d={`M ${W / 2 + 70} 336 C 588 336, 585 ${cy}, ${W - 430} ${cy}`} fill="none" stroke="#4CC98D" strokeWidth="2.2" />
                {renderCard(n, 1, W - 430, 176 + i * 134, 390, 120)}
              </g>
            );
          })}
        </g>
      );
    }

    // Default: hierarchy / classification tree
    const topNodes = nodes.slice(0, 2);
    const childNodes = nodes.slice(2, 6);

    return (
      <g>
        {/* Root Node */}
        <rect x={W / 2 - 170} y={118} width={340} height={64} rx={16} fill="#7652C8" />
        <text x={W / 2} y={148} textAnchor="middle" fontSize="15" fontWeight="800" fill="#FFFFFF">
          {(data.centerLabel || data.topic).slice(0, 34)}
        </text>
        <text x={W / 2} y={168} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#E4DBF5">
          {data.subject}
        </text>

        {/* Top tier */}
        {topNodes.map((n, i) => {
          const x = i === 0 ? 70 : W - 70 - 410;
          const y = 224;
          const cx = x + 205;
          return (
            <g key={n.id || i}>
              <path d={`M ${W / 2} 182 L ${W / 2} 202 L ${cx} 202 L ${cx} ${y}`} fill="none" stroke="#9F7BE0" strokeWidth="2.2" />
              {renderCard(n, i, x, y, 410, 134)}
            </g>
          );
        })}

        {/* Second tier */}
        {childNodes.map((n, i) => {
          const colW = 228;
          const gap = 22;
          const startX = (W - (childNodes.length * colW + (childNodes.length - 1) * gap)) / 2;
          const x = startX + i * (colW + gap);
          const y = 408;
          const cx = x + colW / 2;
          const parentX = i < Math.ceil(childNodes.length / 2) ? 70 + 205 : W - 70 - 205;
          return (
            <g key={n.id || i}>
              <path d={`M ${parentX} 358 L ${parentX} 384 L ${cx} 384 L ${cx} ${y}`} fill="none" stroke={ACCENTS[(i + 2) % ACCENTS.length]} strokeWidth="2" />
              {renderCard(n, i + 2, x, y, colW, 152)}
            </g>
          );
        })}
      </g>
    );
  };

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto rounded-2xl border hairline shadow-card select-none"
      role="img"
      aria-label={data.title}
    >
      <defs>
        <linearGradient id="thinkagainBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.bg} />
          <stop offset="100%" stopColor={palette.bg2} />
        </linearGradient>
        <pattern id="thinkagainDots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill={palette.border} opacity="0.45" />
        </pattern>
      </defs>

      <rect width={W} height={H} fill="url(#thinkagainBg)" />
      <rect width={W} height={H} fill="url(#thinkagainDots)" />

      {/* Header Banner */}
      <rect x={0} y={0} width={W} height={96} fill="#7652C8" fillOpacity={dark ? 0.24 : 0.12} />
      <line x1={0} y1={96} x2={W} y2={96} stroke={palette.border} strokeWidth="1.5" />

      <rect x={36} y={20} width={Math.min(260, Math.max(96, data.subject.length * 8 + 28))} height={24} rx={12} fill="#7652C8" />
      <text x={50} y={36} fontSize="11.5" fontWeight="700" fill="#FFFFFF" fontFamily="Inter, system-ui, sans-serif">
        {data.subject.slice(0, 28)} · {layout.toUpperCase()}
      </text>

      <text
        x={rtl ? W - 36 : 36}
        y={69}
        textAnchor={rtl ? 'end' : 'start'}
        fontSize="24"
        fontWeight="900"
        fill={palette.title}
        fontFamily="Inter, Tajawal, system-ui, sans-serif"
      >
        {data.title.slice(0, 58)}
      </text>
      <text
        x={rtl ? W - 36 : 36}
        y={88}
        textAnchor={rtl ? 'end' : 'start'}
        fontSize="12.5"
        fontWeight="500"
        fill={palette.muted}
        fontFamily="Inter, Tajawal, system-ui, sans-serif"
      >
        {(data.subtitle || '').slice(0, 95)}
      </text>

      {/* Main Vector Diagram */}
      {renderDiagram()}

      {/* Formulas / Rules Strip + Key Takeaway Footer */}
      <rect x={28} y={584} width={W - 56} height={114} rx={16} fill={palette.footerBg} stroke={palette.border} strokeWidth="1.5" />

      {data.formulasOrRules?.length > 0 && (
        <text
          x={rtl ? W - 48 : 48}
          y={612}
          textAnchor={rtl ? 'end' : 'start'}
          fontSize="12.5"
          fontWeight="700"
          fill="#9F7BE0"
          fontFamily="Inter, Tajawal, system-ui, sans-serif"
        >
          Key Formulas / Rules: {data.formulasOrRules.slice(0, 3).join('   |   ').slice(0, 110)}
        </text>
      )}

      {wrapSvgLines(`Key Takeaway: ${data.takeaway}`, 108, 2).map((ln, i) => (
        <text
          key={i}
          x={rtl ? W - 48 : 48}
          y={(data.formulasOrRules?.length ? 642 : 624) + i * 20}
          textAnchor={rtl ? 'end' : 'start'}
          fontSize="13.5"
          fontWeight="700"
          fill={palette.title}
          fontFamily="Inter, Tajawal, system-ui, sans-serif"
        >
          {ln}
        </text>
      ))}

      <text x={W - 44} y={686} textAnchor="end" fontSize="10.5" fontWeight="700" fill={palette.muted}>
        ThinkAgain Visual Learning
      </text>
    </svg>
  );
});
