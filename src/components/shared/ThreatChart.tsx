import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import type { ThreatTimelinePoint } from '@/types/security';

interface ThreatChartProps {
  data: ThreatTimelinePoint[];
}

/**
 * Recharts takes colours as SVG paint strings, not class names, so each series
 * reads the severity token directly. `hsl(var(--severity-*))` resolves at paint
 * time, which means the chart follows the theme like everything else — these
 * were previously hardcoded hex values that would not have.
 */
const SERIES = [
  { key: 'critical', color: 'hsl(var(--severity-critical))' },
  { key: 'high', color: 'hsl(var(--severity-high))' },
  { key: 'medium', color: 'hsl(var(--severity-medium))' },
  { key: 'low', color: 'hsl(var(--severity-low))' },
] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-surface p-3 text-xs shadow-raised">
      <p className="mb-2 font-semibold text-foreground">{shortDay(label)}</p>
      {payload.map((entry: { name: string; value: number; color: string }) => (
        <div key={entry.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 capitalize text-foreground-muted">
            <span
              className="h-2 w-2 rounded-full"
              // Runtime paint value supplied by Recharts; not expressible as a class.
              style={{ background: entry.color }}
            />
            {entry.name}
          </span>
          <span className="font-mono font-semibold tabular-nums text-foreground">{entry.value}</span>
        </div>
      ))}
    </div>
  );
}

/** "2027-01-02" as "2 Jan", without moving it to another time zone. */
function shortDay(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(day.getTime()) ? date : day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function ThreatChart({ data }: ThreatChartProps) {
  return (
    <>
    <table className="sr-only">
      <caption>Incidents per day by severity</caption>
      <thead>
        <tr><th scope="col">Day</th>{SERIES.map(({ key }) => <th key={key} scope="col">{key}</th>)}</tr>
      </thead>
      <tbody>
        {data.map((day) => (
          <tr key={day.date}><th scope="row">{shortDay(day.date)}</th>{SERIES.map(({ key }) => <td key={key}>{day[key]}</td>)}</tr>
        ))}
      </tbody>
    </table>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 5, right: 4, left: -24, bottom: 0 }} barCategoryGap="38%">
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDay} tick={{ fontSize: 13, fill: 'hsl(var(--foreground-muted))' }} tickLine={false} axisLine={false} />
        {/* allowDecimals=false: these are counts of incidents, so a "2.5" tick
            would imply a precision the data does not have. */}
        <YAxis tick={{ fontSize: 13, fill: 'hsl(var(--foreground-muted))' }} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsl(var(--surface-sunken))' }} />
        <Legend iconType="circle" iconSize={8} formatter={(value) => <span className="text-sm capitalize text-foreground-muted">{value}</span>} />
        {SERIES.map(({ key, color }) => (
          <Bar key={key} dataKey={key} stackId="day" fill={color} stroke="hsl(var(--surface))" strokeWidth={2} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
    </>
  );
}
