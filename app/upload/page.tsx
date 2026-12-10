"use client";

import Link from "next/link";
import { useState } from "react";

interface UploadResult {
  ok: boolean;
  error?: string;
  accountId?: string;
  accountName?: string;
  dailyRowsSaved?: number;
  postsSaved?: number;
  audienceDemographicsCount?: number;
  contentDemographicsCount?: number;
  syncedAt?: string;
}

type UploadPlatform = "facebook" | "linkedin";

export default function UploadPage() {
  const [password, setPassword] = useState("");
  const [verified, setVerified] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [uploadPlatform, setUploadPlatform] = useState<UploadPlatform>("facebook");
  const [accountName, setAccountName] = useState("");
  const [profileCsv, setProfileCsv] = useState<File | null>(null);
  const [contentCsv, setContentCsv] = useState<File | null>(null);
  const [linkedinXlsx, setLinkedinXlsx] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setVerifying(true);
    setAuthError(null);

    try {
      const res = await fetch("/api/verify-upload-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Invalid team password.");
      }
      setVerified(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Invalid team password.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("password", password);
      if (accountName.trim()) formData.append("accountName", accountName.trim());

      if (uploadPlatform === "linkedin") {
        if (linkedinXlsx) formData.append("workbook", linkedinXlsx);
        const res = await fetch("/api/linkedin-upload", {
          method: "POST",
          body: formData,
        });
        const json: UploadResult = await res.json();
        setResult(json);
      } else {
        if (profileCsv) formData.append("profileCsv", profileCsv);
        if (contentCsv) formData.append("contentCsv", contentCsv);

        const res = await fetch("/api/facebook-upload", {
          method: "POST",
          body: formData,
        });
        const json: UploadResult = await res.json();
        setResult(json);
      }
    } catch (err) {
      setResult({
        ok: false,
        error: err instanceof Error ? err.message : "Upload failed.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#050507] text-neutral-100 antialiased">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(24,119,242,0.16),_rgba(221,42,123,0.06)_50%,_transparent_75%)]" />

      <div className="relative mx-auto max-w-xl px-4 py-10">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              Upload Analytics Data
            </h1>
            <p className="mt-1 text-xs text-neutral-400">
              {verified
                ? "Verified — choose Facebook CSVs or LinkedIn .xlsx export"
                : "Enter your team password to unlock data upload"}
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:bg-white/10"
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M10 12.5L5.5 8 10 3.5" />
            </svg>
            <span>Back to Dashboard</span>
          </Link>
        </div>

        {!verified ? (
          <form
            onSubmit={handleVerify}
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#101014] p-6"
          >
            <div>
              <label className="block text-xs font-medium text-neutral-300">
                Team Password
              </label>
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter team password"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/70 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-600 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={verifying || !password.trim()}
              className="w-full rounded-xl bg-gradient-to-r from-[#1877F2] to-[#00A3FF] py-2.5 text-sm font-semibold text-white shadow-lg transition hover:opacity-95 disabled:opacity-40"
            >
              {verifying ? "Verifying..." : "Verify & Continue"}
            </button>
          </form>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#101014] p-6"
          >
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path d="M3.5 8.5l3 3 6-6.5" />
                </svg>
                Password verified — ready to upload
              </span>
              <button
                type="button"
                onClick={() => {
                  setVerified(false);
                  setPassword("");
                  setResult(null);
                }}
                className="text-[11px] font-medium text-neutral-300 hover:text-white"
              >
                Lock
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-black/60 p-1">
              <button
                type="button"
                onClick={() => {
                  setUploadPlatform("facebook");
                  setResult(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  uploadPlatform === "facebook"
                    ? "bg-gradient-to-r from-[#1877F2] to-[#00A3FF] text-white shadow"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                Facebook CSVs
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadPlatform("linkedin");
                  setResult(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  uploadPlatform === "linkedin"
                    ? "bg-gradient-to-r from-[#0A66C2] to-[#38BDF8] text-white shadow"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                LinkedIn (.xlsx)
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300">
                Account Name{" "}
                <span className="text-neutral-500">
                  (optional — auto-detected from file)
                </span>
              </label>
              <input
                type="text"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Aaron Velky"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/70 px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-600 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {uploadPlatform === "facebook" ? (
              <div className="space-y-3">
                <p className="text-[11px] text-neutral-400">
                  Export both CSVs for the <strong className="text-neutral-200">last 28 days</strong> from Facebook Creator Dashboard.
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-dashed border-white/15 bg-black/40 p-4">
                    <div className="text-xs font-semibold text-white">
                      1. Profile Activity CSV (28-day)
                    </div>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      Last 28 days · Views, Impressions, Interactions, Net Follows
                    </p>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => setProfileCsv(e.target.files?.[0] || null)}
                      className="mt-3 block w-full text-xs text-neutral-400 file:mr-2 file:rounded-lg file:border-0 file:bg-[#1877F2]/20 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-sky-300 hover:file:bg-[#1877F2]/30"
                    />
                    {profileCsv && (
                      <div className="mt-2 truncate text-[11px] text-emerald-400">
                        Selected: {profileCsv.name}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-dashed border-white/15 bg-black/40 p-4">
                    <div className="text-xs font-semibold text-white">
                      2. Content Summary CSV (28-day)
                    </div>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      Last 28 days · Posts, Reels, Photos, Watch Time, Distribution
                    </p>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => setContentCsv(e.target.files?.[0] || null)}
                      className="mt-3 block w-full text-xs text-neutral-400 file:mr-2 file:rounded-lg file:border-0 file:bg-[#1877F2]/20 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-sky-300 hover:file:bg-[#1877F2]/30"
                    />
                    {contentCsv && (
                      <div className="mt-2 truncate text-[11px] text-emerald-400">
                        Selected: {contentCsv.name}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-sky-500/30 bg-black/40 p-5">
                <div className="text-xs font-semibold text-white">
                  LinkedIn Aggregate Analytics (.xlsx)
                </div>
                <p className="mt-0.5 text-[11px] text-neutral-400">
                  Single 28-day LinkedIn export containing Discovery, Engagement, Followers, Recent Posts, Top Posts, Audience &amp; Content Demographics.
                </p>
                <input
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(e) => setLinkedinXlsx(e.target.files?.[0] || null)}
                  className="mt-3 block w-full text-xs text-neutral-400 file:mr-2 file:rounded-lg file:border-0 file:bg-[#0A66C2]/25 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-sky-300 hover:file:bg-[#0A66C2]/35"
                />
                {linkedinXlsx && (
                  <div className="mt-2 truncate text-[11px] text-emerald-400">
                    Selected: {linkedinXlsx.name}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                (uploadPlatform === "facebook"
                  ? !profileCsv && !contentCsv
                  : !linkedinXlsx)
              }
              className={`w-full rounded-xl py-2.5 text-sm font-semibold text-white shadow-lg transition hover:opacity-95 disabled:opacity-40 ${
                uploadPlatform === "linkedin"
                  ? "bg-gradient-to-r from-[#0A66C2] to-[#38BDF8]"
                  : "bg-gradient-to-r from-[#1877F2] to-[#00A3FF]"
              }`}
            >
              {loading ? "Processing & Saving..." : "Process & Save to Supabase"}
            </button>

            {result && (
              <div
                className={`rounded-xl border p-4 text-xs ${
                  result.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                }`}
              >
                {result.ok ? (
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      >
                        <path d="M3.5 8.5l3 3 6-6.5" />
                      </svg>
                      Synced to Supabase ({result.accountName})
                    </div>
                    <div>
                      Daily rows saved: <strong>{result.dailyRowsSaved}</strong> · Posts saved:{" "}
                      <strong>{result.postsSaved}</strong>
                      {typeof result.audienceDemographicsCount === "number" && (
                        <>
                          {" "}
                          · Audience rows: <strong>{result.audienceDemographicsCount}</strong> ·
                          Content demo rows: <strong>{result.contentDemographicsCount}</strong>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <strong>Error:</strong> {result.error}
                  </div>
                )}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
