export function BarChart({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(...data.map(d => d.value), 100);
  return (
    <div className="flex items-end gap-4 h-44">
      {data.map(d => (
        <div key={d.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
          <span className="text-xs font-bold text-primary-300">{d.value}%</span>
          <div className="w-full max-w-[36px] flex-1 flex items-end">
            <div
              className="w-full rounded-t-lg bg-gradient-to-t from-primary-600 to-primary-300 transition-all duration-700"
              style={{ height: `${(d.value / max) * 100}%` }}
            />
          </div>
          <span className="text-[11px] text-ink-muted text-center leading-tight">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Donut({ value, label, sub }: { value: number; label: string; sub?: string }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-40 h-40 mx-auto">
      <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
        <circle cx="70" cy="70" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="12" />
        <circle
          cx="70" cy="70" r={r} fill="none" stroke="#9F7BE0" strokeWidth="12" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (value / 100) * c}
          className="transition-all duration-1000"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="text-3xl font-extrabold text-white">{Math.round(value)}%</p>
          <p className="text-xs text-ink-muted">{label}</p>
          {sub && <p className="text-[11px] text-ink-muted mt-0.5">{sub}</p>}
        </div>
      </div>
    </div>
  );
}

export function SparkLine({ points }: { points: number[] }) {
  const w = 260;
  const h = 70;
  const min = Math.min(...points) - 8;
  const max = Math.max(...points) + 8;
  const pts = points.map((p, i) => `${(i / (points.length - 1)) * w},${h - ((p - min) / (max - min)) * h}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-20">
      <polyline points={pts.join(' ')} fill="none" stroke="#9F7BE0" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => {
        const [x, y] = p.split(',');
        return <circle key={i} cx={x} cy={y} r="3" fill="#B69AEF" />;
      })}
    </svg>
  );
}
