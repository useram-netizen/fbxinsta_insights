const GHL_BASE_URL = "https://services.leadconnectorhq.com";
const GHL_VERSION = "2021-07-28";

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
    posts?: { instagram?: number[] };
    impressions?: number[];
    likes?: number[];
    comments?: number[];
  };
  breakdowns?: {
    posts?: {
      total?: number;
      totalChange?: number;
      platforms?: { instagram?: { value?: number; change?: number } };
    };
    impressions?: {
      total?: number;
      totalChange?: number;
      platforms?: { instagram?: { value?: number; change?: number } };
    };
    reach?: {
      total?: number;
      totalChange?: number;
      platforms?: { instagram?: { value?: number; change?: number } };
    };
    engagement?: {
      instagram?: {
        likes?: number;
        comments?: number;
        shares?: number;
        change?: number;
      };
    };
  };
  platformTotals?: {
    impressions?: { instagram?: { total?: number; series?: number[] } };
    followers?: { instagram?: { total?: number; series?: number[] } };
    likes?: { instagram?: { total?: number; series?: number[] } };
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

export async function fetchInstagramAccounts(locationOverride?: string | null): Promise<GhlSocialAccount[]> {
  const { token, locationId } = getGhlConfig(locationOverride);

  const res = await fetch(`${GHL_BASE_URL}/social-media-posting/${locationId}/accounts`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Version: GHL_VERSION,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GHL accounts error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const accounts: GhlSocialAccount[] = json?.results?.accounts || [];
  return accounts.filter((acc) => acc.platform?.toLowerCase() === "instagram");
}

export async function fetchInstagramStatistics(params: {
  startDate: Date;
  endDate: Date;
  locationId?: string | null;
  profileId?: string | null;
}) {
  const { token, locationId } = getGhlConfig(params.locationId);
  const igAccounts = await fetchInstagramAccounts(locationId);

  if (igAccounts.length === 0) {
    throw new Error("No connected Instagram account found for this GHL location.");
  }

  const selectedAccount =
    (params.profileId && igAccounts.find((a) => a.profileId === params.profileId)) ||
    igAccounts[0];

  const durationMs = Math.max(
    24 * 60 * 60 * 1000,
    params.endDate.getTime() - params.startDate.getTime()
  );
  const prevEnd = new Date(params.startDate.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);

  const payload = {
    profileIds: [selectedAccount.profileId],
    platforms: ["instagram"],
    currentRange: {
      startDate: params.startDate.toISOString(),
      endDate: params.endDate.toISOString(),
    },
    prevRange: {
      startDate: prevStart.toISOString(),
      endDate: prevEnd.toISOString(),
    },
  };

  const res = await fetch(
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
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GHL statistics error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const stats: GhlStatisticsResults = json?.results;

  return {
    locationId,
    account: selectedAccount,
    accounts: igAccounts,
    range: payload.currentRange,
    prevRange: payload.prevRange,
    stats,
  };
}
