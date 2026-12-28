import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatPercent } from '../../lib/format.js';
import { EmptyState } from '../States.jsx';

const AXIS = { fontSize: 13, fill: 'var(--color-muted)' };

function RateTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { detail, label, rate } = payload[0].payload;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 shadow-lg">
      <p className="text-sm text-muted">{detail ?? label}</p>
      <p className="font-semibold tabular-nums">{formatPercent(rate)}</p>
    </div>
  );
}

// Good attendance would be a flat line at the top of a 0-100% axis, so the axis then starts higher,
// and the chart says so.
function axisFor(rates) {
  const lowest = Math.min(...rates);
  if (lowest < 0.75) return [0, 0.25, 0.5, 0.75, 1];
  return lowest < 0.85 ? [0.7, 0.8, 0.9, 1] : [0.8, 0.85, 0.9, 0.95, 1];
}

// Attendance over time. points: [{ key, label, detail?, rate }], average: the rate overall
export function RateLine({ title, unit, points, average }) {
  if (points.length === 0) return <EmptyState title="Chưa có buổi nào được điểm danh" />;
  const ticks = axisFor(points.map(({ rate }) => rate));
  return (
    <>
      <div className="h-56" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            accessibilityLayer={false}
            data={points}
            margin={{ top: 8, right: 16, bottom: 0, left: -8 }}
          >
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey="label"
              tick={AXIS}
              tickLine={false}
              axisLine={{ stroke: 'var(--color-line-strong)' }}
              minTickGap={16}
            />
            <YAxis
              domain={[ticks[0], 1]}
              ticks={ticks}
              tickFormatter={formatPercent}
              tick={AXIS}
              tickLine={false}
              axisLine={false}
              width={56}
            />
            <ReferenceLine
              y={average}
              stroke="var(--color-muted)"
              strokeDasharray="4 4"
              ifOverflow="hidden"
            />
            <Tooltip
              content={<RateTooltip />}
              cursor={{ stroke: 'var(--color-line-strong)' }}
              isAnimationActive={false}
            />
            <Line
              dataKey="rate"
              stroke="var(--color-primary)"
              strokeWidth={2}
              dot={{
                r: 4,
                fill: 'var(--color-primary)',
                stroke: 'var(--color-surface)',
                strokeWidth: 2,
              }}
              activeDot={{ r: 6 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-sm text-muted">
        Đường đứt: trung bình {formatPercent(average)}.
        {ticks[0] > 0 && ` Trục dọc bắt đầu từ ${formatPercent(ticks[0])}.`}
      </p>
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg text-sm text-muted underline underline-offset-4 hover:text-ink">
          Xem dạng bảng
        </summary>
        <table aria-label={title} className="mt-1 w-full max-w-sm text-left">
          <thead>
            <tr className="border-b border-line text-sm text-muted">
              <th scope="col" className="py-1.5 font-medium">
                {unit}
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                Tỉ lệ đi học
              </th>
            </tr>
          </thead>
          <tbody>
            {points.map(({ key, label, rate }) => (
              <tr key={key} className="border-b border-line last:border-0">
                <td className="py-1.5 tabular-nums">{label}</td>
                <td className="py-1.5 text-right tabular-nums">{formatPercent(rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
