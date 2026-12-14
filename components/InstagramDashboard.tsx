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

type MetricKey = "impressions" | "followers" | "likes" | "comments" | "posts";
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
      {positive ? "▲" : "▼"} {Math.abs(num).toFixed(1)}%
    </span>
  );
}

function MiniSparkline({
  values,
  color = "#DD2A7B",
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
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#spark-${id})`} />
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
  const c = Math.PI * r; // half circle
  const offset = c - (clamped / 100) * c;

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.06] bg-black/50 p-4">
      <div className="relative h-20 w-36 overflow-hidden">
        <svg viewBox="0 0 100 56" className="h-full w-full">
          <defs>
            <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F58529" />
              <stop offset="50%" stopColor="#DD2A7B" />
              <stop offset="100%" stopColor="#8134AF" />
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
            stroke="url(#gaugeGrad)"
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

function SvgAreaChart({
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
          <linearGradient id="igLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F58529" />
            <stop offset="45%" stopColor="#DD2A7B" />
            <stop offset="80%" stopColor="#8134AF" />
            <stop offset="100%" stopColor="#515BD4" />
          </linearGradient>
          <linearGradient id="igAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#DD2A7B" stopOpacity="0.36" />
            <stop offset="65%" stopColor="#8134AF" stopOpacity="0.09" />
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
              <text
                x={padL - 10}
                y={y + 4}
                textAnchor="end"
                fill="#737373"
                fontSize="10"
              >
                {formatCompact(tick)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#igAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="url(#igLineGrad)"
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
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={11}
                  fill="rgba(221, 42, 123, 0.2)"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 6.5 : isPeak ? 5.5 : 4}
                fill={isHovered || isPeak ? "#FFFFFF" : "#DD2A7B"}
                stroke="#0B0B0F"
                strokeWidth="2.5"
              />
              <text
                x={pt.x}
                y={height - 8}
                textAnchor="middle"
                fill={isHovered ? "#FFFFFF" : isPeak ? "#F9A8D4" : "#737373"}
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

function MetricIcon({ type }: { type: "eye" | "radar" | "users" | "heart" | "grid" }) {
  const cls = "h-4 w-4 text-white";
  switch (type) {
    case "eye":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "radar":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="12" cy="12" r="1" fill="currentColor" />
        </svg>
      );
    case "users":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M19 8v6M22 11h-6" />
        </svg>
      );
    case "heart":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
      );
    case "grid":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <rect width="7" height="7" x="3" y="3" rx="1" />
          <rect width="7" height="7" x="14" y="3" rx="1" />
          <rect width="7" height="7" x="14" y="14" rx="1" />
          <rect width="7" height="7" x="3" y="14" rx="1" />
        </svg>
      );
  }
}

