const GHL_BASE_URL = "https://services.leadconnectorhq.com";
const GHL_VERSION = "2021-07-28";

export type GhlPlatform = "instagram" | "youtube";

export interface GhlSocialAccount {
  id: string;
  profileId: string;
  locationId: string;
  name: string;
  avatar?: string;
  platform: string;
  type?: string;
  active?: boolean;
  isExpired?: boolean;
  hasStatisticsPermissions?: boolean;
}

export interface GhlPostItem {
  id: string;
  postId: string;
  platform: string;
  summary: string;
  publishedAt: string;
  previewLink: string | null;
  thumbnailUrl: string | null;
  likes: number;
  comments: number;
  shares: number;
  totalInteractions: number;
}

export interface GhlStatisticsResults {
  dayRange: string[];
  grouping: string;
  totals: {
    posts?: number;
    likes?: number;
    followers?: number;
    impressions?: number;
    comments?: number;
  };
  postPerformance?: {
    posts?: Record<string, number[]>;
    impressions?: number[];
    likes?: number[];
    comments?: number[];
  };
  breakdowns?: {
    posts?: {
      total?: number;
      totalChange?: number | string;
      platforms?: Record<string, { value?: number; change?: number | string }>;
    };
    impressions?: {
      total?: number;
      totalChange?: number | string;
      platforms?: Record<string, { value?: number; change?: number | string }>;
    };
    reach?: {
      total?: number;
      totalChange?: number | string;
      platforms?: Record<string, { value?: number; change?: number | string }>;
    };
    engagement?: Record<
      string,
      {
        likes?: number;
        comments?: number;
        shares?: number;
        change?: number | string;
      }
    >;
  };
  platformTotals?: {
    impressions?: Record<string, { total?: number; series?: number[] }>;
    followers?: Record<string, { total?: number; series?: number[] }>;
    likes?: Record<string, { total?: number; series?: number[] }>;
  };
  demographics?: {
    gender?: {
      totals?: Record<string, { total: number; percentage: number }>;
    };
    age?: {
      totals?: Record<string, number>;
    };
  };
}

function getGhlConfig(locationOverride?: string | null) {
  const token = process.env.GHL_API_TOKEN;
  const locationId = locationOverride || process.env.GHL_LOCATION_ID;

  if (!token) {
    throw new Error("Missing GHL_API_TOKEN in environment variables.");
  }
  if (!locationId) {
    throw new Error("Missing GHL_LOCATION_ID in environment variables.");
  }

  return { token, locationId };
}

export async function fetchPlatformAccounts(
  platform: GhlPlatform,
  locationOverride?: string | null
): Promise<GhlSocialAccount[]> {
  const { token, locationId } = getGhlConfig(locationOverride);

  const res = await fetch(
    `${GHL_BASE_URL}/social-media-posting/${locationId}/accounts`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Version: GHL_VERSION,
        Accept: "application/json",
      },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GHL accounts error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const accounts: GhlSocialAccount[] = json?.results?.accounts || [];
  return accounts.filter((acc) => acc.platform?.toLowerCase() === platform);
}

export async function fetchPlatformPosts(params: {
  platform: GhlPlatform;
  startDate: Date;
  endDate: Date;
  locationId?: string | null;
}): Promise<GhlPostItem[]> {
  const { token, locationId } = getGhlConfig(params.locationId);

  const res = await fetch(
    `${GHL_BASE_URL}/social-media-posting/${locationId}/posts/list`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Version: GHL_VERSION,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ limit: "50", skip: "0", type: "published" }),
      cache: "no-store",
    }
  );

  if (!res.ok) {
    return [];
  }

  const json = await res.json();
  const rawPosts = Array.isArray(json?.results?.posts) ? json.results.posts : [];

  const startMs = params.startDate.getTime();
  const endMs = params.endDate.getTime();

  return rawPosts
    .filter((p: Record<string, unknown>) => {
      if (String(p.platform || "").toLowerCase() !== params.platform) return false;
      if (p.deleted) return false;
      const pubStr = String(p.publishedAt || p.displayDate || "");
      const pubMs = new Date(pubStr).getTime();
      if (Number.isNaN(pubMs)) return true;
      return pubMs >= startMs && pubMs <= endMs;
    })
    .map((p: Record<string, unknown>) => {
      const insights = (p.insights || {}) as Record<string, unknown>;
      const media = Array.isArray(p.media) ? p.media : [];
      const firstMedia = (media[0] || {}) as Record<string, unknown>;
      const likes = Number(insights.like || 0);
      const comments = Number(insights.comment || 0);
      const shares = Number(insights.share || 0);

      return {
        id: String(p._id || p.postId || ""),
        postId: String(p.postId || p._id || ""),
        platform: String(p.platform || params.platform),
        summary: String(p.summary || "(No caption)"),
        publishedAt: String(p.publishedAt || p.displayDate || ""),
        previewLink: p.previewLink ? String(p.previewLink) : null,
        thumbnailUrl: firstMedia.url ? String(firstMedia.url) : null,
        likes,
        comments,
        shares,
        totalInteractions: likes + comments + shares,
      };
    })
    .sort((a: GhlPostItem, b: GhlPostItem) => {
      if (b.totalInteractions !== a.totalInteractions) {
        return b.totalInteractions - a.totalInteractions;
      }
      return b.publishedAt.localeCompare(a.publishedAt);
    });
}

export async function fetchPlatformStatistics(params: {
  platform: GhlPlatform;
  startDate: Date;
  endDate: Date;
  locationId?: string | null;
  profileId?: string | null;
}) {
  const { token, locationId } = getGhlConfig(params.locationId);
  const accounts = await fetchPlatformAccounts(params.platform, locationId);

  if (accounts.length === 0) {
    throw new Error(`No connected ${params.platform} account found for this GHL location.`);
  }

  const selectedAccount =
    (params.profileId && accounts.find((a) => a.profileId === params.profileId)) ||
    accounts[0];

  const durationMs = Math.max(
    24 * 60 * 60 * 1000,
    params.endDate.getTime() - params.startDate.getTime()
  );
  const prevEnd = new Date(params.startDate.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);

  const payload = {
    profileIds: [selectedAccount.profileId],
    platforms: [params.platform],
    currentRange: {
      startDate: params.startDate.toISOString(),
      endDate: params.endDate.toISOString(),
    },
    prevRange: {
      startDate: prevStart.toISOString(),
      endDate: prevEnd.toISOString(),
    },
  };

  const [statRes, posts] = await Promise.all([
    fetch(
      `${GHL_BASE_URL}/social-media-posting/statistics?locationId=${encodeURIComponent(locationId)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Version: GHL_VERSION,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
        cache: "no-store",
      }
    ),
    fetchPlatformPosts({
      platform: params.platform,
      startDate: params.startDate,
      endDate: params.endDate,
      locationId,
    }),
  ]);

  if (!statRes.ok) {
    const errText = await statRes.text();
    throw new Error(`GHL statistics error (${statRes.status}): ${errText}`);
  }

  const json = await statRes.json();
  const stats: GhlStatisticsResults = json?.results;

  return {
    locationId,
    account: selectedAccount,
    accounts,
    range: payload.currentRange,
    prevRange: payload.prevRange,
    stats,
    posts,
  };
}

export async function fetchInstagramStatistics(params: {
  startDate: Date;
  endDate: Date;
  locationId?: string | null;
  profileId?: string | null;
}) {
  return fetchPlatformStatistics({ ...params, platform: "instagram" });
}
