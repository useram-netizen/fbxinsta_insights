import fs from "node:fs";
import path from "node:path";

export interface FbDailyRow {
  date: string; // YYYY-MM-DD
  label: string; // Nov 11
  pageId: string;
  pageName: string;
  views: number;
  viewers: number;
  impressions: number;
  interactions: number;
  reactions: number;
  comments: number;
  shares: number;
  netFollows: number;
  earnings: number;
}

export interface FbPostRow {
  postId: string;
  pageId: string;
  pageName: string;
  title: string;
  durationSec: number;
  publishTime: string; // ISO or raw
  publishDate: string; // YYYY-MM-DD
  permalink: string;
  postType: string;
  distribution: string;
  views: number;
  viewers: number;
  impressions: number;
  interactions: number;
  reactions: number;
  comments: number;
  shares: number;
  saves: number;
  earnings: number;
  secondsViewed: number;
  avgSecondsViewed: number;
}

/**
 * RFC-4180 compliant CSV parser supporting multiline quoted fields.
 */
export function parseCsv(content: string): Record<string, string>[] {
  const cleaned = content.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const records: Record<string, string>[] = [];

  for (let r = 1; r < rows.length; r++) {
    const vals = rows[r];
    if (vals.length === 1 && vals[0].trim() === "") continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (vals[c] ?? "").trim();
    }
    records.push(obj);
  }

  return records;
}

