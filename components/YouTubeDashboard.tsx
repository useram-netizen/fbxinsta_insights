"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { GhlPostItem, GhlSocialAccount, GhlStatisticsResults } from "@/lib/ghl";

interface ApiResponse {
  ok: boolean;
  error?: string;
  locationId: string;
  account: GhlSocialAccount;
  accounts: GhlSocialAccount[];
  range: { startDate: string; endDate: string };
  prevRange: { startDate: string; endDate: string };
  stats: GhlStatisticsResults;
  posts?: GhlPostItem[];
}

type MetricKey = "likes" | "comments" | "followers" | "posts";
type RangePreset = "7" | "14" | "30";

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
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function ChangePill({ change }: { change?: number | string }) {
  if (change === undefined || change === null || change === "") return null;
  const num = Number(change);
  if (Number.isNaN(num)) return null;
  if (num === 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-neutral-400">
        0%
      </span>
    );
  }
  const positive = num > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
        positive
          ? "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/25"
          : "bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/25"
      }`}
    >
      {positive ? "↑" : "↓"} {Math.abs(num).toFixed(1)}%
    </span>
  );
}

function MiniSparkline({
  values,
  color = "#FF0000",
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
        <linearGradient id={`yt-spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#yt-spark-${id})`} />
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
            <linearGradient id="ytGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FF0000" />
              <stop offset="60%" stopColor="#FF4E45" />
              <stop offset="100%" stopColor="#FB7185" />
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
            stroke="url(#ytGaugeGrad)"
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