export default function InstagramDashboard() {
  const searchParams = useSearchParams();
  const initialLocationId = searchParams.get("locationId") || undefined;

  const [preset, setPreset] = useState<RangePreset>("30");
  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [activeMetric, setActiveMetric] = useState<MetricKey>("impressions");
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
      if (selectedProfileId) qs.set("profileId", selectedProfileId);
      qs.set("days", preset);

      const res = await fetch(`/api/instagram-stats?${qs.toString()}`, {
        cache: "no-store",
      });
      const json: ApiResponse = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to load Instagram statistics");
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load statistics");
    } finally {
      setLoading(false);
    }
  }, [initialLocationId, selectedProfileId, preset]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const stats = data?.stats;

  const kpis = useMemo(() => {
    if (!stats) return null;
    const impressions =
      stats.breakdowns?.impressions?.platforms?.instagram?.value ??
      stats.platformTotals?.impressions?.instagram?.total ??
      stats.totals?.impressions ??
      0;
    const impressionsChange =
      stats.breakdowns?.impressions?.platforms?.instagram?.change;
    const impressionsSeries =
      stats.platformTotals?.impressions?.instagram?.series ||
      stats.postPerformance?.impressions ||
      [];

    const reach =
      stats.breakdowns?.reach?.platforms?.instagram?.value ??
      stats.breakdowns?.reach?.total ??
      0;
    const reachChange = stats.breakdowns?.reach?.platforms?.instagram?.change;

    const followers =
      stats.platformTotals?.followers?.instagram?.total ??
      stats.totals?.followers ??
      0;
    const followersSeries = stats.platformTotals?.followers?.instagram?.series || [];

    const posts =
      stats.breakdowns?.posts?.platforms?.instagram?.value ??
      stats.totals?.posts ??
      0;
    const postsChange = stats.breakdowns?.posts?.platforms?.instagram?.change;
    const postsSeries = stats.postPerformance?.posts?.instagram || [];

    const likes =
      stats.breakdowns?.engagement?.instagram?.likes ?? stats.totals?.likes ?? 0;
    const comments =
      stats.breakdowns?.engagement?.instagram?.comments ??
      stats.totals?.comments ??
      0;
    const shares = stats.breakdowns?.engagement?.instagram?.shares ?? 0;
    const engagementTotal = likes + comments + shares;
    const engagementChange = stats.breakdowns?.engagement?.instagram?.change;
    const likesSeries =
      stats.platformTotals?.likes?.instagram?.series ||
      stats.postPerformance?.likes ||
      [];

    const engagementRate = reach > 0 ? (engagementTotal / reach) * 100 : 0;
    const amplification = reach > 0 ? impressions / reach : 0;

    return {
      impressions,
      impressionsChange,
      impressionsSeries,
      reach,
      reachChange,
      followers,
      followersSeries,
      posts,
      postsChange,
      postsSeries,
      likes,
      comments,
      shares,
      engagementTotal,
      engagementChange,
      likesSeries,
      engagementRate,
      amplification,
    };
  }, [stats]);

  const chartSeries = useMemo(() => {
    if (!stats) return { labels: [], values: [] };
    const labels = stats.dayRange || [];
    let values: number[] = [];

    switch (activeMetric) {
      case "impressions":
        values =
          stats.platformTotals?.impressions?.instagram?.series ||
          stats.postPerformance?.impressions ||
          [];
        break;
      case "followers":
        values = stats.platformTotals?.followers?.instagram?.series || [];
        break;
      case "likes":
        values =
          stats.platformTotals?.likes?.instagram?.series ||
          stats.postPerformance?.likes ||
          [];
        break;
      case "comments":
        values = stats.postPerformance?.comments || [];
        break;
      case "posts":
        values = stats.postPerformance?.posts?.instagram || [];
        break;
    }

    return { labels, values };
  }, [stats, activeMetric]);

  const weeklyRows = useMemo(() => {
    if (!stats?.dayRange?.length) return [];
    const imp = stats.platformTotals?.impressions?.instagram?.series || [];
    const fol = stats.platformTotals?.followers?.instagram?.series || [];
    const lik = stats.platformTotals?.likes?.instagram?.series || [];
    const com = stats.postPerformance?.comments || [];
    const pos = stats.postPerformance?.posts?.instagram || [];
    const maxImp = Math.max(1, ...imp);

    return stats.dayRange.map((label, idx) => ({
      label,
      impressions: imp[idx] ?? 0,
      followers: fol[idx] ?? 0,
      likes: lik[idx] ?? 0,
      comments: com[idx] ?? 0,
      posts: pos[idx] ?? 0,
      impPct: ((imp[idx] ?? 0) / maxImp) * 100,
      isPeak: (imp[idx] ?? 0) === maxImp && maxImp > 0,
    }));
  }, [stats]);

  const peakWeek = useMemo(
    () => weeklyRows.find((r) => r.isPeak) || null,
    [weeklyRows]
  );

  const ageEntries = useMemo(() => {
    const ageObj = stats?.demographics?.age?.totals || {};
    const order = ["13-17", "18-24", "25-34", "35-44", "45-54", "55-64", "65+"];
    const entries = order
      .filter((k) => k in ageObj)
      .map((k) => ({ label: k, count: ageObj[k] || 0 }));
    const total = entries.reduce((sum, e) => sum + e.count, 0) || 1;
    const max = Math.max(1, ...entries.map((e) => e.count));
    return entries.map((e) => ({
      ...e,
      pct: (e.count / total) * 100,
      barPct: (e.count / max) * 100,
    }));
  }, [stats]);

  const genderEntries = useMemo(() => {
    const genderObj = stats?.demographics?.gender?.totals || {};
    return [
      { key: "male", label: "Male", color: "#38BDF8", dot: "bg-sky-400", data: genderObj.male },
      { key: "female", label: "Female", color: "#EC4899", dot: "bg-pink-500", data: genderObj.female },
      { key: "unknown", label: "Unknown", color: "#52525B", dot: "bg-zinc-500", data: genderObj.unknown },
    ].filter((g) => g.data);
  }, [stats]);

  const topAgeBucket = useMemo(() => {
    if (!ageEntries.length) return null;
    const best = ageEntries.reduce((b, cur) => (cur.count > b.count ? cur : b));
    return best.count > 0 ? best : null;
  }, [ageEntries]);

  return (
    <div className="text-neutral-100 antialiased selection:bg-pink-500/30">
      {/* Ambient Instagram Mesh Glow */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,_rgba(221,42,123,0.16),_rgba(129,52,175,0.08)_45%,_transparent_75%)]" />

      <div className="relative mx-auto max-w-6xl space-y-5 px-4 pb-6 pt-4 sm:px-6">
        {/* Top Profile & Controls Bar */}
        <header className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#101014]/90 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] p-[2.5px] shadow-[0_0_24px_rgba(221,42,123,0.35)]">
              <div className="rounded-full bg-[#050507] p-[2px]">
                {data?.account?.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.account.avatar}
                    alt={data.account.name}
                    className="h-12 w-12 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-900 text-xs font-bold text-white">
                    IG
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  {data?.account?.name ? `@${data.account.name}` : "Instagram Insights"}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live GHL API
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-400">
                {data?.range
                  ? `${formatDateShort(data.range.startDate)} – ${formatDateShort(data.range.endDate)} · ${stats?.grouping || "weekly"} analytics`
                  : "Connecting to GoHighLevel Social Planner..."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data && data.accounts.length > 1 && (
              <select
                value={selectedProfileId || data.account.profileId}
                onChange={(e) => setSelectedProfileId(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#18181F] px-3 py-1.5 text-xs font-medium text-neutral-200 focus:border-pink-500 focus:outline-none"
              >
                {data.accounts.map((acc) => (
                  <option key={acc.profileId} value={acc.profileId}>
                    @{acc.name}
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/80 p-1">
              {(["7", "14", "30"] as RangePreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPreset(p)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    preset === p
                      ? "bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white shadow-sm"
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
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400">
              <span>
                Live response from{" "}
                <code className="text-pink-400">
                  POST /social-media-posting/statistics?locationId={data.locationId}
                </code>
              </span>
              <span>profileId: {data.account.profileId}</span>
            </div>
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
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
              <div className="h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
            </div>
          </div>
        )}

        {kpis && stats && (
          <>
            {/* Executive Hero Spotlight */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#F58529]/30 via-[#DD2A7B]/30 to-[#8134AF]/30 p-[1px]">
              <div className="grid grid-cols-1 gap-5 rounded-[23px] bg-[#0D0D12] p-5 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-6 space-y-3">
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/icons/instagram-3d.jpg"
                      alt="Instagram 3D"
                      className="h-11 w-11 rounded-2xl border border-pink-500/30 object-cover shadow-[0_0_20px_rgba(221,42,123,0.28)]"
                    />
                    <div className="inline-flex items-center gap-2 rounded-full border border-pink-500/25 bg-pink-500/10 px-3 py-1 text-[11px] font-medium text-pink-300">
                      Instagram Performance Pulse
                    </div>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <span className="text-4xl font-bold tracking-tight tabular-nums text-white sm:text-5xl">
                      {formatNumber(kpis.impressions)}
                    </span>
                    <span className="text-sm font-medium text-neutral-400">
                      total impressions
                    </span>
                    <ChangePill change={kpis.impressionsChange} />
                  </div>
                  <p className="text-xs leading-relaxed text-neutral-400">
                    Reached <strong className="text-white">{formatNumber(kpis.reach)}</strong> unique accounts
                    {peakWeek ? (
                      <>
                        , peaking during <strong className="text-pink-300">{peakWeek.label}</strong> ({formatNumber(peakWeek.impressions)} views)
                      </>
                    ) : null}
                    {topAgeBucket ? (
                      <>
                        . Core audience is <strong className="text-white">{topAgeBucket.label}</strong> ({topAgeBucket.pct.toFixed(0)}%).
                      </>
                    ) : "."}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:col-span-6">
                  <RadialGauge
                    percent={Math.min(100, kpis.engagementRate * 4)}
                    valueText={`${kpis.engagementRate.toFixed(1)}%`}
                    label="Engagement Rate"
                    sublabel="Interactions ÷ Reach"
                  />
                  <RadialGauge
                    percent={Math.min(100, kpis.amplification * 25)}
                    valueText={`${kpis.amplification.toFixed(2)}×`}
                    label="Replay Multiplier"
                    sublabel="Impressions ÷ Reach"
                  />
                </div>
              </div>
            </section>

            {/* KPI Strip with Custom Icons & Sparklines */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4 transition hover:border-pink-500/30">
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#F58529] to-[#DD2A7B]">
                    <MetricIcon type="eye" />
                  </div>
                  <ChangePill change={kpis.impressionsChange} />
                </div>
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div>
                    <div className="text-xs text-neutral-400">Impressions</div>
                    <div className="mt-0.5 text-xl font-bold tracking-tight tabular-nums text-white">
                      {formatNumber(kpis.impressions)}
                    </div>
                  </div>
                  <MiniSparkline values={kpis.impressionsSeries} color="#DD2A7B" id="imp" />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4 transition hover:border-purple-500/30">
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#DD2A7B] to-[#8134AF]">
                    <MetricIcon type="radar" />
                  </div>
                  <ChangePill change={kpis.reachChange} />
                </div>
                <div className="mt-3">
                  <div className="text-xs text-neutral-400">Accounts Reached</div>
                  <div className="mt-0.5 text-xl font-bold tracking-tight tabular-nums text-white">
                    {formatNumber(kpis.reach)}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4 transition hover:border-amber-500/30">
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#F58529] to-[#E1306C]">
                    <MetricIcon type="users" />
                  </div>
                </div>
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div>
                    <div className="text-xs text-neutral-400">New Followers</div>
                    <div className="mt-0.5 bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] bg-clip-text text-xl font-bold tracking-tight tabular-nums text-transparent">
                      +{formatNumber(kpis.followers)}
                    </div>
                  </div>
                  <MiniSparkline values={kpis.followersSeries} color="#F58529" id="fol" />
                </div>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-4 transition hover:border-pink-500/30">
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#8134AF] to-[#515BD4]">
                    <MetricIcon type="heart" />
                  </div>
                  <ChangePill change={kpis.engagementChange} />
                </div>
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div>
                    <div className="text-xs text-neutral-400">Interactions</div>
                    <div className="mt-0.5 text-xl font-bold tracking-tight tabular-nums text-white">
                      {formatNumber(kpis.engagementTotal)}
                    </div>
                  </div>
                  <MiniSparkline values={kpis.likesSeries} color="#8134AF" id="eng" />
                </div>
              </div>

              <div className="col-span-2 rounded-2xl border border-white/[0.08] bg-[#101014] p-4 transition hover:border-indigo-500/30 sm:col-span-1">
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#515BD4] to-[#8134AF]">
                    <MetricIcon type="grid" />
                  </div>
                  <ChangePill change={kpis.postsChange} />
                </div>
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div>
                    <div className="text-xs text-neutral-400">Posts Published</div>
                    <div className="mt-0.5 text-xl font-bold tracking-tight tabular-nums text-white">
                      {formatNumber(kpis.posts)}
                    </div>
                  </div>
                  <MiniSparkline values={kpis.postsSeries} color="#515BD4" id="pos" />
                </div>
              </div>
            </section>

            {/* Main Trend Area Chart + Engagement Donut */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 cursor-pointer rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Performance Trajectory
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Peak window highlighted · hover any point for exact metrics
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.06] bg-black/80 p-1">
                    {(
                      [
                        ["impressions", "Impressions"],
                        ["followers", "Followers"],
                        ["likes", "Likes"],
                        ["comments", "Comments"],
                        ["posts", "Posts"],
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
                  <SvgAreaChart
                    labels={chartSeries.labels}
                    values={chartSeries.values}
                    metricLabel={activeMetric}
                  />
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Interaction Mix
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Share of Likes, Comments & Shares
                  </p>

                  <div className="mt-5 flex items-center gap-5">
                    <SvgDonut
                      centerValue={formatNumber(kpis.engagementTotal)}
                      centerLabel="Total"
                      segments={[
                        { label: "Likes", value: kpis.likes, color: "#DD2A7B" },
                        { label: "Comments", value: kpis.comments, color: "#8134AF" },
                        { label: "Shares", value: kpis.shares, color: "#F58529" },
                      ]}
                    />

                    <div className="flex-1 space-y-3">
                      {[
                        { label: "Likes", value: kpis.likes, dot: "bg-[#DD2A7B]" },
                        { label: "Comments", value: kpis.comments, dot: "bg-[#8134AF]" },
                        { label: "Shares", value: kpis.shares, dot: "bg-[#F58529]" },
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

                <div className="mt-6 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-white/[0.06] bg-black/60 p-3">
                    <div className="text-[11px] text-neutral-400">Eng. / Post</div>
                    <div className="mt-1 text-base font-bold tabular-nums text-white">
                      {kpis.posts > 0 ? (kpis.engagementTotal / kpis.posts).toFixed(1) : "0"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.06] bg-black/60 p-3">
                    <div className="text-[11px] text-neutral-400">Views / Post</div>
                    <div className="mt-1 text-base font-bold tabular-nums text-white">
                      {kpis.posts > 0 ? formatNumber(kpis.impressions / kpis.posts) : "0"}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Visual Weekly Velocity + Demographics */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Visual Weekly Velocity */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <h2 className="text-sm font-semibold text-white">Weekly Velocity</h2>
                <p className="text-xs text-neutral-400">Impressions & follower momentum</p>

                <div className="mt-4 space-y-3">
                  {weeklyRows.map((row) => (
                    <div
                      key={row.label}
                      className={`rounded-xl border p-3 transition ${
                        row.isPeak
                          ? "border-pink-500/35 bg-pink-500/[0.06]"
                          : "border-white/[0.06] bg-black/40"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-neutral-200">
                          {row.label}
                          {row.isPeak && (
                            <span className="rounded-full bg-pink-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-pink-300">
                              Peak
                            </span>
                          )}
                        </span>
                        <span className="font-bold tabular-nums text-white">
                          {formatNumber(row.impressions)}{" "}
                          <span className="font-normal text-neutral-500">views</span>
                        </span>
                      </div>

                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          style={{ width: `${row.impPct}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF]"
                        />
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-neutral-400">
                        <span className="text-emerald-400">+{row.followers} followers</span>
                        <span>{row.likes} likes · {row.posts} posts</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gender Donut */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <h2 className="text-sm font-semibold text-white">Audience Gender</h2>
                <p className="text-xs text-neutral-400">Follower demographic split</p>

                {genderEntries.length === 0 ? (
                  <p className="mt-6 text-xs text-neutral-500">No gender data available.</p>
                ) : (
                  <div className="mt-6 flex flex-col items-center gap-6">
                    <SvgDonut
                      centerValue={formatNumber(
                        genderEntries.reduce((s, g) => s + (g.data?.total || 0), 0)
                      )}
                      centerLabel="Sample"
                      segments={genderEntries.map((g) => ({
                        label: g.label,
                        value: g.data?.total || 0,
                        color: g.color,
                      }))}
                    />

                    <div className="grid w-full grid-cols-3 gap-2">
                      {genderEntries.map((g) => (
                        <div
                          key={g.key}
                          className="rounded-xl border border-white/[0.06] bg-black/60 p-3 text-center"
                        >
                          <div className="flex items-center justify-center gap-1 text-[11px] text-neutral-400">
                            <span className={`h-2 w-2 rounded-full ${g.dot}`} />
                            {g.label}
                          </div>
                          <div className="mt-1 text-base font-bold tabular-nums text-white">
                            {(g.data?.percentage || 0).toFixed(1)}%
                          </div>
                          <div className="text-[10px] tabular-nums text-neutral-500">
                            {formatNumber(g.data?.total)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Age Distribution */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">Audience Age</h2>
                    <p className="text-xs text-neutral-400">Age bracket distribution</p>
                  </div>
                  {topAgeBucket && (
                    <span className="rounded-full border border-pink-500/25 bg-pink-500/10 px-2.5 py-0.5 text-[11px] font-medium text-pink-300">
                      Top: {topAgeBucket.label}
                    </span>
                  )}
                </div>

                {ageEntries.length === 0 ? (
                  <p className="mt-6 text-xs text-neutral-500">No age data available.</p>
                ) : (
                  <div className="mt-5 space-y-3">
                    {ageEntries.map((age) => (
                      <div key={age.label} className="flex items-center gap-3 text-xs">
                        <span className="w-11 font-medium text-neutral-400">{age.label}</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            style={{ width: `${age.barPct}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF]"
                          />
                        </div>
                        <span className="w-20 text-right tabular-nums text-neutral-300">
                          <strong className="text-white">{formatNumber(age.count)}</strong>{" "}
                          <span className="text-neutral-500">({age.pct.toFixed(0)}%)</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Per-Post Performance Table */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Published Posts Performance
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Per-post interactions from GoHighLevel Social Planner ({data?.posts?.length || 0} posts)
                  </p>
                </div>
              </div>

              {!data?.posts?.length ? (
                <p className="mt-4 text-xs text-neutral-500">
                  No published Instagram posts found in this date range.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[11px] text-neutral-500">
                        <th className="pb-2.5 font-medium">Post</th>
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
                            <div className="flex items-center gap-3">
                              {post.thumbnailUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={post.thumbnailUrl}
                                  alt=""
                                  className="h-9 w-9 shrink-0 rounded-lg object-cover border border-white/10"
                                />
                              )}
                              {post.previewLink ? (
                                <a
                                  href={post.previewLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="line-clamp-2 font-medium text-neutral-200 hover:text-pink-400"
                                >
                                  {post.summary}
                                </a>
                              ) : (
                                <span className="line-clamp-2 font-medium text-neutral-200">
                                  {post.summary}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pr-3 whitespace-nowrap text-neutral-400">
                            {formatDateShort(post.publishedAt)}
                          </td>
                          <td className="py-3 text-right text-pink-300">
                            {formatNumber(post.likes)}
                          </td>
                          <td className="py-3 text-right text-purple-300">
                            {formatNumber(post.comments)}
                          </td>
                          <td className="py-3 text-right text-amber-300">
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
