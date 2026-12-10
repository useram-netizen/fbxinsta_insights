"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FbDailyRow, FbPostRow } from "@/lib/facebook-csv";

interface FbExtensionData {
  capturedAt?: string;
  views?: {
    metrics?: Record<string, { raw?: string; value?: number | null; change?: string | null }>;
    viewsByContentType?: Record<
      string,
      {
        totalPercent?: number | null;
        followersPercent?: number | null;
        nonFollowersPercent?: number | null;
        estimatedTotal?: number | null;
      }
    >;
    audienceSplit?: Record<string, { percent?: number | null; estimatedCount?: number | null }>;
  } | null;
  engagement?: {
    totalEngagement?: number | null;
    change?: string | null;
    byContentType?: Record<
      string,
      { totalPercent?: number | null; followersPercent?: number | null; nonFollowersPercent?: number | null }
    >;
    audienceSplit?: Record<string, { percent?: number | null }>;
  } | null;
  audience?: {
    followers?: {
      follows?: number | null;
      change?: string | null;
      "Total followers"?: { raw?: string; value?: number | null };
      "Net follows"?: { raw?: string; value?: number | null };
      Unfollows?: { raw?: string; value?: number | null };
    };
    visits?: { total?: number | null; change?: string | null };
    contentDiscovery?: { tab?: string; items?: { label: string; percent: number | null; raw: string }[] };
    ageGender?: { ageBracket: string; totalPercent: number | null; womenPercent: number; menPercent: number }[];
    genderTotals?: { Women: number; Men: number; Unknown: number };
    countries?: { label: string; percent: number | null; raw: string }[];
    cities?: { label: string; percent: number | null; raw: string }[];
  } | null;
}

interface FbApiResponse {
  ok: boolean;
  error?: string;
  dataSource?: "supabase" | "local-csv";
  account: {
    name: string;
    profilePageId: string | null;
    contentPageId: string | null;
  };
  sources: {
    profileCsv: string | null;
    contentCsv: string | null;
  };
  availableRange: { startDate: string; endDate: string };
  range: { startDate: string; endDate: string };
  totals: {
    views: number;
    viewers: number;
    impressions: number;
    interactions: number;
    reactions: number;
    comments: number;
    shares: number;
    netFollows: number;
    earnings: number;
    postsCount: number;
  };
  dailySeries: FbDailyRow[];
  contentTypes: {
    type: string;
    count: number;
    views: number;
    impressions: number;
    interactions: number;
  }[];
  topPosts: FbPostRow[];
  extensionData?: FbExtensionData | null;
}

type FbMetricKey = "views" | "viewers" | "impressions" | "interactions" | "netFollows";
type RangePreset = "7" | "14" | "30" | "custom";

function formatNumber(val: number | undefined | null): string {
  if (val === undefined || val === null || Number.isNaN(val)) return "0";
  return new Intl.NumberFormat("en-US").format(Math.round(val));
}

function formatCompact(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return String(Math.round(val));
}

function formatDateShort(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function MiniSparkline({
  values,
  color = "#1877F2",
  id,
}: {
  values: number[];
  color?: string;
  id: string;
}) {
  if (!values || values.length < 2) return null;
  const w = 96;
  const h = 30;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);

  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - 4 - ((v - min) / span) * (h - 8);
    return { x, y };
  });

  const d = pts.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x} ${pt.y}`;
    const prev = arr[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, "");

  const areaD = `${d} L ${pts[pts.length - 1].x} ${h} L ${pts[0].x} ${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-24 shrink-0 overflow-visible">
      <defs>
        <linearGradient id={`fb-spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#fb-spark-${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function RadialGauge({
  percent,
  label,
  sublabel,
  valueText,
}: {
  percent: number;
  label: string;
  sublabel: string;
  valueText: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 42;
  const c = Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.06] bg-black/50 p-4">
      <div className="relative h-20 w-36 overflow-hidden">
        <svg viewBox="0 0 100 56" className="h-full w-full">
          <defs>
            <linearGradient id="fbGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1877F2" />
              <stop offset="60%" stopColor="#00A3FF" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
          </defs>
          <path
            d="M 8 50 A 42 42 0 0 1 92 50"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M 8 50 A 42 42 0 0 1 92 50"
            fill="none"
            stroke="url(#fbGaugeGrad)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${c}`}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <span className="text-xl font-bold tracking-tight tabular-nums text-white">
            {valueText}
          </span>
        </div>
      </div>
      <div className="mt-2 text-center">
        <div className="text-xs font-semibold text-neutral-200">{label}</div>
        <div className="text-[10px] text-neutral-500">{sublabel}</div>
      </div>
    </div>
  );
}

