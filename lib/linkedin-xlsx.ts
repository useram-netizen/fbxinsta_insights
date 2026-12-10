import * as XLSX from "xlsx";

export interface LiDailyRow {
  date: string; // YYYY-MM-DD
  label: string; // Nov 13
  impressions: number;
  engagements: number;
  newFollowers: number;
}

export interface LiPostRow {
  postUrl: string;
  publishDate: string; // YYYY-MM-DD
  postType: string;
  impressions: number;
  inNetworkPct: number;
  outOfNetworkPct: number;
  membersReached: number;
  followersGained: number;
  profileViewers: number;
  reactions: number;
  comments: number;
  reposts: number;
  saves: number;
  sends: number;
  customButtonEngagements: number;
}

export interface LiTopPostItem {
  postUrl: string;
  publishDate: string;
  value: number;
}

export interface LiDemographicItem {
  category: string;
  value: string;
  percentage: string;
  percentNum: number;
}

export interface ParsedLinkedInWorkbook {
  dateRangeLabel: string;
  startDate: string;
  endDate: string;
  totalImpressions: number;
  membersReached: number;
  totalFollowers: number;
  followersAsOf: string;
  dailyRows: LiDailyRow[];
  posts: LiPostRow[];
  topPostsByEngagements: LiTopPostItem[];
  topPostsByImpressions: LiTopPostItem[];
  audienceDemographics: LiDemographicItem[];
  contentDemographics: LiDemographicItem[];
}

