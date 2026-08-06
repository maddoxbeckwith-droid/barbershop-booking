import { useEffect, useState, useCallback } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Cell,
} from 'recharts';
import { api } from '../lib/api';
import type { Analytics } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { money } from '../lib/format';
import { Spinner, ErrorNote, Empty } from '../components/ui';

/**
 * ANALYTICS
 *
 * Design rule for this page: every number must be one an owner could
 * check against their till. That means revenue counts confirmed and
 * completed bookings only — never cancellations or no-shows. The first
 * time a figure here disagrees with reality, the whole page stops being
 * trusted.
 *
 * Charts are recharts with the palette applied by hand. Default recharts
 * styling (blue/purple, grey grid, boxy tooltip) would be the one place
 * in the app that looks like a different product.
 *
 * NEEDS TESTING: compare total revenue against a week of the diary.
 */

const INK = '#1B3730';
const BRASS = '#C79B3B';
const STEEL = '#8A8A85';
// Repeats after six; a shop with more than six services will reuse the
// first shade, which is fine because the bars are labelled anyway.
const SERIES = ['#C79B3B', '#1B3730', '#0F4C3A', '#A87F28', '#555555', '#B0433A'];

export default function OwnerAnalytics() {
  const { token } = useOwnerAuth();
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<Analytics>('/api/owner/analytics', { token })
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, [token]);

  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorNote onRetry={load}>{error}</ErrorNote>;
  if (!data) return <Spinner label="Crunching your numbers" />;

  const noData = data.bookings.total === 0;
  const trend = data.monthly_trend.map((m) => ({ ...m, revenue: m.revenue_pence / 100 }));

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-3xl sm:text-4xl">Analytics</h1>
          <p className="mt-2 text-steel">All time, across every barber.</p>
        </div>
        <button onClick={load} className="btn-ghost py-2 text-sm">Refresh</button>
      </div>

      {noData ? (
        <div className="mt-10">
          <Empty title="No bookings yet — this page fills up as soon as you take one." />
        </div>
      ) : (
        <>
          {/* ---------- HEADLINE NUMBERS ---------- */}
          <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Total revenue" value={money(data.revenue.total_pence)} big />
            <Stat label="Average booking" value={money(data.revenue.average_per_booking)} />
            <Stat label="Bookings" value={String(data.revenue.bookings)} />
            <Stat
              label="Upcoming"
              value={String(data.bookings.upcoming)}
              sub={`${data.bookings.completed} completed`}
            />
          </div>

          {/* ---------- INSIGHTS ---------- */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Insight
              label="Busiest day"
              value={data.busiest_day ?? '—'}
              note="Worth making sure you're fully staffed."
            />
            <Insight
              label="Busiest hour"
              value={data.busiest_hour ?? '—'}
              note="Your peak — protect it from admin."
            />
          </div>

          {/* ---------- REVENUE TREND ---------- */}
          <Panel title="Revenue, last 12 months" className="mt-8">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke={STEEL} strokeOpacity={0.15} vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: STEEL, fontSize: 12 }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fill: STEEL, fontSize: 12 }} tickLine={false} axisLine={false}
                    tickFormatter={(v: number) => `£${v}`}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: any) => [`£${Number(v).toFixed(2)}`, "Revenue"]}
                  />
                  <Line
                    type="monotone" dataKey="revenue" stroke={BRASS} strokeWidth={2.5}
                    dot={{ fill: BRASS, r: 3 }} activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {/* ---------- BY SERVICE ---------- */}
            <Panel title="Bookings by service">
              {data.services.length === 0 ? (
                <Empty title="No completed bookings yet." />
              ) : (
                <>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.services.slice(0, 6)}
                        layout="vertical"
                        margin={{ top: 4, right: 8, left: 4, bottom: 0 }}
                      >
                        <CartesianGrid stroke={STEEL} strokeOpacity={0.15} horizontal={false} />
                        <XAxis type="number" tick={{ fill: STEEL, fontSize: 12 }} tickLine={false} axisLine={false} allowDecimals={false} />
                        {/* Horizontal bars: service names are long and
                            would be unreadable rotated under a vertical chart. */}
                        <YAxis
                          type="category" dataKey="service_name" width={104}
                          tick={{ fill: INK, fontSize: 12 }} tickLine={false} axisLine={false}
                        />
                        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: BRASS, fillOpacity: 0.06 }} />
                        <Bar dataKey="bookings" radius={[0, 4, 4, 0]}>
                          {data.services.slice(0, 6).map((_, i) => (
                            <Cell key={i} fill={SERIES[i % SERIES.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <Table
                    head={['Service', 'Bookings', 'Revenue']}
                    rows={data.services.map((s) => [
                      s.service_name,
                      String(s.bookings),
                      money(s.revenue_pence),
                    ])}
                  />
                </>
              )}
            </Panel>

            {/* ---------- BY BARBER ---------- */}
            <Panel title="Bookings by barber">
              {data.staff.length === 0 ? (
                <Empty title="No barbers yet." />
              ) : (
                <>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.staff} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid stroke={STEEL} strokeOpacity={0.15} vertical={false} />
                        <XAxis dataKey="staff_name" tick={{ fill: INK, fontSize: 12 }} tickLine={false} axisLine={false} />
                        <YAxis tick={{ fill: STEEL, fontSize: 12 }} tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: BRASS, fillOpacity: 0.06 }} />
                        <Bar dataKey="bookings" fill={BRASS} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <Table
                    head={['Barber', 'Bookings', 'Revenue']}
                    rows={data.staff.map((s) => [
                      s.staff_name,
                      String(s.bookings),
                      money(s.revenue_pence),
                    ])}
                  />
                </>
              )}
            </Panel>
          </div>

          {/* ---------- BOOKING HEALTH ---------- */}
          <Panel title="Booking outcomes" className="mt-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Mini label="Completed" value={data.bookings.completed} tone="good" />
              <Mini label="Upcoming" value={data.bookings.upcoming} />
              <Mini label="Cancelled" value={data.bookings.cancelled} />
              <Mini label="No-shows" value={data.bookings.no_show} tone={data.bookings.no_show > 0 ? 'bad' : undefined} />
            </div>
            {data.bookings.no_show > 0 && (
              <p className="mt-4 border-l-2 border-signal bg-signal-light p-3 text-sm text-steel">
                <strong className="text-ink">{data.bookings.no_show} no-show
                {data.bookings.no_show === 1 ? '' : 's'}</strong> — the number one
                complaint from barbers. If it keeps climbing, reminder texts are
                the usual fix.
              </p>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

/* ------------------------------ bits ------------------------------ */

const tooltipStyle = {
  background: '#fff',
  border: '1px solid rgba(85,85,85,0.2)',
  borderRadius: 8,
  fontSize: 13,
  boxShadow: '0 2px 8px rgba(27,55,48,0.1)',
} as const;

function Stat({ label, value, sub, big }: { label: string; value: string; sub?: string; big?: boolean }) {
  return (
    <div className={`card p-4 ${big ? 'border-brass/40' : ''}`}>
      <p className="label">{label}</p>
      <p className={`mt-1 font-display ${big ? 'text-3xl text-brass-dark' : 'text-2xl text-ink'}`}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[13px] text-steel-light">{sub}</p>}
    </div>
  );
}

function Insight({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="card flex items-center gap-4 p-4">
      <div className="min-w-0 flex-1">
        <p className="label">{label}</p>
        <p className="mt-1 font-display text-2xl">{value}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-steel">{note}</p>
      </div>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'bad' }) {
  const colour = tone === 'good' ? 'text-success' : tone === 'bad' ? 'text-signal' : 'text-ink';
  return (
    <div className="rounded-lg bg-chalk-light p-3 text-center">
      <p className={`font-display text-2xl ${colour}`}>{value}</p>
      <p className="label mt-0.5">{label}</p>
    </div>
  );
}

function Panel({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <h2 className="text-xl">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    // Scrolls horizontally on a phone rather than crushing three columns
    // into 300px.
    <div className="-mx-5 mt-4 overflow-x-auto px-5">
      <table className="table-striped w-full min-w-[320px] text-left text-[15px]">
        <thead>
          <tr className="border-b border-steel/15">
            {head.map((h, i) => (
              <th key={h} className={`label py-2 ${i > 0 ? 'text-right' : ''}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td
                  key={j}
                  className={`px-2 py-2.5 ${j === 0 ? 'font-medium' : 'text-right'} ${
                    j === r.length - 1 ? 'font-display text-brass-dark' : ''
                  }`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
