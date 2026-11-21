import type { Locale } from '@realestate/i18n';

export const ES_URL = process.env.ELASTICSEARCH_URL ?? 'http://localhost:9200';
export const ES_ALIAS = process.env.ES_INDEX_ALIAS ?? 'properties';

export type SearchParams = {
  q?: string;
  locale: Locale;
  listingType?: 'sale' | 'rent';
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  near?: { lat: number; lng: number; km: number };
  amenities?: string[];
  from?: number;
  size?: number;
};

/**
 * Cross-language query: searches Arabic AND English fields, boosting the caller's locale,
 * so "شقة طرابلس" and "apartment tripoli" both find the same listing.
 */
export function buildSearchQuery(p: SearchParams) {
  const other: Locale = p.locale === 'ar' ? 'en' : 'ar';
  const filter: unknown[] = [{ term: { status: 'published' } }];
  if (p.listingType) filter.push({ term: { listing_type: p.listingType } });
  if (p.city) filter.push({ term: { city_code: p.city } });
  if (p.amenities?.length) for (const a of p.amenities) filter.push({ term: { amenities: a } });
  if (p.minPrice != null || p.maxPrice != null) filter.push({ range: { price: { gte: p.minPrice, lte: p.maxPrice } } });
  if (p.near) filter.push({ geo_distance: { distance: `${p.near.km}km`, location: { lat: p.near.lat, lon: p.near.lng } } });

  const must = p.q?.trim()
    ? [
        {
          multi_match: {
            query: p.q,
            type: 'most_fields',
            fields: [
              `title.${p.locale}^4`,
              `city_name.${p.locale}^3`,
              `description.${p.locale}^2`,
              `title.${other}^2`,
              `city_name.${other}^1.5`,
              `description.${other}`,
            ],
          },
        },
      ]
    : [{ match_all: {} }];

  return {
    from: p.from ?? 0,
    size: p.size ?? 20,
    query: { bool: { must, filter } },
    sort: p.q?.trim() ? ['_score', { published_at: 'desc' }] : [{ published_at: 'desc' }],
    aggs: {
      by_type: { terms: { field: 'listing_type' } },
      by_city: { terms: { field: 'city_code' } },
      by_amenity: { terms: { field: 'amenities', size: 30 } },
    },
  };
}

export async function es<T = unknown>(path: string, init?: { method?: string; body?: unknown; ndjson?: string }): Promise<T> {
  const res = await fetch(`${ES_URL}${path}`, {
    method: init?.method ?? (init?.body || init?.ndjson ? 'POST' : 'GET'),
    headers: { 'Content-Type': init?.ndjson ? 'application/x-ndjson' : 'application/json' },
    body: init?.ndjson ?? (init?.body ? JSON.stringify(init.body) : undefined),
  });
  const json = (await res.json()) as T;
  if (!res.ok) throw new Error(`ES ${res.status} ${path}: ${JSON.stringify(json)}`);
  return json;
}

/** Redis cache key for a localized search result (Phase 3). */
export function searchCacheKey(p: SearchParams): string {
  const normalized = JSON.stringify({ ...p, q: p.q?.trim().toLowerCase() });
  return `search:v1:${p.locale}:${normalized}`;
}
