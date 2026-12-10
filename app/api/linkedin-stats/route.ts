import { NextRequest, NextResponse } from "next/server";
import { formatIsoShort, type LiDailyRow, type LiPostRow } from "@/lib/linkedin-xlsx";
import { getSupabaseDb } from "@/lib/supabase-db";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get("days") || "28");
    const accountId = searchParams.get("accountId") || "aaron-velky";
    const safeDays = Number.isFinite(daysParam) && daysParam > 0 ? daysParam : 28;

    const supabase = getSupabaseDb();
    const [accRes, snapRes, dailyRes, postsRes] = await Promise.all([
      supabase.from("accounts").select("*").eq("id", accountId).maybeSingle(),
      supabase.from("li_snapshots").select("*").eq("account_id", accountId).maybeSingle(),
      supabase
        .from("li_daily_metrics")
        .select("*")
        .eq("account_id", accountId)
        .order("date", { ascending: true }),
      supabase
        .from("li_posts")
        .select("*")
        .eq("account_id", accountId)
        .order("impressions", { ascending: false }),
    ]);

    if (snapRes.error) {
      throw new Error(`Supabase li_snapshots error: ${snapRes.error.message}`);
    }
    if (dailyRes.error) {
      throw new Error(`Supabase li_daily_metrics error: ${dailyRes.error.message}`);
    }
    if (postsRes.error) {
      throw new Error(`Supabase li_posts error: ${postsRes.error.message}`);
    }

    const snap = snapRes.data || null;
    const dbDaily = dailyRes.data || [];
    const dbPosts = postsRes.data || [];

    const dailyRows: LiDailyRow[] = dbDaily.map((r) => ({
      date: r.date,
      label: formatIsoShort(r.date),
      impressions: Number(r.impressions || 0),
      engagements: Number(r.engagements || 0),
      newFollowers: Number(r.new_followers || 0),
    }));

    const posts: LiPostRow[] = dbPosts.map((p) => ({
      postUrl: p.post_url,
      publishDate: p.publish_date || "",
      postType: p.post_type || "Post",
      impressions: Number(p.impressions || 0),
      inNetworkPct: Number(p.in_network_pct || 0),
      outOfNetworkPct: Number(p.out_of_network_pct || 0),
      membersReached: Number(p.members_reached || 0),
      followersGained: Number(p.followers_gained || 0),
      profileViewers: Number(p.profile_viewers || 0),
      reactions: Number(p.reactions || 0),
      comments: Number(p.comments || 0),
      reposts: Number(p.reposts || 0),
      saves: Number(p.saves || 0),
      sends: Number(p.sends || 0),
      customButtonEngagements: Number(p.custom_button_engagements || 0),
    }));

    const latestDate =
      dailyRows[dailyRows.length - 1]?.date ||
      snap?.end_date ||
      new Date().toISOString().slice(0, 10);
    const earliestDate = dailyRows[0]?.date || snap?.start_date || latestDate;

    const endD = new Date(`${latestDate}T00:00:00Z`);
    const startD = new Date(
      endD.getTime() - (safeDays - 1) * 24 * 60 * 60 * 1000
    );
    const startIso = startD.toISOString().slice(0, 10);

    const filteredDaily = dailyRows.filter(
      (r) => r.date >= startIso && r.date <= latestDate
    );

    const dailyTotals = filteredDaily.reduce(
      (acc, r) => {
        acc.impressions += r.impressions;
        acc.engagements += r.engagements;
        acc.newFollowers += r.newFollowers;
        return acc;
      },
      { impressions: 0, engagements: 0, newFollowers: 0 }
    );

    const totalImpressions =
      dailyRows.length > 0 && filteredDaily.length < dailyRows.length
        ? dailyTotals.impressions
        : Number(snap?.total_impressions || dailyTotals.impressions);

    const membersReached = Number(snap?.members_reached || 0);
    const totalFollowers = Number(snap?.total_followers || 0);
    const engagementRate =
      totalImpressions > 0 ? (dailyTotals.engagements / totalImpressions) * 100 : 0;

    return NextResponse.json(
      {
        ok: true,
        source: "supabase",
        account: {
          id: accountId,
          name: accRes.data?.name || "Aaron Velky",
          updatedAt: snap?.updated_at || accRes.data?.updated_at || null,
        },
        range: {
          startDate: filteredDaily[0]?.date || startIso,
          endDate: filteredDaily[filteredDaily.length - 1]?.date || latestDate,
          earliestDate,
          latestDate,
          days: safeDays,
          dateRangeLabel: snap?.date_range_label || null,
        },
        totals: {
          impressions: totalImpressions,
          membersReached,
          engagements: dailyTotals.engagements,
          newFollowers: dailyTotals.newFollowers,
          totalFollowers,
          followersAsOf: snap?.followers_as_of || null,
          engagementRate,
        },
        dailySeries: filteredDaily,
        posts,
        topPostsByEngagements: snap?.top_posts_by_engagements || [],
        topPostsByImpressions: snap?.top_posts_by_impressions || [],
        audienceDemographics: snap?.audience_demographics || [],
        contentDemographics: snap?.content_demographics || [],
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load LinkedIn analytics";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
