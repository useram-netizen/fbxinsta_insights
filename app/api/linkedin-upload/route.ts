import { NextRequest, NextResponse } from "next/server";
import { parseLinkedInWorkbook } from "@/lib/linkedin-xlsx";
import { getSupabaseDb, slugifyAccountId } from "@/lib/supabase-db";

function detectNameFromFilename(filename: string): string {
  // Match AggregateAnalytics_Aaron Velky_2026-...
  const agg = filename.match(/AggregateAnalytics_([^_]+)_\d{4}/i);
  if (agg?.[1]) return agg[1].trim();
  // Match LinkedIn_28Days_All_Content_And_Audience_Aaron_Velky_2026...
  const renamed = filename.match(/Audience_([A-Za-z_]+?)_\d{4}/i);
  if (renamed?.[1]) return renamed[1].replace(/_/g, " ").trim();
  return "";
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const password = String(formData.get("password") || "").trim();
    const expectedPassword = process.env.UPLOAD_PASSWORD || "2026";

    if (!password || password !== expectedPassword) {
      return NextResponse.json(
        { ok: false, error: "Invalid upload password." },
        { status: 401 }
      );
    }

    const file = (formData.get("workbook") || formData.get("file")) as File | null;
    const locationId =
      String(formData.get("locationId") || process.env.GHL_LOCATION_ID || "").trim() ||
      null;

    if (!file) {
      return NextResponse.json(
        { ok: false, error: "Please select a LinkedIn .xlsx analytics file." },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const parsed = parseLinkedInWorkbook(Buffer.from(arrayBuf));

    const detectedName =
      String(formData.get("accountName") || "").trim() ||
      detectNameFromFilename(file.name) ||
      "Aaron Velky";

    const accountId = slugifyAccountId(detectedName);
    const supabase = getSupabaseDb();
    const nowIso = new Date().toISOString();

    // 1. Upsert account record
    const accountPayload: Record<string, unknown> = {
      id: accountId,
      name: detectedName,
      updated_at: nowIso,
    };
    if (locationId) accountPayload.ghl_location_id = locationId;

    const { error: accErr } = await supabase
      .from("accounts")
      .upsert(accountPayload, { onConflict: "id" });

    if (accErr) {
      throw new Error(`Supabase accounts error: ${accErr.message}`);
    }

    // 2. Upsert LinkedIn snapshot (Discovery, Followers total, Top Posts, Demographics)
    const { error: snapErr } = await supabase.from("li_snapshots").upsert(
      {
        account_id: accountId,
        date_range_label: parsed.dateRangeLabel || null,
        start_date: parsed.startDate || null,
        end_date: parsed.endDate || null,
        total_impressions: parsed.totalImpressions,
        members_reached: parsed.membersReached,
        total_followers: parsed.totalFollowers,
        followers_as_of: parsed.followersAsOf || null,
        audience_demographics: parsed.audienceDemographics,
        content_demographics: parsed.contentDemographics,
        top_posts_by_engagements: parsed.topPostsByEngagements,
        top_posts_by_impressions: parsed.topPostsByImpressions,
        updated_at: nowIso,
      },
      { onConflict: "account_id" }
    );

    if (snapErr) {
      throw new Error(`Supabase li_snapshots error: ${snapErr.message}`);
    }

    // 3. Replace & insert daily metrics
    let dailyRowsSaved = 0;
    if (parsed.dailyRows.length > 0) {
      const { error: delDailyErr } = await supabase
        .from("li_daily_metrics")
        .delete()
        .eq("account_id", accountId);
      if (delDailyErr) {
        throw new Error(`Supabase clear li_daily_metrics error: ${delDailyErr.message}`);
      }

      const dbDaily = parsed.dailyRows.map((r) => ({
        account_id: accountId,
        date: r.date,
        impressions: r.impressions,
        engagements: r.engagements,
        new_followers: r.newFollowers,
        updated_at: nowIso,
      }));

      const { error: insDailyErr } = await supabase
        .from("li_daily_metrics")
        .upsert(dbDaily, { onConflict: "account_id,date" });
      if (insDailyErr) {
        throw new Error(`Supabase insert li_daily_metrics error: ${insDailyErr.message}`);
      }
      dailyRowsSaved = dbDaily.length;
    }

    // 4. Replace & insert recent posts
    let postsSaved = 0;
    if (parsed.posts.length > 0) {
      const { error: delPostsErr } = await supabase
        .from("li_posts")
        .delete()
        .eq("account_id", accountId);
      if (delPostsErr) {
        throw new Error(`Supabase clear li_posts error: ${delPostsErr.message}`);
      }

      const dbPosts = parsed.posts.map((p) => ({
        account_id: accountId,
        post_url: p.postUrl,
        publish_date: p.publishDate || null,
        post_type: p.postType || "Post",
        impressions: p.impressions,
        in_network_pct: p.inNetworkPct,
        out_of_network_pct: p.outOfNetworkPct,
        members_reached: p.membersReached,
        followers_gained: p.followersGained,
        profile_viewers: p.profileViewers,
        reactions: p.reactions,
        comments: p.comments,
        reposts: p.reposts,
        saves: p.saves,
        sends: p.sends,
        custom_button_engagements: p.customButtonEngagements,
        updated_at: nowIso,
      }));

      const { error: insPostsErr } = await supabase
        .from("li_posts")
        .upsert(dbPosts, { onConflict: "account_id,post_url" });
      if (insPostsErr) {
        throw new Error(`Supabase insert li_posts error: ${insPostsErr.message}`);
      }
      postsSaved = dbPosts.length;
    }

    return NextResponse.json({
      ok: true,
      accountId,
      accountName: detectedName,
      dailyRowsSaved,
      postsSaved,
      audienceDemographicsCount: parsed.audienceDemographics.length,
      contentDemographicsCount: parsed.contentDemographics.length,
      syncedAt: nowIso,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "LinkedIn upload failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
