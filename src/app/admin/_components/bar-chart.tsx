// A day-by-day bar chart drawn on the server (no chart library, no client JavaScript): one series, one axis, thin bars
// rising from the baseline, a recessive grid, each bar's day and value on hover (SVG title) and the same figures in a
// table that screen readers and keyboard users can open. Zero days are drawn as a hairline so the axis stays readable.

// Two drawings of the same data: a wide one from tablet width and a narrow one for phones, so the axis text stays
// readable (an SVG scales its text with its width).
const SIZES = { wide: { W: 640, labels: 8 }, narrow: { W: 340, labels: 4 } } as const;
const H = 180;
const PAD = { top: 12, right: 8, bottom: 26, left: 44 };

/** A 1-2-5 step that gives three to five grid lines up to the maximum. */
function niceMax(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 4, step: 1 };
  const raw = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? 10 * magnitude;
  return { top: Math.ceil(max / step) * step, step };
}

const dayLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function DailyBarChart({
  title,
  points,
  format,
  axisFormat = format,
  integer = false,
  testId,
}: {
  title: string;
  points: { date: string; value: number }[];
  format: (value: number) => string;
  axisFormat?: (value: number) => string;
  /** Whole counts: the grid steps by whole numbers. */
  integer?: boolean;
  testId?: string;
}) {
  const max = Math.max(0, ...points.map((p) => p.value));
  // A day can be below zero (money: a verification undone that day), drawn below the baseline, never hidden.
  const min = Math.min(0, ...points.map((p) => p.value));
  let { top, step } = niceMax(Math.max(max, -min));
  if (integer && step < 1) ({ top, step } = { top: Math.max(4, Math.ceil(max)), step: 1 });
  const bottom = min < 0 ? -Math.ceil(-min / step) * step : 0;
  if (max === 0 && min < 0) top = 0;
  const empty = points.every((p) => p.value === 0);
  const plotH = H - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + ((top - v) / (top - bottom)) * plotH;
  // With nothing recorded there is no scale to show: only the baseline, and the words say so.
  const ticks = empty ? [0] : Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step);
  const total = points.reduce((n, p) => n + p.value, 0);
  const date = (d: string) => new Date(`${d}T00:00:00Z`);
  const label = `${title}, ${points.length} days, total ${format(total)}. The figures are in the table below.`;

  const plot = (size: keyof typeof SIZES, className: string) => {
    const { W, labels } = SIZES[size];
    const plotW = W - PAD.left - PAD.right;
    const slot = plotW / Math.max(points.length, 1);
    const bar = Math.max(3, Math.min(28, slot * 0.62));
    // A few date labels, counted back from the last day so the newest day is always named.
    const every = Math.max(1, Math.ceil(points.length / labels));
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={`h-auto w-full ${className}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--color-gray-200)" strokeWidth={t === 0 ? 1.5 : 1} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--color-gray-600)" className="tabular-nums">
              {axisFormat(t)}
            </text>
          </g>
        ))}
        {empty ? (
          <text x={PAD.left + plotW / 2} y={PAD.top + plotH / 2} textAnchor="middle" fontSize="13" fill="var(--color-gray-600)">
            Nothing recorded in these days
          </text>
        ) : null}
        {points.map((p, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const from = y(Math.max(p.value, 0));
          const h = p.value === 0 ? 0 : Math.max(2, Math.abs(y(Math.min(p.value, 0)) - from));
          return (
            <g key={p.date} className="of-bar-hit">
              <title>{`${weekday.format(date(p.date))}: ${format(p.value)}`}</title>
              {/* The whole column is the hover target, not only the painted bar. */}
              <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {h > 0 ? <rect x={cx - bar / 2} y={p.value > 0 ? from : y(0)} width={bar} height={h} rx={Math.min(4, bar / 2)} className={p.value > 0 ? "of-bar" : "of-bar of-bar-below"} /> : null}
              {(points.length - 1 - i) % every === 0 ? (
                <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--color-gray-600)">
                  {dayLabel.format(date(p.date))}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <figure className="space-y-2" data-testid={testId}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-sm text-gray-600 tabular-nums">Total {format(total)}</span>
      </figcaption>
      {plot("wide", "hidden sm:block")}
      {plot("narrow", "block sm:hidden")}
      <details className="text-sm">
        <summary className="inline-flex min-h-11 items-center font-medium text-gray-700 lg:min-h-8">Show as a table</summary>
        <div className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-gray-200">
          <table className="of-table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col" className="num">
                  Value
                </th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date}>
                  <th scope="row" className="font-normal">
                    {weekday.format(date(p.date))}
                  </th>
                  <td className="num">{format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