function YtAreaChart({
  labels,
  values,
  metricLabel,
}: {
  labels: string[];
  values: number[];
  metricLabel: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!labels.length) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-neutral-500">
        No time-series data returned for this date range.
      </div>
    );
  }

  const width = 760;
  const height = 250;
  const padL = 46;
  const padR = 26;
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
    const y = padT + plotH - (val / maxVal) * plotH;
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

  return (
    <div className="relative w-full cursor-pointer select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-64 w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="ytLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FF0000" />
            <stop offset="60%" stopColor="#FF4E45" />
            <stop offset="100%" stopColor="#FB7185" />
          </linearGradient>
          <linearGradient id="ytAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FF0000" stopOpacity="0.34" />
            <stop offset="65%" stopColor="#FF4E45" stopOpacity="0.08" />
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

        <path d={areaPath} fill="url(#ytAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="url(#ytLineGrad)"
          strokeWidth="3.5"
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
          return (
            <g key={pt.label}>
              {isPeak && (
                <circle cx={pt.x} cy={pt.y} r={11} fill="rgba(255, 0, 0, 0.22)" />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 6.5 : isPeak ? 5.5 : 4}
                fill={isHovered || isPeak ? "#FFFFFF" : "#FF0000"}
                stroke="#0B0B0F"
                strokeWidth="2.5"
              />
              <text
                x={pt.x}
                y={height - 8}
                textAnchor="middle"
                fill={isHovered ? "#FFFFFF" : isPeak ? "#FCA5A5" : "#737373"}
                fontSize="10.5"
                fontWeight={isHovered || isPeak ? "600" : "400"}
              >
                {pt.label}
              </text>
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
            <span className="font-normal text-neutral-400">{metricLabel}</span>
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

export default function YouTubeDashboard() {
  const searchParams = useSearchParams();
  const initialLocationId = searchParams.get("locationId") || undefined;

  const [preset, setPreset] = useState<RangePreset>("30");
  const [activeMetric, setActiveMetric] = useState<MetricKey>("likes");
  const [showRawJson, setShowRawJson] = useState<boolean>(false);

  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (initialLocationId) qs.set("locationId", initialLocationId);
      qs.set("days", preset);

      const res = await fetch(`/api/youtube-stats?${qs.toString()}`, {
        cache: "no-store",
      });
      const json: ApiResponse = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to load YouTube statistics");
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load YouTube stats");
    } finally {
      setLoading(false);
    }
  }, [initialLocationId, preset]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const stats = data?.stats;

  const kpis = useMemo(() => {
    if (!stats) return null;
    const views =
      stats.breakdowns?.reach?.platforms?.youtube?.value ??
      stats.breakdowns?.reach?.total ??
      0;
    const viewsChange = stats.breakdowns?.reach?.platforms?.youtube?.change;

    const subscribers =
      stats.platformTotals?.followers?.youtube?.total ??
      stats.totals?.followers ??
      0;
    const subscribersSeries = stats.platformTotals?.followers?.youtube?.series || [];

    const posts =
      stats.breakdowns?.posts?.platforms?.youtube?.value ??
      stats.totals?.posts ??
      0;
    const postsChange = stats.breakdowns?.posts?.platforms?.youtube?.change;
    const postsSeries = stats.postPerformance?.posts?.youtube || [];

    const likes =
      stats.breakdowns?.engagement?.youtube?.likes ?? stats.totals?.likes ?? 0;
    const comments =
      stats.breakdowns?.engagement?.youtube?.comments ??
      stats.totals?.comments ??
      0;
    const shares = stats.breakdowns?.engagement?.youtube?.shares ?? 0;
    const engagementTotal = likes + comments + shares;
    const engagementChange = stats.breakdowns?.engagement?.youtube?.change;
    const likesSeries =
      stats.platformTotals?.likes?.youtube?.series ||
      stats.postPerformance?.likes ||
      [];
    const commentsSeries = stats.postPerformance?.comments || [];

    const engagementRate = views > 0 ? (engagementTotal / views) * 100 : 0;
    const viewsPerVideo = posts > 0 ? views / posts : 0;

    return {
      views,
      viewsChange,
      subscribers,
      subscribersSeries,
      posts,
      postsChange,
      postsSeries,
      likes,
      comments,
      shares,
      engagementTotal,
      engagementChange,
      likesSeries,
      commentsSeries,
      engagementRate,
      viewsPerVideo,
    };
  }, [stats]);

  const chartSeries = useMemo(() => {
    if (!stats) return { labels: [], values: [] };
    const labels = stats.dayRange || [];
    let values: number[] = [];
    switch (activeMetric) {
      case "likes":
        values =
          stats.platformTotals?.likes?.youtube?.series ||
          stats.postPerformance?.likes ||
          [];
        break;
      case "comments":
        values = stats.postPerformance?.comments || [];
        break;
      case "followers":
        values = stats.platformTotals?.followers?.youtube?.series || [];
        break;
      case "posts":
        values = stats.postPerformance?.posts?.youtube || [];
        break;
    }
    return { labels, values };
  }, [stats, activeMetric]);

  const weeklyRows = useMemo(() => {
    if (!stats?.dayRange?.length) return [];
    const fol = stats.platformTotals?.followers?.youtube?.series || [];
    const lik = stats.platformTotals?.likes?.youtube?.series || [];
    const com = stats.postPerformance?.comments || [];
    const pos = stats.postPerformance?.posts?.youtube || [];
    const maxLik = Math.max(1, ...lik);

    return stats.dayRange.map((label, idx) => ({
      label,
      followers: fol[idx] ?? 0,
      likes: lik[idx] ?? 0,
      comments: com[idx] ?? 0,
      posts: pos[idx] ?? 0,
      likPct: ((lik[idx] ?? 0) / maxLik) * 100,
      isPeak: (lik[idx] ?? 0) === maxLik && maxLik > 0,
    }));
  }, [stats]);

  return (
    <div className="text-neutral-100 antialiased selection:bg-red-500/30">
      {/* Ambient YouTube Crimson Aura */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,_rgba(255,0,0,0.16),_rgba(255,78,69,0.06)_45%,_transparent_75%)]" />

      <div className="relative mx-auto max-w-6xl space-y-5 px-4 pb-6 pt-4 sm:px-6">
        <header className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#101014]/90 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="rounded-full bg-gradient-to-tr from-[#FF0000] to-[#FF4E45] p-[2.5px] shadow-[0_0_24px_rgba(255,0,0,0.3)]">
              <div className="rounded-full bg-[#050507] p-[2px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/icons/youtube-3d.jpg"
                  alt="YT"
                  className="h-12 w-12 rounded-full object-cover"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  {data?.account?.name || "YouTube Insights"}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live GHL API
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-400">
                {data?.range
                  ? `${formatDateShort(data.range.startDate)} – ${formatDateShort(data.range.endDate)} · ${stats?.grouping || "weekly"} analytics`
                  : "Connecting to GoHighLevel YouTube stats..."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/80 p-1">
              {(["7", "14", "30"] as RangePreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPreset(p)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    preset === p
                      ? "bg-gradient-to-r from-[#FF0000] to-[#FF4E45] text-white shadow-sm"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  {p}D
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="rounded-xl border border-white/10 bg-[#18181F] px-3 py-1.5 text-xs font-medium text-neutral-300 transition hover:bg-white/10"
            >
              {showRawJson ? "Hide Raw JSON" : "Verify Raw JSON"}
            </button>

            <button
              type="button"
              onClick={loadStats}
              disabled={loading}
              className="rounded-xl border border-white/10 bg-[#18181F] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-50"
            >
              {loading ? "Syncing..." : "Refresh"}
            </button>
          </div>
        </header>

        {showRawJson && data && (
          <div className="rounded-2xl border border-white/10 bg-[#0B0B0F] p-4">
            <pre className="max-h-72 overflow-auto rounded-xl bg-black p-3 text-[11px] leading-relaxed text-emerald-300">
              {JSON.stringify(data.stats, null, 2)}
            </pre>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
            <strong>API Error:</strong> {error}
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
          </div>
        )}

        {kpis && stats && (
          <>
            {/* Executive Hero Spotlight */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#FF0000]/35 via-[#FF4E45]/25 to-[#FB7185]/20 p-[1px]">
              <div className="grid grid-cols-1 gap-5 rounded-[23px] bg-[#0D0D12] p-5 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-6 space-y-3">
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/icons/youtube-3d.jpg"
                      alt="YouTube 3D"
                      className="h-11 w-11 rounded-2xl border border-red-500/30 object-cover shadow-[0_0_20px_rgba(255,0,0,0.28)]"
                    />
                    <div className="inline-flex items-center gap-2 rounded-full border border-red-500/25 bg-red-500/10 px-3 py-1 text-[11px] font-medium text-red-300">
                      YouTube Channel Pulse
                    </div>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="text-4xl font-bold tracking-tight tabular-nums text-white sm:text-5xl">
                      {formatNumber(kpis.views)}
                    </span>
                    <span className="text-sm font-medium text-neutral-400">
                      video views / reach
                    </span>
                    <ChangePill change={kpis.viewsChange} />
                  </div>
                  <p className="text-xs leading-relaxed text-neutral-400">
                    Published <strong className="text-white">{formatNumber(kpis.posts)}</strong> videos, gaining{" "}
                    <strong className="text-emerald-400">+{formatNumber(kpis.subscribers)}</strong> subscribers and{" "}
                    <strong className="text-red-300">{formatNumber(kpis.engagementTotal)}</strong> total interactions.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:col-span-6">
                  <RadialGauge
                    percent={Math.min(100, kpis.engagementRate * 8)}
                    valueText={`${kpis.engagementRate.toFixed(1)}%`}
                    label="Engagement Rate"
                    sublabel="Interactions ÷ Views"
                  />
                  <RadialGauge
                    percent={Math.min(100, (kpis.viewsPerVideo / 100) * 100)}
                    valueText={formatNumber(kpis.viewsPerVideo)}
                    label="Avg. Views / Video"
                    sublabel="Views ÷ Published"
                  />
                </div>
              </div>
            </section>

            {/* KPI Strip */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-400">Views / Reach</span>
                  <ChangePill change={kpis.viewsChange} />
                </div>
                <div className="mt-2 text-xl font-bold tabular-nums text-white">
                  {formatNumber(kpis.views)}
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="text-xs text-neutral-400">New Subscribers</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-emerald-400">
                    +{formatNumber(kpis.subscribers)}
                  </div>
                  <MiniSparkline values={kpis.subscribersSeries} color="#34D399" id="subs" />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-400">Interactions</span>
                  <ChangePill change={kpis.engagementChange} />
                </div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatNumber(kpis.engagementTotal)}
                  </div>
                  <MiniSparkline values={kpis.likesSeries} color="#FF0000" id="likes" />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4">
                <div className="text-xs text-neutral-400">Comments</div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatNumber(kpis.comments)}
                  </div>
                  <MiniSparkline values={kpis.commentsSeries} color="#FF4E45" id="comm" />
                </div>
              </div>

              <div className="col-span-2 rounded-2xl border border-white/[0.08] bg-[#101014] p-4 sm:col-span-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-400">Videos</span>
                  <ChangePill change={kpis.postsChange} />
                </div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-xl font-bold tabular-nums text-white">
                    {formatNumber(kpis.posts)}
                  </div>
                  <MiniSparkline values={kpis.postsSeries} color="#FB7185" id="vids" />
                </div>
              </div>
            </section>

            {/* Trajectory Chart + Interaction Mix */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 cursor-pointer rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Performance Trajectory
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Weekly YouTube activity from GHL API
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.06] bg-black/80 p-1">
                    {(
                      [
                        ["likes", "Likes"],
                        ["comments", "Comments"],
                        ["followers", "Subscribers"],
                        ["posts", "Videos"],
                      ] as [MetricKey, string][]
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
                  <YtAreaChart
                    labels={chartSeries.labels}
                    values={chartSeries.values}
                    metricLabel={activeMetric}
                  />
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div>
                  <h2 className="text-sm font-semibold text-white">Interaction Mix</h2>
                  <p className="text-xs text-neutral-400">Likes, Comments & Shares</p>

                  <div className="mt-5 flex items-center gap-5">
                    <SvgDonut
                      centerValue={formatNumber(kpis.engagementTotal)}
                      centerLabel="Total"
                      segments={[
                        { label: "Likes", value: kpis.likes, color: "#FF0000" },
                        { label: "Comments", value: kpis.comments, color: "#FF4E45" },
                        { label: "Shares", value: kpis.shares, color: "#FB7185" },
                      ]}
                    />

                    <div className="flex-1 space-y-3">
                      {[
                        { label: "Likes", value: kpis.likes, dot: "bg-[#FF0000]" },
                        { label: "Comments", value: kpis.comments, dot: "bg-[#FF4E45]" },
                        { label: "Shares", value: kpis.shares, dot: "bg-[#FB7185]" },
                      ].map((item) => {
                        const pct =
                          kpis.engagementTotal > 0
                            ? (item.value / kpis.engagementTotal) * 100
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

                <div className="mt-6 space-y-2 border-t border-white/[0.06] pt-4 text-xs">
                  <div className="text-[11px] font-medium text-neutral-400">
                    Weekly Velocity
                  </div>
                  {weeklyRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/50 px-3 py-2"
                    >
                      <span className="text-neutral-300">{row.label}</span>
                      <span className="tabular-nums text-red-300">
                        {row.likes} likes · {row.posts} videos
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Published Videos & Shorts */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Published Videos &amp; Shorts
                </h2>
                <p className="text-xs text-neutral-400">
                  Per-video interactions from GoHighLevel Social Planner ({data?.posts?.length || 0} videos)
                </p>
              </div>

              {!data?.posts?.length ? (
                <p className="mt-4 text-xs text-neutral-500">
                  No published YouTube videos found in this date range.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[11px] text-neutral-500">
                        <th className="pb-2.5 font-medium">Video / Short</th>
                        <th className="pb-2.5 font-medium">Published</th>
                        <th className="pb-2.5 text-right font-medium">Likes</th>
                        <th className="pb-2.5 text-right font-medium">Comments</th>
                        <th className="pb-2.5 text-right font-medium">Shares</th>
                        <th className="pb-2.5 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] tabular-nums">
                      {data.posts.map((post) => (
                        <tr key={post.id} className="hover:bg-white/[0.02]">
                          <td className="max-w-md py-3 pr-4">
                            {post.previewLink ? (
                              <a
                                href={post.previewLink}
                                target="_blank"
                                rel="noreferrer"
                                className="line-clamp-2 font-medium text-neutral-200 hover:text-red-400"
                              >
                                {post.summary}
                              </a>
                            ) : (
                              <span className="line-clamp-2 font-medium text-neutral-200">
                                {post.summary}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap text-neutral-400">
                            {formatDateShort(post.publishedAt)}
                          </td>
                          <td className="py-3 text-right text-red-300">
                            {formatNumber(post.likes)}
                          </td>
                          <td className="py-3 text-right text-rose-300">
                            {formatNumber(post.comments)}
                          </td>
                          <td className="py-3 text-right text-neutral-300">
                            {formatNumber(post.shares)}
                          </td>
                          <td className="py-3 text-right font-semibold text-white">
                            {formatNumber(post.totalInteractions)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
