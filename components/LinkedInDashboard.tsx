"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  LiDailyRow,
  LiDemographicItem,
  LiPostRow,
  LiTopPostItem,
} from "@/lib/linkedin-xlsx";

type RangePreset = "7" | "14" | "28";
type LiMetricKey = "impressions" | "engagements" | "newFollowers";
type DemoScope = "audience" | "content";

interface LinkedInApiResponse {
  ok: boolean;
  error?: string;
  source: string;
  account: {
    id: string;
    name: string;
    updatedAt: string | null;
  };
  range: {
    startDate: string;
    endDate: string;
    earliestDate: string;
    latestDate: string;
    days: number;
    dateRangeLabel: string | null;
  };
  totals: {
    impressions: number;
    membersReached: number;
    engagements: number;
    newFollowers: number;
    totalFollowers: number;
    followersAsOf: string | null;
    engagementRate: number;
  };
  dailySeries: LiDailyRow[];
  posts: LiPostRow[];
  topPostsByEngagements: LiTopPostItem[];
  topPostsByImpressions: LiTopPostItem[];
  audienceDemographics: LiDemographicItem[];
  contentDemographics: LiDemographicItem[];
}

function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function extractPostSlug(url: string): string {
  const m = url.match(/linkedin\.com\/posts\/([^/?#]+)/i);
  if (!m?.[1]) return url;
  return m[1]
    .replace(/-(?:ugcPost|share)-\d+-[A-Za-z0-9_-]+$/, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function MiniSparkline({
  values,
  stroke = "#0A66C2",
  gradId,
}: {
  values: number[];
  stroke?: string;
  gradId: string;
}) {
  if (!values.length) return <div className="h-9 w-24" />;
  const w = 96;
  const h = 36;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => ({
    x: values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 4) + 2,
    y: h - 4 - ((v - min) / span) * (h - 8),
  }));
  const line = buildSmoothPath(pts);
  const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-24 overflow-visible">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.32" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} />
      <path
        d={line}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SemiGauge({
  value,
  max,
  label,
  sublabel,
  display,
}: {
  value: number;
  max: number;
  label: string;
  sublabel: string;
  display: string;
}) {
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const r = 46;
  const circ = Math.PI * r;
  const offset = circ * (1 - pct);

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.06] bg-[#0B0B10]/80 p-4">
      <div className="relative h-24 w-36">
        <svg viewBox="0 0 120 72" className="h-full w-full">
          <defs>
            <linearGradient id="liGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0A66C2" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
          </defs>
          <path
            d="M 14 60 A 46 46 0 0 1 106 60"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 14 60 A 46 46 0 0 1 106 60"
            fill="none"
            stroke="url(#liGaugeGrad)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-1 text-center text-xl font-bold tracking-tight text-white">
          {display}
        </div>
      </div>
      <div className="mt-1 text-xs font-medium text-neutral-300">{label}</div>
      <div className="text-[10px] text-neutral-500">{sublabel}</div>
    </div>
  );
}

function LiAreaChart({
  rows,
  metric,
}: {
  rows: LiDailyRow[];
  metric: LiMetricKey;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!rows.length) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-neutral-500">
        No daily LinkedIn rows in this date range.
      </div>
    );
  }

  const values = rows.map((r) => r[metric]);
  const labels = rows.map((r) => r.label);
  const width = 760;
  const height = 250;
  const padL = 46;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(4, ...values);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));

  const points = values.map((v, i) => ({
    x: values.length === 1 ? padL + plotW / 2 : padL + (i / (values.length - 1)) * plotW,
    y: padT + plotH - (v / maxVal) * plotH,
    v,
    label: labels[i],
  }));

  const linePath = buildSmoothPath(points);
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${padT + plotH} L ${points[0].x.toFixed(1)} ${padT + plotH} Z`;
  const active = hoverIdx !== null ? points[hoverIdx] : null;
  const step = Math.max(1, Math.ceil(points.length / 7));

  return (
    <div className="relative w-full cursor-pointer select-none">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-64 w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="liLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0A66C2" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id="liAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0A66C2" stopOpacity="0.38" />
            <stop offset="70%" stopColor="#38BDF8" stopOpacity="0.08" />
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
                {fmtCompact(tick)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#liAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="url(#liLineGrad)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {points.map((pt, idx) => {
          const showLabel = idx % step === 0 || idx === points.length - 1;
          return (
            <g key={idx}>
              {showLabel && (
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  fill="#737373"
                  fontSize="10"
                >
                  {pt.label}
                </text>
              )}
              <rect
                x={pt.x - plotW / Math.max(1, points.length * 2)}
                y={padT}
                width={plotW / Math.max(1, points.length)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}

        {active && (
          <g>
            <line
              x1={active.x}
              y1={padT}
              x2={active.x}
              y2={padT + plotH}
              stroke="rgba(56,189,248,0.45)"
              strokeDasharray="3 3"
            />
            <circle
              cx={active.x}
              cy={active.y}
              r="5"
              fill="#38BDF8"
              stroke="#050507"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>

      {active && (
        <div
          className="pointer-events-none absolute top-2 rounded-xl border border-sky-500/30 bg-[#0B0B10]/95 px-3 py-1.5 text-xs shadow-xl"
          style={{
            left: `${Math.min(82, Math.max(8, (active.x / width) * 100))}%`,
            transform: "translateX(-50%)",
          }}
        >
          <div className="text-[10px] text-neutral-400">{active.label}</div>
          <div className="font-semibold text-white">
            {active.v.toLocaleString()}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LinkedInDashboard() {
  const [preset, setPreset] = useState<RangePreset>("28");
  const [activeMetric, setActiveMetric] = useState<LiMetricKey>("impressions");
  const [demoScope, setDemoScope] = useState<DemoScope>("audience");
  const [demoCategory, setDemoCategory] = useState<string>("Job title");
  const [data, setData] = useState<LinkedInApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/linkedin-stats?days=${preset}`, {
        cache: "no-store",
      });
      const json: LinkedInApiResponse = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to load LinkedIn analytics.");
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load LinkedIn data.");
    } finally {
      setLoading(false);
    }
  }, [preset]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const demoList = useMemo(() => {
    if (!data) return [];
    return demoScope === "audience"
      ? data.audienceDemographics
      : data.contentDemographics;
  }, [data, demoScope]);

  const demoCategories = useMemo(() => {
    const cats = Array.from(new Set(demoList.map((d) => d.category)));
    return cats;
  }, [demoList]);

  useEffect(() => {
    if (demoCategories.length > 0 && !demoCategories.includes(demoCategory)) {
      setDemoCategory(demoCategories[0]);
    }
  }, [demoCategories, demoCategory]);

  const filteredDemos = useMemo(() => {
    return demoList.filter((d) => d.category === demoCategory).slice(0, 8);
  }, [demoList, demoCategory]);

  const totals = data?.totals;
  const series = useMemo(() => data?.dailySeries || [], [data]);
  const hasData = Boolean(
    data &&
      (series.length > 0 ||
        (totals && (totals.impressions > 0 || totals.totalFollowers > 0)))
  );

  const peakDay = useMemo(() => {
    if (!series.length) return null;
    return series.reduce((best, cur) =>
      cur.impressions > best.impressions ? cur : best
    );
  }, [series]);

  const reachMultiplier =
    totals && totals.membersReached > 0
      ? totals.impressions / totals.membersReached
      : 0;

  return (
    <div className="text-neutral-100 antialiased selection:bg-sky-500/30">
      {/* Ambient LinkedIn Sapphire Aura */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,_rgba(10,102,194,0.20),_rgba(56,189,248,0.07)_45%,_transparent_75%)]" />

      <div className="relative mx-auto max-w-6xl space-y-5 px-4 pb-6 pt-4 sm:px-6">
        {/* Header Bar */}
        <header className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#101014]/90 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="rounded-full bg-gradient-to-tr from-[#0A66C2] via-[#00A0DC] to-[#38BDF8] p-[2.5px] shadow-[0_0_24px_rgba(10,102,194,0.4)]">
              <div className="rounded-full bg-[#050507] p-[2px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/icons/linkedin-3d.jpg"
                  alt="LinkedIn"
                  className="h-11 w-11 rounded-full object-cover"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-white">
                  {data?.account?.name || "Aaron Velky"}
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
                  Supabase Sync
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-400">
                {data?.range?.startDate
                  ? `${formatDateShort(data.range.startDate)} – ${formatDateShort(data.range.endDate)} · ${series.length} daily rows`
                  : "Loading LinkedIn analytics..."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/80 p-1">
              {(["7", "14", "28"] as RangePreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPreset(p)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    preset === p
                      ? "bg-gradient-to-r from-[#0A66C2] to-[#38BDF8] text-white shadow-sm"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  {p}D
                </button>
              ))}
            </div>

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

        {!loading && !error && !hasData && (
          <div className="rounded-2xl border border-sky-500/20 bg-[#101014] p-8 text-center">
            <h2 className="text-base font-semibold text-white">
              No LinkedIn Data Synced Yet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs text-neutral-400">
              Click <strong>Upload Data</strong> at the top right, switch to the{" "}
              <strong>LinkedIn (.xlsx)</strong> tab, and upload your LinkedIn
              Aggregate Analytics workbook to populate this dashboard.
            </p>
          </div>
        )}

        {loading && !data && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]"
              />
            ))}
          </div>
        )}

        {hasData && data && totals && (
          <>
            {/* Hero Performance Pulse */}
            <section className="grid grid-cols-1 gap-4 rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#101018] via-[#0B0D14] to-[#0A1322] p-5 lg:grid-cols-12">
              <div className="flex flex-col justify-between lg:col-span-6">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1 text-[11px] font-medium text-sky-300">
                    LinkedIn Performance Pulse
                  </div>
                  <div className="mt-4 flex items-baseline gap-3">
                    <span className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
                      {totals.impressions.toLocaleString()}
                    </span>
                    <span className="text-sm font-medium text-neutral-400">
                      total impressions
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-neutral-400">
                    Reached{" "}
                    <strong className="text-neutral-200">
                      {totals.membersReached.toLocaleString()}
                    </strong>{" "}
                    unique members across{" "}
                    <strong className="text-neutral-200">
                      {totals.totalFollowers.toLocaleString()}
                    </strong>{" "}
                    total followers
                    {peakDay ? (
                      <>
                        , peaking on{" "}
                        <strong className="text-sky-300">{peakDay.label}</strong>{" "}
                        ({peakDay.impressions.toLocaleString()} impressions)
                      </>
                    ) : null}
                    .
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-neutral-400">
                  <span className="rounded-lg border border-white/[0.06] bg-black/40 px-2.5 py-1">
                    Engagements:{" "}
                    <strong className="text-white">
                      {totals.engagements.toLocaleString()}
                    </strong>
                  </span>
                  <span className="rounded-lg border border-white/[0.06] bg-black/40 px-2.5 py-1">
                    New Followers:{" "}
                    <strong className="text-emerald-300">
                      +{totals.newFollowers.toLocaleString()}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 lg:col-span-6">
                <SemiGauge
                  value={totals.engagementRate}
                  max={10}
                  display={`${totals.engagementRate.toFixed(1)}%`}
                  label="Engagement Rate"
                  sublabel="Engagements ÷ Impressions"
                />
                <SemiGauge
                  value={reachMultiplier}
                  max={5}
                  display={`${reachMultiplier.toFixed(2)}×`}
                  label="Impressions / Member"
                  sublabel="Frequency per reached member"
                />
              </div>
            </section>

            {/* 5 KPI Sparkline Cards */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                {
                  label: "Impressions",
                  val: totals.impressions.toLocaleString(),
                  vals: series.map((r) => r.impressions),
                  color: "#0A66C2",
                },
                {
                  label: "Members Reached",
                  val: totals.membersReached.toLocaleString(),
                  vals: series.map((r) => r.impressions),
                  color: "#38BDF8",
                },
                {
                  label: "Engagements",
                  val: totals.engagements.toLocaleString(),
                  vals: series.map((r) => r.engagements),
                  color: "#818CF8",
                },
                {
                  label: "New Followers",
                  val: `+${totals.newFollowers.toLocaleString()}`,
                  vals: series.map((r) => r.newFollowers),
                  color: "#34D399",
                },
                {
                  label: "Total Followers",
                  val: totals.totalFollowers.toLocaleString(),
                  vals: series.map((r) => r.newFollowers),
                  color: "#60A5FA",
                },
              ].map((kpi, idx) => (
                <div
                  key={kpi.label}
                  className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-[#101014] p-4"
                >
                  <div>
                    <div className="text-[11px] font-medium text-neutral-400">
                      {kpi.label}
                    </div>
                    <div className="mt-1 text-2xl font-bold tracking-tight text-white">
                      {kpi.val}
                    </div>
                  </div>
                  <MiniSparkline
                    values={kpi.vals}
                    stroke={kpi.color}
                    gradId={`li-spark-${idx}`}
                  />
                </div>
              ))}
            </section>

            {/* Daily Performance Trajectory */}
            <section className="cursor-pointer rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Daily Performance Trajectory
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Day-by-day impressions, engagements, and follower growth
                  </p>
                </div>

                <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/70 p-1">
                  {(
                    [
                      ["impressions", "Impressions"],
                      ["engagements", "Engagements"],
                      ["newFollowers", "New Followers"],
                    ] as [LiMetricKey, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveMetric(key)}
                      className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                        activeMetric === key
                          ? "bg-[#0A66C2] text-white"
                          : "text-neutral-400 hover:text-white"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <LiAreaChart rows={series} metric={activeMetric} />
            </section>

            {/* Audience & Content Demographics */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    LinkedIn Demographics
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Professional breakdown of your followers and content viewers
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/70 p-1">
                    <button
                      type="button"
                      onClick={() => setDemoScope("audience")}
                      className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                        demoScope === "audience"
                          ? "bg-[#0A66C2] text-white"
                          : "text-neutral-400 hover:text-white"
                      }`}
                    >
                      Audience ({data.audienceDemographics.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDemoScope("content")}
                      className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                        demoScope === "content"
                          ? "bg-[#0A66C2] text-white"
                          : "text-neutral-400 hover:text-white"
                      }`}
                    >
                      Content ({data.contentDemographics.length})
                    </button>
                  </div>
                </div>
              </div>

              {demoCategories.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {demoCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDemoCategory(cat)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        demoCategory === cat
                          ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                          : "border-white/[0.06] bg-black/40 text-neutral-400 hover:text-white"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {filteredDemos.map((item, idx) => (
                  <div
                    key={`${item.category}-${item.value}-${idx}`}
                    className="rounded-xl border border-white/[0.06] bg-black/40 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-neutral-200">
                        {item.value}
                      </span>
                      <span className="shrink-0 font-semibold text-sky-300">
                        {item.percentage}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0A66C2] to-[#38BDF8]"
                        style={{
                          width: `${Math.min(100, Math.max(3, item.percentNum))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Top Posts (Impressions & Engagements) */}
            {(data.topPostsByImpressions.length > 0 ||
              data.topPostsByEngagements.length > 0) && (
              <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                  <h3 className="text-sm font-semibold text-white">
                    Top Posts by Impressions
                  </h3>
                  <div className="mt-3 space-y-2">
                    {data.topPostsByImpressions.slice(0, 6).map((p, idx) => (
                      <a
                        key={`${p.postUrl}-${idx}`}
                        href={p.postUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/40 px-3 py-2.5 text-xs transition hover:border-sky-500/40"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-neutral-200">
                            {extractPostSlug(p.postUrl)}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {formatDateShort(p.publishDate)}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-300">
                          {p.value.toLocaleString()} imp
                        </span>
                      </a>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                  <h3 className="text-sm font-semibold text-white">
                    Top Posts by Engagements
                  </h3>
                  <div className="mt-3 space-y-2">
                    {data.topPostsByEngagements.slice(0, 6).map((p, idx) => (
                      <a
                        key={`${p.postUrl}-${idx}`}
                        href={p.postUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/40 px-3 py-2.5 text-xs transition hover:border-sky-500/40"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-neutral-200">
                            {extractPostSlug(p.postUrl)}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {formatDateShort(p.publishDate)}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-lg bg-indigo-500/15 px-2.5 py-1 font-semibold text-indigo-300">
                          {p.value.toLocaleString()} eng
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Most Recent Posts Detailed Breakdown */}
            {data.posts.length > 0 && (
              <section className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Recent Posts Performance
                    </h2>
                    <p className="text-xs text-neutral-400">
                      Network reach, reactions, comments, reposts, saves, and sends
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-neutral-500">
                        <th className="pb-2.5 pr-4">Post</th>
                        <th className="pb-2.5 pr-4">Type</th>
                        <th className="pb-2.5 pr-4 text-right">Impressions</th>
                        <th className="pb-2.5 pr-4 text-right">In / Out Network</th>
                        <th className="pb-2.5 pr-4 text-right">Reached</th>
                        <th className="pb-2.5 pr-4 text-right">Reactions</th>
                        <th className="pb-2.5 pr-4 text-right">Comments</th>
                        <th className="pb-2.5 text-right">Reposts / Saves</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {data.posts.map((p) => (
                        <tr key={p.postUrl} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-4">
                            <a
                              href={p.postUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="block max-w-xs truncate font-medium text-sky-300 hover:underline"
                            >
                              {extractPostSlug(p.postUrl)}
                            </a>
                            <div className="text-[11px] text-neutral-500">
                              {formatDateShort(p.publishDate)}
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-neutral-300">
                              {p.postType}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-right font-semibold text-white">
                            {p.impressions.toLocaleString()}
                          </td>
                          <td className="py-3 pr-4 text-right text-neutral-300">
                            {p.inNetworkPct}% / {p.outOfNetworkPct}%
                          </td>
                          <td className="py-3 pr-4 text-right text-neutral-200">
                            {p.membersReached.toLocaleString()}
                          </td>
                          <td className="py-3 pr-4 text-right text-neutral-200">
                            {p.reactions}
                          </td>
                          <td className="py-3 pr-4 text-right text-neutral-200">
                            {p.comments}
                          </td>
                          <td className="py-3 text-right text-neutral-300">
                            {p.reposts} / {p.saves}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