function FbAreaChart({
  rows,
  metric,
}: {
  rows: FbDailyRow[];
  metric: FbMetricKey;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!rows.length) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-neutral-500">
        No daily CSV rows in this date range.
      </div>
    );
  }

  const values = rows.map((r) => r[metric]);
  const labels = rows.map((r) => r.label);

  const width = 760;
  const height = 250;
  const padL = 46;
  const padR = 20;
  const padT = 26;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(1, ...values);
  const peakIdx = values.indexOf(Math.max(...values));
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));

  const points = values.map((val, i) => {
    const x =
      values.length === 1
        ? padL + plotW / 2
        : padL + (i / (values.length - 1)) * plotW;
    const y = padT + plotH - (Math.max(0, val) / maxVal) * plotH;
    return { x, y, val, label: labels[i] };
  });

  const linePath = points.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x} ${pt.y}`;
    const prev = arr[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, "");

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${padT + plotH} L ${points[0].x} ${padT + plotH} Z`
      : "";

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;
  const labelStep = Math.max(1, Math.ceil(points.length / 7));

  return (
    <div className="relative w-full select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-64 w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="fbLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1877F2" />
            <stop offset="55%" stopColor="#00A3FF" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id="fbAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1877F2" stopOpacity="0.38" />
            <stop offset="65%" stopColor="#00A3FF" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, idx) => {
          const y = padT + plotH - (tick / maxVal) * plotH;
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 4"
              />
              <text x={padL - 10} y={y + 4} textAnchor="end" fill="#737373" fontSize="10">
                {formatCompact(tick)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#fbAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="url(#fbLineGrad)"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padT}
            x2={activePoint.x}
            y2={padT + plotH}
            stroke="rgba(255,255,255,0.22)"
            strokeDasharray="3 3"
          />
        )}

        {points.map((pt, i) => {
          const isHovered = hoverIdx === i;
          const isPeak = i === peakIdx && pt.val > 0;
          const showLabel = i % labelStep === 0 || i === points.length - 1;
          return (
            <g key={pt.label}>
              {isPeak && (
                <circle cx={pt.x} cy={pt.y} r={9} fill="rgba(24, 119, 242, 0.25)" />
              )}
              {(isHovered || isPeak || points.length <= 14) && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6 : isPeak ? 4.5 : 3}
                  fill={isHovered || isPeak ? "#FFFFFF" : "#38BDF8"}
                  stroke="#0B0B0F"
                  strokeWidth="2"
                />
              )}
              {showLabel && (
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  fill={isHovered ? "#FFFFFF" : "#737373"}
                  fontSize="10"
                >
                  {pt.label}
                </text>
              )}
              <rect
                x={pt.x - plotW / Math.max(2, points.length * 2)}
                y={padT}
                width={plotW / Math.max(1, points.length)}
                height={plotH + padB}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(i)}
              />
            </g>
          );
        })}
      </svg>

      {activePoint && (
        <div
          style={{
            left: `${(activePoint.x / width) * 100}%`,
            top: `${Math.max(4, ((activePoint.y - 48) / height) * 100)}%`,
          }}
          className="pointer-events-none absolute -translate-x-1/2 rounded-xl border border-white/15 bg-[#18181F]/95 px-3 py-1.5 shadow-2xl backdrop-blur-md"
        >
          <div className="text-[10px] font-medium text-neutral-400">
            {activePoint.label}
          </div>
          <div className="text-xs font-bold tabular-nums text-white">
            {formatNumber(activePoint.val)}{" "}
            <span className="font-normal text-neutral-400">{metric}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function SvgDonut({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: { label: string; value: number; color: string }[];
  centerValue: string;
  centerLabel: string;
}) {
  const total = segments.reduce((s, seg) => s + seg.value, 0) || 1;
  const r = 46;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="12"
        />
        {segments.map((seg) => {
          const dash = (seg.value / total) * circumference;
          const dashOffset = -offset;
          offset += dash;
          return (
            <circle
              key={seg.label}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth="12"
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={dashOffset}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-bold tracking-tight tabular-nums text-white">
          {centerValue}
        </span>
        <span className="text-[10px] uppercase tracking-wider text-neutral-400">
          {centerLabel}
        </span>
      </div>
    </div>
  );
}

export default function FacebookDashboard({
  platformSwitcher,
}: {
  platformSwitcher: React.ReactNode;
}) {
  const [preset, setPreset] = useState<RangePreset>("30");
  const [customStart, setCustomStart] = useState<string>("2026-11-11");
  const [customEnd, setCustomEnd] = useState<string>("2026-12-09");
  const [activeMetric, setActiveMetric] = useState<FbMetricKey>("views");
  const [postFilter, setPostFilter] = useState<string>("ALL");

  const [data, setData] = useState<FbApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (preset === "custom") {
        qs.set("startDate", customStart);
        qs.set("endDate", customEnd);
      } else {
        qs.set("days", preset);
      }

      const res = await fetch(`/api/facebook-stats?${qs.toString()}`, {
        cache: "no-store",
      });
      const json: FbApiResponse = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to load Facebook CSV stats");
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Facebook stats");
    } finally {
      setLoading(false);
    }
  }, [preset, customStart, customEnd]);

  useEffect(() => {
    if (preset !== "custom") {
      loadStats();
    }
  }, [preset, loadStats]);

  const peakDay = useMemo(() => {
    if (!data?.dailySeries?.length) return null;
    return data.dailySeries.reduce((best, cur) =>
      cur.views > best.views ? cur : best
    );
  }, [data]);

  const filteredPosts = useMemo(() => {
    if (!data?.topPosts) return [];
    if (postFilter === "ALL") return data.topPosts;
    return data.topPosts.filter((p) => p.postType === postFilter);
  }, [data, postFilter]);

  const totals = data?.totals;
  const engagementRate =
    totals && totals.viewers > 0
      ? (totals.interactions / totals.viewers) * 100
      : 0;
  const replayMultiplier =
    totals && totals.viewers > 0 ? totals.views / totals.viewers : 0;

  return (
    <div className="min-h-screen bg-[#050507] text-neutral-100 antialiased selection:bg-sky-500/30">
      {/* Ambient Facebook Blue Aura */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,_rgba(24,119,242,0.18),_rgba(0,163,255,0.07)_45%,_transparent_75%)]" />

      <div className="relative mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
        {/* Header Bar */}
        <header className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#101014]/90 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="rounded-full bg-gradient-to-tr from-[#1877F2] via-[#00A3FF] to-[#38BDF8] p-[2.5px] shadow-[0_0_24px_rgba(24,119,242,0.35)]">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#050507] text-sm font-bold text-sky-400">
                FB
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  {data?.account?.name || "Facebook Insights"}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
                  CSV Sync
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-400">
                {data?.range
                  ? `${formatDateShort(data.range.startDate)} – ${formatDateShort(data.range.endDate)} · ${data.dailySeries.length} daily rows`
                  : "Loading Facebook CSV analytics..."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {platformSwitcher}

            <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/80 p-1">
              {(["7", "14", "30", "custom"] as RangePreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPreset(p)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    preset === p
                      ? "bg-gradient-to-r from-[#1877F2] to-[#00A3FF] text-white shadow-sm"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  {p === "custom" ? "Custom" : `${p}D`}
                </button>
              ))}
            </div>

            {preset === "custom" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#18181F] px-2 py-1 text-xs text-neutral-200"
                />
                <span className="text-xs text-neutral-500">–</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#18181F] px-2 py-1 text-xs text-neutral-200"
                />
                <button
                  type="button"
                  onClick={loadStats}
                  className="rounded-lg bg-[#1877F2] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1465d0]"
                >
                  Apply
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={loadStats}
              disabled={loading}
              className="rounded-xl border border-white/10 bg-[#18181F] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              {loading ? "Loading..." : "Refresh"}
            </button>
          </div>
        </header>

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
            <strong>Error:</strong> {error}
          </div>
        )}

        {loading && !data && (
          <div className="space-y-5">
            <div className="h-44 animate-pulse rounded-3xl border border-white/[0.06] bg-[#101014]" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]"
                />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
              <div className="h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
            </div>
          </div>
        )}

        {totals && data && (
          <>
            {/* Executive Hero Spotlight */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1877F2]/35 via-[#00A3FF]/30 to-[#38BDF8]/25 p-[1px]">
              <div className="grid grid-cols-1 gap-5 rounded-[23px] bg-[#0D0D12] p-5 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-6 space-y-3">
                  <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1 text-[11px] font-medium text-sky-300">
                    Facebook Performance Pulse
                  </div>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="text-4xl font-bold tracking-tight tabular-nums text-white sm:text-5xl">
                      {formatNumber(totals.views)}
                    </span>
                    <span className="text-sm font-medium text-neutral-400">
                      total views
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-neutral-400">
                    Generated <strong className="text-white">{formatNumber(totals.impressions)}</strong> impressions
                    {peakDay ? (
                      <>
                        , peaking on <strong className="text-sky-300">{peakDay.label}</strong> ({formatNumber(peakDay.views)} views)
                      </>
                    ) : null}
                    {" "}across <strong className="text-white">{totals.postsCount}</strong> published posts.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:col-span-6">
                  <RadialGauge
                    percent={Math.min(100, engagementRate * 5)}
                    valueText={`${engagementRate.toFixed(1)}%`}
                    label="Interaction Rate"
                    sublabel="Interactions ÷ Viewers"
                  />
                  <RadialGauge
                    percent={Math.min(100, replayMultiplier * 30)}
                    valueText={`${replayMultiplier.toFixed(2)}×`}
                    label="Views / Viewer"
                    sublabel="Views ÷ Daily Viewers"
                  />
                </div>
              </div>
            </section>

            {/* KPI Strip with Daily Sparklines */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="text-xs text-neutral-400">Views</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatNumber(totals.views)}
                  </div>
                  <MiniSparkline
                    values={data.dailySeries.map((r) => r.views)}
                    color="#1877F2"
                    id="views"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="text-xs text-neutral-400">Impressions</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatNumber(totals.impressions)}
                  </div>
                  <MiniSparkline
                    values={data.dailySeries.map((r) => r.impressions)}
                    color="#00A3FF"
                    id="impr"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="text-xs text-neutral-400">Viewers (Sum)</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatNumber(totals.viewers)}
                  </div>
                  <MiniSparkline
                    values={data.dailySeries.map((r) => r.viewers)}
                    color="#38BDF8"
                    id="viewers"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="text-xs text-neutral-400">Interactions</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatNumber(totals.interactions)}
                  </div>
                  <MiniSparkline
                    values={data.dailySeries.map((r) => r.interactions)}
                    color="#60A5FA"
                    id="inter"
                  />
                </div>
              </div>

              <div className="col-span-2 rounded-2xl border border-white/[0.08] bg-[#101014] p-4 sm:col-span-1">
                <div className="text-xs text-neutral-400">Net Follows</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="bg-gradient-to-r from-[#1877F2] to-[#38BDF8] bg-clip-text text-xl font-bold tabular-nums text-transparent">
                    {totals.netFollows >= 0 ? `+${formatNumber(totals.netFollows)}` : formatNumber(totals.netFollows)}
                  </div>
                  <MiniSparkline
                    values={data.dailySeries.map((r) => r.netFollows)}
                    color="#34D399"
                    id="follows"
                  />
                </div>
              </div>
            </section>

            {/* Daily Trend Chart + Interaction Mix Donut */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Daily Performance Trajectory
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Day-by-day data from Profile Activity CSV
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.06] bg-black/80 p-1">
                    {(
                      [
                        ["views", "Views"],
                        ["impressions", "Impressions"],
                        ["viewers", "Viewers"],
                        ["interactions", "Interactions"],
                        ["netFollows", "Follows"],
                      ] as [FbMetricKey, string][]
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveMetric(key)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          activeMetric === key
                            ? "bg-white/12 text-white"
                            : "text-neutral-400 hover:text-neutral-200"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5">
                  <FbAreaChart rows={data.dailySeries} metric={activeMetric} />
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div>
                  <h2 className="text-sm font-semibold text-white">Interaction Mix</h2>
                  <p className="text-xs text-neutral-400">
                    Reactions, Comments & Shares
                  </p>

                  <div className="mt-5 flex items-center gap-5">
                    <SvgDonut
                      centerValue={formatNumber(totals.interactions)}
                      centerLabel="Total"
                      segments={[
                        { label: "Reactions", value: totals.reactions, color: "#1877F2" },
                        { label: "Comments", value: totals.comments, color: "#00A3FF" },
                        { label: "Shares", value: totals.shares, color: "#38BDF8" },
                      ]}
                    />

                    <div className="flex-1 space-y-3">
                      {[
                        { label: "Reactions", value: totals.reactions, dot: "bg-[#1877F2]" },
                        { label: "Comments", value: totals.comments, dot: "bg-[#00A3FF]" },
                        { label: "Shares", value: totals.shares, dot: "bg-[#38BDF8]" },
                      ].map((item) => {
                        const pct =
                          totals.interactions > 0
                            ? (item.value / totals.interactions) * 100
                            : 0;
                        return (
                          <div key={item.label} className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-2 text-neutral-300">
                              <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
                              {item.label}
                            </span>
                            <span className="font-semibold tabular-nums text-white">
                              {formatNumber(item.value)}{" "}
                              <span className="font-normal text-neutral-500">
                                ({pct.toFixed(0)}%)
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Content Type Split from Content CSV */}
                <div className="mt-6 space-y-2 border-t border-white/[0.06] pt-4">
                  <div className="text-[11px] font-medium text-neutral-400">
                    Published Content Mix (Content CSV)
                  </div>
                  {data.contentTypes.map((ct) => (
                    <div
                      key={ct.type}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/50 px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-white">
                        {ct.type} <span className="text-neutral-500">({ct.count})</span>
                      </span>
                      <span className="tabular-nums text-sky-300">
                        {formatNumber(ct.views)} views · {formatNumber(ct.interactions)} int.
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Top Performing Posts Table */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Top Performing Posts
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Lifetime metrics for posts published in selected window
                  </p>
                </div>
                <div className="flex gap-1 rounded-xl border border-white/[0.06] bg-black/80 p-1">
                  {["ALL", "Reel", "Photo"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setPostFilter(t)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        postFilter === t
                          ? "bg-[#1877F2] text-white"
                          : "text-neutral-400 hover:text-white"
                      }`}
                    >
                      {t === "ALL" ? "All" : `${t}s`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] text-neutral-500">
                      <th className="pb-2.5 font-medium">Post</th>
                      <th className="pb-2.5 font-medium">Type</th>
                      <th className="pb-2.5 font-medium">Published</th>
                      <th className="pb-2.5 text-right font-medium">Views</th>
                      <th className="pb-2.5 text-right font-medium">Impr.</th>
                      <th className="pb-2.5 text-right font-medium">Int.</th>
                      <th className="pb-2.5 text-right font-medium">Dist.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] tabular-nums">
                    {filteredPosts.map((post) => (
                      <tr key={post.postId} className="hover:bg-white/[0.02]">
                        <td className="max-w-xs py-3 pr-4">
                          {post.permalink ? (
                            <a
                              href={post.permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="line-clamp-2 font-medium text-neutral-200 hover:text-sky-400"
                            >
                              {post.title}
                            </a>
                          ) : (
                            <span className="line-clamp-2 font-medium text-neutral-200">
                              {post.title}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-neutral-300">
                            {post.postType}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-neutral-400 whitespace-nowrap">
                          {post.publishTime}
                        </td>
                        <td className="py-3 text-right font-semibold text-white">
                          {formatNumber(post.views)}
                        </td>
                        <td className="py-3 text-right text-neutral-300">
                          {formatNumber(post.impressions)}
                        </td>
                        <td className="py-3 text-right text-sky-300">
                          {formatNumber(post.interactions)}
                        </td>
                        <td className="py-3 text-right text-neutral-400">
                          {post.distribution || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Extension Snapshot: Demographics, Traffic Sources & Content Breakdowns */}
            {data.extensionData ? (
              <section className="space-y-4">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  {/* Gender Donut */}
                  <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                    <h2 className="text-sm font-semibold text-white">Audience Gender</h2>
                    <p className="text-xs text-neutral-400">
                      {data.extensionData.audience?.followers?.["Total followers"]?.raw
                        ? `${data.extensionData.audience.followers["Total followers"].raw} total followers`
                        : "Synced from Extension"}
                    </p>

                    {data.extensionData.audience?.genderTotals ? (
                      <div className="mt-5 flex flex-col items-center gap-5">
                        <SvgDonut
                          centerValue={
                            data.extensionData.audience.followers?.["Total followers"]?.raw || "100%"
                          }
                          centerLabel="Followers"
                          segments={[
                            {
                              label: "Women",
                              value: data.extensionData.audience.genderTotals.Women,
                              color: "#EC4899",
                            },
                            {
                              label: "Men",
                              value: data.extensionData.audience.genderTotals.Men,
                              color: "#38BDF8",
                            },
                            {
                              label: "Unknown",
                              value: data.extensionData.audience.genderTotals.Unknown,
                              color: "#52525B",
                            },
                          ]}
                        />
                        <div className="grid w-full grid-cols-3 gap-2 text-center">
                          {[
                            {
                              label: "Women",
                              pct: data.extensionData.audience.genderTotals.Women,
                              dot: "bg-pink-500",
                            },
                            {
                              label: "Men",
                              pct: data.extensionData.audience.genderTotals.Men,
                              dot: "bg-sky-400",
                            },
                            {
                              label: "Unknown",
                              pct: data.extensionData.audience.genderTotals.Unknown,
                              dot: "bg-zinc-500",
                            },
                          ].map((g) => (
                            <div
                              key={g.label}
                              className="rounded-xl border border-white/[0.06] bg-black/60 p-2.5"
                            >
                              <div className="flex items-center justify-center gap-1 text-[11px] text-neutral-400">
                                <span className={`h-2 w-2 rounded-full ${g.dot}`} />
                                {g.label}
                              </div>
                              <div className="mt-1 text-sm font-bold tabular-nums text-white">
                                {g.pct.toFixed(1)}%
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-6 text-xs text-neutral-500">
                        Capture Insights → Audience in extension to show gender split.
                      </p>
                    )}
                  </div>

                  {/* Age Distribution */}
                  <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                    <h2 className="text-sm font-semibold text-white">Audience Age</h2>
                    <p className="text-xs text-neutral-400">Age brackets (Women / Men)</p>

                    {data.extensionData.audience?.ageGender?.length ? (
                      <div className="mt-4 space-y-2.5">
                        {data.extensionData.audience.ageGender.map((row) => (
                          <div key={row.ageBracket} className="flex items-center gap-3 text-xs">
                            <span className="w-11 font-medium text-neutral-400">
                              {row.ageBracket}
                            </span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                              <div
                                style={{ width: `${Math.min(100, (row.totalPercent || 0) * 2.5)}%` }}
                                className="h-full rounded-full bg-gradient-to-r from-[#1877F2] to-[#38BDF8]"
                              />
                            </div>
                            <span className="w-16 text-right font-semibold tabular-nums text-white">
                              {(row.totalPercent || 0).toFixed(1)}%
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-6 text-xs text-neutral-500">
                        Capture Insights → Audience to populate age brackets.
                      </p>
                    )}
                  </div>

                  {/* Traffic Sources & Top Countries */}
                  <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5 space-y-4">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        How People Find Content
                      </h2>
                      <p className="text-xs text-neutral-400">Traffic sources &amp; top countries</p>
                    </div>

                    {data.extensionData.audience?.contentDiscovery?.items?.length ? (
                      <div className="space-y-2">
                        {data.extensionData.audience.contentDiscovery.items.map((item) => (
                          <div key={item.label} className="flex items-center justify-between text-xs">
                            <span className="text-neutral-300">{item.label}</span>
                            <span className="font-semibold tabular-nums text-sky-300">
                              {item.raw}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {data.extensionData.audience?.countries?.length ? (
                      <div className="border-t border-white/[0.06] pt-3 space-y-1.5">
                        <div className="text-[11px] font-medium text-neutral-400">
                          Top Countries
                        </div>
                        {data.extensionData.audience.countries.slice(0, 4).map((c) => (
                          <div key={c.label} className="flex items-center justify-between text-xs">
                            <span className="text-neutral-300">{c.label}</span>
                            <span className="tabular-nums text-white">{c.raw}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Views by Content Type & Followers vs Non-Followers */}
                {(data.extensionData.views?.viewsByContentType ||
                  data.extensionData.views?.audienceSplit) && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                      <h2 className="text-sm font-semibold text-white">
                        Views by Content Type
                      </h2>
                      <p className="text-xs text-neutral-400">
                        Followers vs. Non-followers breakdown
                      </p>
                      <div className="mt-4 space-y-2.5">
                        {Object.entries(
                          data.extensionData.views?.viewsByContentType || {}
                        ).map(([type, info]) => (
                          <div key={type} className="flex items-center gap-3 text-xs">
                            <span className="w-24 font-medium text-neutral-300">{type}</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                              <div
                                style={{ width: `${info.totalPercent || 0}%` }}
                                className="h-full rounded-full bg-gradient-to-r from-[#1877F2] to-[#38BDF8]"
                              />
                            </div>
                            <span className="w-28 text-right tabular-nums text-white">
                              <strong>{(info.totalPercent || 0).toFixed(1)}%</strong>{" "}
                              <span className="text-neutral-500">
                                ({info.estimatedTotal ?? "—"})
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                      <h2 className="text-sm font-semibold text-white">
                        Video &amp; Audience Highlights
                      </h2>
                      <p className="text-xs text-neutral-400">
                        From Views &amp; Engagement extension tabs
                      </p>
                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <div className="rounded-xl border border-white/[0.06] bg-black/60 p-3">
                          <div className="text-[11px] text-neutral-400">3-Second Views</div>
                          <div className="mt-1 text-lg font-bold tabular-nums text-white">
                            {data.extensionData.views?.metrics?.["3-second views"]?.raw || "—"}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/[0.06] bg-black/60 p-3">
                          <div className="text-[11px] text-neutral-400">1-Minute Views</div>
                          <div className="mt-1 text-lg font-bold tabular-nums text-white">
                            {data.extensionData.views?.metrics?.["1-minute views"]?.raw || "—"}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/[0.06] bg-black/60 p-3">
                          <div className="text-[11px] text-neutral-400">Watch Time</div>
                          <div className="mt-1 text-lg font-bold tabular-nums text-white">
                            {data.extensionData.views?.metrics?.["Watch time"]?.raw || "—"}
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/[0.06] bg-black/60 p-3">
                          <div className="text-[11px] text-neutral-400">Total Engagement</div>
                          <div className="mt-1 text-lg font-bold tabular-nums text-sky-300">
                            {data.extensionData.engagement?.totalEngagement != null
                              ? formatNumber(data.extensionData.engagement.totalEngagement)
                              : "—"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-2xl border border-dashed border-white/15 bg-[#101014]/60 p-5 text-xs text-neutral-400">
                <strong className="text-white">Extension Insights not synced yet:</strong>{" "}
                Capture <strong>Insights → Views</strong>, <strong>Engagement</strong>, and{" "}
                <strong>Audience</strong> in the Chrome extension and click{" "}
                <strong>Sync to Dashboard</strong> to display Gender, Age, Countries, Traffic
                Sources, and Views by Content Type here.
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
