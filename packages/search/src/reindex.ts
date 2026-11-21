/**
 * Full reindex: Postgres → Elasticsearch, then marks pending outbox rows processed.
 * Phase 3 replaces this with a long-running outbox consumer that also invalidates Redis.
 */
import { sql } from 'drizzle-orm';
import { createDb } from '@realestate/db';
import { ES_ALIAS, es } from './index';

type Row = {
  id: string;
  status: string;
  listing_type: string;
  kind: string;
  city_code: string;
  city_name: { ar: string; en: string };
  slug: { ar: string; en: string };
  title: { ar: string; en: string };
  description: { ar: string; en: string };
  price: string;
  currency: string;
  area_sqm: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  lat: number;
  lng: number;
  published_at: string | null;
  amenities: string[];
};

async function main() {
  const { db, client } = createDb(undefined, { max: 1 });
  const rows = (await db.execute(sql`
    SELECT p.id, p.status, p.listing_type, p.kind, c.code AS city_code, c.name_i18n AS city_name,
           p.slug_i18n AS slug, p.title_i18n AS title, p.description_i18n AS description, p.price_amount AS price, p.currency, p.area_sqm,
           p.bedrooms, p.bathrooms,
           ST_Y(p.location::geometry) AS lat, ST_X(p.location::geometry) AS lng,
           to_char(p.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS published_at,
           COALESCE(array_agg(a.code) FILTER (WHERE a.code IS NOT NULL), '{}') AS amenities
    FROM properties p
    JOIN cities c ON c.id = p.city_id
    LEFT JOIN property_amenities pa ON pa.property_id = p.id
    LEFT JOIN amenities a ON a.id = pa.amenity_id
    GROUP BY p.id, c.id
  `)) as unknown as Row[];

  const ndjson =
    rows
      .flatMap((r) => [
        JSON.stringify({ index: { _index: ES_ALIAS, _id: r.id } }),
        JSON.stringify({
          id: r.id,
          status: r.status,
          listing_type: r.listing_type,
          kind: r.kind,
          city_code: r.city_code,
          city_name: r.city_name,
          amenities: r.amenities,
          slug: r.slug,
          title: r.title,
          description: r.description,
          price: Number(r.price),
          currency: r.currency.trim(),
          area_sqm: r.area_sqm == null ? null : Number(r.area_sqm),
          bedrooms: r.bedrooms,
          bathrooms: r.bathrooms,
          location: { lat: r.lat, lon: r.lng },
          published_at: r.published_at,
        }),
      ])
      .join('\n') + '\n';

  const result = await es<{ errors: boolean; items: unknown[] }>('/_bulk?refresh=true', { ndjson });
  if (result.errors) throw new Error(`Bulk had errors: ${JSON.stringify(result.items).slice(0, 2000)}`);

  await db.execute(sql`UPDATE outbox SET processed_at = now() WHERE processed_at IS NULL AND aggregate = 'property'`);
  console.log(`Indexed ${rows.length} properties into "${ES_ALIAS}".`);
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
