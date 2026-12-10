import { NextRequest, NextResponse } from "next/server";
import {
  formatIsoShort,
  loadFacebookCsvStats,
  type FbDailyRow,
  type FbPostRow,
} from "@/lib/facebook-csv";
import { getSupabaseDb } from "@/lib/supabase-db";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") || "30");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const accountId = searchParams.get("accountId") || "aaron-velky";
    const safeDays = Number.isFinite(daysParam) && daysParam > 0 ? daysParam : 30;

    // 1. Try reading from Supabase
    try {
      const supabase = getSupabaseDb();
      const [accRes, dailyRes, postsRes, snapRes] = await Promise.all([
        supabase.from("accounts").select("*").eq("id", accountId).maybeSingle(),
        supabase
          .from("fb_daily_metrics")
          .select("*")
          .eq("account_id", accountId)
          .order("date", { ascending: true }),
        supabase
          .from("fb_posts")
          .select("*")
          .eq("account_id", accountId)
          .order("views", { ascending: false }),
        supabase
          .from("fb_extension_snapshots")
          .select("*")
          .eq("account_id", accountId)
          .maybeSingle(),
      ]);

      const dbDaily = dailyRes.data || [];
      const dbPosts = postsRes.data || [];
      const dbSnap = snapRes.data || null;

      if (!dailyRes.error && (dbDaily.length > 0 || dbPosts.length > 0 || dbSnap)) {
        const dailyRows: FbDailyRow[] = dbDaily.map((r) => ({
          date: r.date,
          label: formatIsoShort(r.date),
          pageId: r.page_id || "",
          pageName: r.page_name || accRes.data?.name || "Facebook Profile",
          views: Number(r.views || 0),
          viewers: Number(r.viewers || 0),
          impressions: Number(r.impressions || 0),
          interactions: Number(r.interactions || 0),
          reactions: Number(r.reactions || 0),
          comments: Number(r.comments_and_replies || 0),
          shares: Number(r.shares || 0),
          netFollows: Number(r.net_follows || 0),
          earnings: Number(r.approximate_earnings_usd || 0),
        }));

        const postRows: FbPostRow[] = dbPosts.map((p) => ({
          postId: p.post_id,
          pageId: p.page_id || "",
          pageName: p.page_name || accRes.data?.name || "Facebook Profile",
          title: p.title || "(Untitled post)",
          durationSec: Number(p.duration_sec || 0),
          publishTime: p.publish_time || "",
          publishDate: p.publish_date || "",
          permalink: p.permalink || "",
          postType: p.post_type || "Other",
          distribution: p.distribution || "",
          views: Number(p.views || 0),
          viewers: Number(p.viewers || 0),
          impressions: Number(p.impressions || 0),
          interactions: Number(p.interactions || 0),
          reactions: Number(p.reactions || 0),
          comments: Number(p.comments || 0),
          shares: Number(p.shares || 0),
          saves: Number(p.saves || 0),
          earnings: Number(p.approximate_earnings_usd || 0),
          secondsViewed: Number(p.seconds_viewed || 0),
          avgSecondsViewed: Number(p.average_seconds_viewed || 0),
        }));

        const latestDate =
          dailyRows[dailyRows.length - 1]?.date ||
          new Date().toISOString().slice(0, 10);
        const earliestDate = dailyRows[0]?.date || latestDate;

        const endIso = endDate || latestDate;
        let startIso = startDate || "";
        if (!startIso) {
          const endD = new Date(`${endIso}T00:00:00Z`);
          const startD = new Date(
            endD.getTime() - (safeDays - 1) * 24 * 60 * 60 * 1000
          );
          startIso = startD.toISOString().slice(0, 10);
        }

        const filteredDaily = dailyRows.filter(
          (r) => r.date >= startIso && r.date <= endIso
        );
        const filteredPosts = postRows
          .filter(
            (p) =>
              !p.publishDate ||
              (p.publishDate >= startIso && p.publishDate <= endIso)
          )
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

        const typeMap = new Map<
          string,
          {
            type: string;
            count: number;
            views: number;
            impressions: number;
            interactions: number;
          }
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

        return NextResponse.json({
          ok: true,
          dataSource: "supabase",
          account: {
            name: accRes.data?.name || dailyRows[0]?.pageName || "Aaron Velky",
            profilePageId: accRes.data?.fb_profile_page_id || null,
            contentPageId: accRes.data?.fb_content_page_id || null,
          },
          sources: {
            profileCsv: "Supabase (fb_daily_metrics)",
            contentCsv: "Supabase (fb_posts)",
          },
          availableRange: { startDate: earliestDate, endDate: latestDate },
          range: { startDate: startIso, endDate: endIso },
          totals: {
            ...totals,
            postsCount: filteredPosts.length,
          },
          dailySeries: filteredDaily,
          contentTypes: Array.from(typeMap.values()).sort(
            (a, b) => b.views - a.views
          ),
          topPosts: filteredPosts,
          extensionData: dbSnap
            ? {
                capturedAt: dbSnap.captured_at,
                views: dbSnap.views_data,
                engagement: dbSnap.engagement_data,
                audience: dbSnap.audience_data,
              }
            : null,
        });
      }
    } catch {
      // Fall back to local CSVs if Supabase tables aren't created yet
    }

    // 2. Fallback to local CSV files
    const fallbackData = loadFacebookCsvStats({
      days: safeDays,
      startDate,
      endDate,
    });

    return NextResponse.json({
      ok: true,
      dataSource: "local-csv",
      ...fallbackData,
      extensionData: null,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load Facebook stats.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