export function toNum(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const cleaned = String(val).replace(/[$,%\s,]/g, "").trim();
  if (!cleaned || cleaned.startsWith("<")) return 0.5;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function parsePct(val: unknown): number {
  if (typeof val === "number") {
    // SheetJS may store 83% as 0.83 if formatted as percentage
    if (val > 0 && val <= 1) return Math.round(val * 1000) / 10;
    return val;
  }
  const s = String(val || "").trim();
  if (!s) return 0;
  if (s.startsWith("<")) return 0.5;
  const n = Number(s.replace(/[%,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function parseUsDateToIso(input: unknown): string {
  if (typeof input === "number") {
    // Excel serial date fallback
    const d = XLSX.SSF.parse_date_code(input);
    if (d && d.y && d.m && d.d) {
      return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
    }
  }
  const raw = String(input || "").trim();
  if (!raw) return "";
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const usMatch = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!usMatch) return "";
  const [, mm, dd, yyyy] = usMatch;
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

export function formatIsoShort(iso: string): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function sheetRows(wb: XLSX.WorkBook, name: string): unknown[][] {
  const sheet = wb.Sheets[name];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: false,
    defval: "",
  }) as unknown[][];
}

export function parseLinkedInWorkbook(buffer: Buffer | ArrayBuffer): ParsedLinkedInWorkbook {
  const wb = XLSX.read(buffer, { type: "buffer" });

  const hasKnownSheet =
    wb.SheetNames.includes("DISCOVERY") ||
    wb.SheetNames.includes("ENGAGEMENT") ||
    wb.SheetNames.includes("FOLLOWERS");

  if (!hasKnownSheet) {
    throw new Error(
      "Invalid LinkedIn analytics workbook. Expected sheets like DISCOVERY, ENGAGEMENT, FOLLOWERS."
    );
  }

  // 1. DISCOVERY
  const discoveryRows = sheetRows(wb, "DISCOVERY");
  let dateRangeLabel = "";
  let startDate = "";
  let endDate = "";
  let totalImpressions = 0;
  let membersReached = 0;

  for (const row of discoveryRows) {
    const key = String(row[0] || "").trim().toLowerCase();
    const val = String(row[1] || "").trim();
    if (key.includes("overall performance") && val) {
      dateRangeLabel = val;
      const parts = val.split("-").map((s) => s.trim());
      if (parts.length >= 2) {
        startDate = parseUsDateToIso(parts[0]);
        endDate = parseUsDateToIso(parts[1]);
      }
    } else if (key === "impressions") {
      totalImpressions = Math.round(toNum(row[1]));
    } else if (key === "members reached") {
      membersReached = Math.round(toNum(row[1]));
    }
  }

  // 2. ENGAGEMENT + 3. FOLLOWERS -> merge into dailyMap
  const dailyMap = new Map<
    string,
    { impressions: number; engagements: number; newFollowers: number }
  >();

  const engagementRows = sheetRows(wb, "ENGAGEMENT");
  for (let i = 1; i < engagementRows.length; i++) {
    const row = engagementRows[i];
    const iso = parseUsDateToIso(row[0]);
    if (!iso) continue;
    dailyMap.set(iso, {
      impressions: Math.round(toNum(row[1])),
      engagements: Math.round(toNum(row[2])),
      newFollowers: 0,
    });
  }

  const followerRows = sheetRows(wb, "FOLLOWERS");
  let totalFollowers = 0;
  let followersAsOf = "";

  for (const row of followerRows) {
    const c0 = String(row[0] || "").trim();
    if (c0.toLowerCase().startsWith("total followers")) {
      followersAsOf = parseUsDateToIso(c0);
      totalFollowers = Math.round(toNum(row[1]));
      continue;
    }
    const iso = parseUsDateToIso(c0);
    if (!iso) continue;
    const existing = dailyMap.get(iso) || {
      impressions: 0,
      engagements: 0,
      newFollowers: 0,
    };
    existing.newFollowers = Math.round(toNum(row[1]));
    dailyMap.set(iso, existing);
  }

  const dailyRows: LiDailyRow[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, m]) => ({
      date,
      label: formatIsoShort(date),
      impressions: m.impressions,
      engagements: m.engagements,
      newFollowers: m.newFollowers,
    }));

  if (!startDate && dailyRows.length) startDate = dailyRows[0].date;
  if (!endDate && dailyRows.length) endDate = dailyRows[dailyRows.length - 1].date;
  if (!followersAsOf && endDate) followersAsOf = endDate;

  // 4. MOST RECENT POSTS
  const recentRows = sheetRows(wb, "MOST RECENT POSTS");
  const posts: LiPostRow[] = [];
  if (recentRows.length > 1) {
    const headers = recentRows[0].map((h) => String(h || "").trim().toLowerCase());
    const col = (name: string) => headers.findIndex((h) => h === name.toLowerCase());
    const idxUrl = col("post url");
    const idxDate = col("post publish date");
    const idxType = col("post type");
    const idxImp = col("impressions");
    const idxInNet = col("impressions (in-network)");
    const idxOutNet = col("impressions (out-of-network)");
    const idxReach = col("members reached");
    const idxFol = col("followers gained");
    const idxProf = col("profile viewers");
    const idxReact = col("reactions");
    const idxComm = col("comments");
    const idxRep = col("reposts");
    const idxSav = col("saves");
    const idxSend = col("sends");
    const idxBtn = col("custom button engagements");

    for (let i = 1; i < recentRows.length; i++) {
      const r = recentRows[i];
      const url = String(r[idxUrl >= 0 ? idxUrl : 0] || "").trim();
      if (!url) continue;
      posts.push({
        postUrl: url,
        publishDate: parseUsDateToIso(r[idxDate >= 0 ? idxDate : 1]),
        postType: String(r[idxType >= 0 ? idxType : 2] || "Post").trim(),
        impressions: Math.round(toNum(r[idxImp >= 0 ? idxImp : 3])),
        inNetworkPct: parsePct(r[idxInNet >= 0 ? idxInNet : 4]),
        outOfNetworkPct: parsePct(r[idxOutNet >= 0 ? idxOutNet : 5]),
        membersReached: Math.round(toNum(r[idxReach >= 0 ? idxReach : 6])),
        followersGained: Math.round(toNum(r[idxFol >= 0 ? idxFol : 7])),
        profileViewers: Math.round(toNum(r[idxProf >= 0 ? idxProf : 8])),
        reactions: Math.round(toNum(r[idxReact >= 0 ? idxReact : 9])),
        comments: Math.round(toNum(r[idxComm >= 0 ? idxComm : 10])),
        reposts: Math.round(toNum(r[idxRep >= 0 ? idxRep : 11])),
        saves: Math.round(toNum(r[idxSav >= 0 ? idxSav : 12])),
        sends: Math.round(toNum(r[idxSend >= 0 ? idxSend : 13])),
        customButtonEngagements: Math.round(toNum(r[idxBtn >= 0 ? idxBtn : 14])),
      });
    }
  }

  // 5. TOP POSTS (dual side-by-side tables)
  const topRows = sheetRows(wb, "TOP POSTS");
  const topPostsByEngagements: LiTopPostItem[] = [];
  const topPostsByImpressions: LiTopPostItem[] = [];
  let headerIdx = -1;
  for (let i = 0; i < topRows.length; i++) {
    if (String(topRows[i][0] || "").trim().toLowerCase() === "post url") {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx >= 0) {
    for (let i = headerIdx + 1; i < topRows.length; i++) {
      const r = topRows[i];
      const engUrl = String(r[0] || "").trim();
      if (engUrl) {
        topPostsByEngagements.push({
          postUrl: engUrl,
          publishDate: parseUsDateToIso(r[1]),
          value: Math.round(toNum(r[2])),
        });
      }
      const impUrl = String(r[4] || "").trim();
      if (impUrl) {
        topPostsByImpressions.push({
          postUrl: impUrl,
          publishDate: parseUsDateToIso(r[5]),
          value: Math.round(toNum(r[6])),
        });
      }
    }
  }

  // 6 & 7. DEMOGRAPHICS
  const parseDemographics = (sheetName: string): LiDemographicItem[] => {
    const rows = sheetRows(wb, sheetName);
    const items: LiDemographicItem[] = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const category = String(r[0] || "").trim();
      const value = String(r[1] || "").trim();
      const percentage = String(r[2] || "").trim();
      if (!category || !value) continue;
      items.push({
        category,
        value,
        percentage: percentage || "0%",
        percentNum: parsePct(percentage),
      });
    }
    return items;
  };

  return {
    dateRangeLabel: dateRangeLabel || `${startDate} - ${endDate}`,
    startDate,
    endDate,
    totalImpressions,
    membersReached,
    totalFollowers,
    followersAsOf,
    dailyRows,
    posts,
    topPostsByEngagements,
    topPostsByImpressions,
    audienceDemographics: parseDemographics("AUDIENCE DEMOGRAPHICS"),
    contentDemographics: parseDemographics("CONTENT DEMOGRAPHICS"),
  };
}