export function toNum(val: string | undefined): number {
  if (!val) return 0;
  const n = Number(val.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function parseUsDateToIso(dateStr: string): string {
  // Expected: MM/DD/YYYY or MM/DD/YYYY HH:mm
  const [datePart] = dateStr.split(" ");
  const parts = datePart.split("/");
  if (parts.length !== 3) return "";
  const [mm, dd, yyyy] = parts;
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

export function formatIsoShort(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function findLatestCsv(dir: string, pattern: RegExp): string | null {
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith(".csv") && pattern.test(f))
    .map((f) => ({
      fullPath: path.join(dir, f),
      mtime: fs.statSync(path.join(dir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  return files[0]?.fullPath || null;
}

export function loadFacebookCsvStats(params: {
  days?: number;
  startDate?: string | null;
  endDate?: string | null;
}) {
  const csvDir =
    process.env.FB_CSV_DIR || path.resolve(process.cwd(), "..");

  const profileCsvPath = findLatestCsv(csvDir, /Profile_Activity_Daily/i);
  const contentCsvPath = findLatestCsv(csvDir, /Content_Publish/i);

  if (!profileCsvPath && !contentCsvPath) {
    throw new Error(`No Facebook CSV files found in ${csvDir}`);
  }

  let dailyRows: FbDailyRow[] = [];
  if (profileCsvPath) {
    const raw = fs.readFileSync(profileCsvPath, "utf-8");
    dailyRows = parseCsv(raw)
      .map((r) => {
        const iso = parseUsDateToIso(r["Date"] || "");
        return {
          date: iso,
          label: formatIsoShort(iso),
          pageId: r["Page ID"] || "",
          pageName: r["Page name"] || "",
          views: toNum(r["Views"]),
          viewers: toNum(r["Viewers"]),
          impressions: toNum(r["Impressions"]),
          interactions: toNum(r["Interactions"]),
          reactions: toNum(r["Reactions"]),
          comments: toNum(r["Comments and replies"]),
          shares: toNum(r["Shares"]),
          netFollows: toNum(r["Net follows"]),
          earnings: toNum(r["Approximate earnings (USD)"]),
        };
      })
      .filter((r) => Boolean(r.date))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  let postRows: FbPostRow[] = [];
  if (contentCsvPath) {
    const raw = fs.readFileSync(contentCsvPath, "utf-8");
    postRows = parseCsv(raw).map((r) => {
      const pubIso = parseUsDateToIso(r["Publish time"] || "");
      return {
        postId: r["Post ID"] || "",
        pageId: r["Page ID"] || "",
        pageName: r["Page name"] || "",
        title: r["Title"] || "(Untitled post)",
        durationSec: toNum(r["Duration (sec)"]),
        publishTime: r["Publish time"] || "",
        publishDate: pubIso,
        permalink: r["Permalink"] || "",
        postType: r["Post type"] || "Other",
        distribution: r["Distribution"] || "",
        views: toNum(r["Views"]),
        viewers: toNum(r["Viewers"]),
        impressions: toNum(r["Impressions"]),
        interactions: toNum(r["Interactions"]),
        reactions: toNum(r["Reactions"]),
        comments: toNum(r["Comments"]),
        shares: toNum(r["Shares"]),
        saves: toNum(r["Saves"]),
        earnings: toNum(r["Approximate earnings (USD)"]),
        secondsViewed: toNum(r["Seconds viewed"]),
        avgSecondsViewed: toNum(r["Average Seconds viewed"]),
      };
    });
  }

  // Determine available max date from CSV so 7D/14D/30D presets work relative to the latest CSV export
  const latestDate =
    dailyRows[dailyRows.length - 1]?.date ||
    new Date().toISOString().slice(0, 10);
  const earliestDate = dailyRows[0]?.date || latestDate;

  let endIso = params.endDate || latestDate;
  let startIso = params.startDate || "";

  if (!startIso) {
    const days = params.days && params.days > 0 ? params.days : 30;
    const endD = new Date(`${endIso}T00:00:00Z`);
    const startD = new Date(endD.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    startIso = startD.toISOString().slice(0, 10);
  }

  const filteredDaily = dailyRows.filter(
    (r) => r.date >= startIso && r.date <= endIso
  );
  const filteredPosts = postRows
    .filter((p) => !p.publishDate || (p.publishDate >= startIso && p.publishDate <= endIso))
    .sort((a, b) => b.views - a.views);

  const totals = filteredDaily.reduce(
    (acc, r) => {
      acc.views += r.views;
      acc.viewers += r.viewers;
      acc.impressions += r.impressions;
      acc.interactions += r.interactions;
      acc.reactions += r.reactions;
      acc.comments += r.comments;
      acc.shares += r.shares;
      acc.netFollows += r.netFollows;
      acc.earnings += r.earnings;
      return acc;
    },
    {
      views: 0,
      viewers: 0,
      impressions: 0,
      interactions: 0,
      reactions: 0,
      comments: 0,
      shares: 0,
      netFollows: 0,
      earnings: 0,
    }
  );

  // Content type breakdown from Content CSV
  const typeMap = new Map<
    string,
    { type: string; count: number; views: number; impressions: number; interactions: number }
  >();
  for (const p of filteredPosts) {
    const key = p.postType || "Other";
    const cur = typeMap.get(key) || {
      type: key,
      count: 0,
      views: 0,
      impressions: 0,
      interactions: 0,
    };
    cur.count += 1;
    cur.views += p.views;
    cur.impressions += p.impressions;
    cur.interactions += p.interactions;
    typeMap.set(key, cur);
  }

  const pageName =
    filteredDaily[0]?.pageName ||
    dailyRows[0]?.pageName ||
    postRows[0]?.pageName ||
    "Facebook Profile";

  return {
    account: {
      name: pageName,
      profilePageId: dailyRows[0]?.pageId || null,
      contentPageId: postRows[0]?.pageId || null,
    },
    sources: {
      profileCsv: profileCsvPath ? path.basename(profileCsvPath) : null,
      contentCsv: contentCsvPath ? path.basename(contentCsvPath) : null,
    },
    availableRange: { startDate: earliestDate, endDate: latestDate },
    range: { startDate: startIso, endDate: endIso },
    totals: {
      ...totals,
      postsCount: filteredPosts.length,
    },
    dailySeries: filteredDaily,
    contentTypes: Array.from(typeMap.values()).sort((a, b) => b.views - a.views),
    topPosts: filteredPosts,
  };
}
