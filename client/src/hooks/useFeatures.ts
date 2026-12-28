import { useQuery } from "@tanstack/react-query";

export interface Features {
  readonly communityEnabled: boolean;
  readonly aiTutorEnabled: boolean;
}

const DEFAULT_FEATURES: Features = { communityEnabled: false, aiTutorEnabled: false };

/** GET /api/features — defaults closed (both flags false) while loading or on error,
 * so a slow/failed request never accidentally exposes a gated surface. */
export function useFeatures(): Features {
  const { data } = useQuery<Features>({ queryKey: ["/api/features"] });
  return data ?? DEFAULT_FEATURES;
}
