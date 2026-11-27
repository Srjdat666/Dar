/**
 * Idempotent bilingual seed: cities, amenities, 3 test users (admin / agent / buyer) and sample listings.
 * Test accounts only — password comes from SEED_PASSWORD in .env.
 */
import { randomBytes, scryptSync } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { withText, type LocalizedText, type TranslationSource } from '@realestate/i18n';
import { amenities, cities, createDb, point, properties, propertyAmenities, users } from './index';

/** Placeholder hash format until the auth module lands (it will verify `scrypt$...` and upgrade to argon2id). */
function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${scryptSync(password, salt, 64).toString('base64')}`;
}

const L = (ar: string, en: string): LocalizedText => ({ ar, en });

const CITIES = [
  { code: 'tripoli', nameI18n: L('طرابلس', 'Tripoli'), center: point(13.1913, 32.8872) },
  { code: 'benghazi', nameI18n: L('بنغازي', 'Benghazi'), center: point(20.0686, 32.1167) },
  { code: 'misrata', nameI18n: L('مصراتة', 'Misrata'), center: point(15.0925, 32.3754) },
];

const AMENITIES = [
  { code: 'parking', nameI18n: L('موقف سيارات', 'Parking'), icon: 'car' },
  { code: 'elevator', nameI18n: L('مصعد', 'Elevator'), icon: 'elevator' },
  { code: 'pool', nameI18n: L('مسبح', 'Swimming pool'), icon: 'pool' },
  { code: 'garden', nameI18n: L('حديقة', 'Garden'), icon: 'tree' },
  { code: 'ac', nameI18n: L('تكييف مركزي', 'Central A/C'), icon: 'snowflake' },
  { code: 'generator', nameI18n: L('مولد كهربائي', 'Backup generator'), icon: 'bolt' },
  { code: 'sea_view', nameI18n: L('إطلالة بحرية', 'Sea view'), icon: 'waves' },
  { code: 'furnished', nameI18n: L('مفروش', 'Furnished'), icon: 'sofa' },
];

type SeedListing = {
  city: string;
  listingType: 'sale' | 'rent';
  kind: 'apartment' | 'villa' | 'land' | 'office' | 'shop' | 'building';
  status: 'draft' | 'pending_review' | 'published';
  titleI18n: LocalizedText;
  descriptionI18n: LocalizedText;
  addressI18n: LocalizedText;
  slugI18n: LocalizedText;
  translationSource?: TranslationSource;
  price: string;
  area: string;
  bedrooms: number;
  bathrooms: number;
  lng: number;
  lat: number;
  amenities: string[];
};

const LISTINGS: SeedListing[] = [
  {
    city: 'tripoli',
    listingType: 'sale',
    kind: 'apartment',
    status: 'published',
    titleI18n: L('شقة فاخرة بإطلالة بحرية في حي الأندلس', 'Luxury sea-view apartment in Hay Al-Andalus'),
    descriptionI18n: L(
      'شقة واسعة من ثلاث غرف نوم في الطابق السابع مع شرفة تطل على البحر، مطبخ حديث، ومولد كهربائي احتياطي للعمارة.',
      'Spacious three-bedroom apartment on the 7th floor with a sea-facing balcony, modern kitchen and a backup building generator.',
    ),
    addressI18n: L('حي الأندلس، طرابلس', 'Hay Al-Andalus, Tripoli'),
    slugI18n: L('شقة-فاخرة-اطلالة-بحرية-حي-الاندلس', 'luxury-sea-view-apartment-hay-al-andalus'),
    price: '850000',
    area: '165',
    bedrooms: 3,
    bathrooms: 2,
    lng: 13.1306,
    lat: 32.8775,
    amenities: ['sea_view', 'elevator', 'parking', 'generator', 'ac'],
  },
  {
    city: 'tripoli',
    listingType: 'rent',
    kind: 'villa',
    status: 'published',
    titleI18n: L('فيلا مفروشة مع حديقة ومسبح في جنزور', 'Furnished villa with garden and pool in Janzour'),
    descriptionI18n: L(
      'فيلا من طابقين بخمس غرف نوم، حديقة خاصة ومسبح، قريبة من الطريق الساحلي. متاحة للإيجار السنوي.',
      'Two-storey, five-bedroom villa with a private garden and pool, close to the coastal road. Available on an annual lease.',
    ),
    addressI18n: L('جنزور، طرابلس', 'Janzour, Tripoli'),
    slugI18n: L('فيلا-مفروشة-حديقة-مسبح-جنزور', 'furnished-villa-garden-pool-janzour'),
    price: '9500',
    area: '420',
    bedrooms: 5,
    bathrooms: 4,
    lng: 13.0175,
    lat: 32.8167,
    amenities: ['pool', 'garden', 'furnished', 'parking', 'ac'],
  },
  {
    city: 'benghazi',
    listingType: 'sale',
    kind: 'office',
    status: 'published',
    titleI18n: L('مكتب تجاري في وسط بنغازي', 'Commercial office in downtown Benghazi'),
    descriptionI18n: L(
      'مكتب جاهز بمساحة مفتوحة وغرفتي اجتماعات، في مبنى حديث مع مصعد وموقف سيارات.',
      'Move-in-ready office with an open floor and two meeting rooms, in a modern building with an elevator and parking.',
    ),
    addressI18n: L('شارع جمال عبد الناصر، بنغازي', 'Gamal Abdel Nasser St, Benghazi'),
    slugI18n: L('مكتب-تجاري-وسط-بنغازي', 'commercial-office-downtown-benghazi'),
    price: '1200000',
    area: '210',
    bedrooms: 0,
    bathrooms: 2,
    lng: 20.0667,
    lat: 32.1194,
    amenities: ['elevator', 'parking', 'ac'],
  },
  {
    // Agent wrote Arabic only; English was machine-translated → stays in review until a human approves it.
    city: 'misrata',
    listingType: 'sale',
    kind: 'land',
    status: 'pending_review',
    titleI18n: L('قطعة أرض سكنية على الطريق الساحلي', 'Residential plot on the coastal road'),
    descriptionI18n: L(
      'قطعة أرض مسوّرة بمساحة ٦٠٠ متر مربع، مناسبة لبناء فيلا، مع جميع الخدمات.',
      'Walled 600 m² plot suitable for a villa, with all utilities connected.',
    ),
    addressI18n: L('الطريق الساحلي، مصراتة', 'Coastal Road, Misrata'),
    slugI18n: L('ارض-سكنية-الطريق-الساحلي-مصراتة', 'residential-plot-coastal-road-misrata'),
    translationSource: { ar: 'human', en: 'machine' },
    price: '320000',
    area: '600',
    bedrooms: 0,
    bathrooms: 0,
    lng: 15.105,
    lat: 32.37,
    amenities: [],
  },
];

async function main() {
  const { db, client } = createDb(undefined, { max: 1 });
  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error('SEED_PASSWORD is not set — copy .env.example to .env first.');

  await db.insert(cities).values(CITIES).onConflictDoNothing({ target: cities.code });
  await db.insert(amenities).values(AMENITIES).onConflictDoNothing({ target: amenities.code });

  const seedUsers = [
    { email: 'srjawidat@gmail.com', fullNameI18n: withText(null, 'Admin'), role: 'admin' as const, preferredLocale: 'en' as const },
    { email: 'agent@dar.test', fullNameI18n: L('وكيل تجريبي', 'Demo Agent'), role: 'agent' as const, preferredLocale: 'ar' as const },
    { email: 'buyer@dar.test', fullNameI18n: withText(null, 'Test Buyer'), role: 'buyer' as const, preferredLocale: 'ar' as const },
  ];
  for (const u of seedUsers) {
    await db.insert(users).values({ ...u, passwordHash: hashPassword(password) }).onConflictDoNothing({ target: users.email });
  }

  const [agent] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'agent@dar.test'));
  const cityRows = await db.select({ id: cities.id, code: cities.code }).from(cities);
  const amenityRows = await db.select({ id: amenities.id, code: amenities.code }).from(amenities);
  const cityId = new Map(cityRows.map((c) => [c.code, c.id]));
  const amenityId = new Map(amenityRows.map((a) => [a.code, a.id]));

  let created = 0;
  for (const l of LISTINGS) {
    const [row] = await db
      .insert(properties)
      .values({
        ownerId: agent!.id,
        cityId: cityId.get(l.city)!,
        listingType: l.listingType,
        kind: l.kind,
        status: l.status,
        titleI18n: l.titleI18n,
        descriptionI18n: l.descriptionI18n,
        addressI18n: l.addressI18n,
        slugI18n: l.slugI18n,
        translationSource: l.translationSource ?? { ar: 'human', en: 'human' },
        priceAmount: l.price,
        areaSqm: l.area,
        bedrooms: l.bedrooms,
        bathrooms: l.bathrooms,
        location: point(l.lng, l.lat),
        publishedAt: l.status === 'published' ? new Date() : null,
      })
      .onConflictDoNothing()
      .returning({ id: properties.id });
    if (!row) continue;
    created++;
    if (l.amenities.length) {
      await db
        .insert(propertyAmenities)
        .values(l.amenities.map((code) => ({ propertyId: row.id, amenityId: amenityId.get(code)! })));
    }
  }

  const [{ count }] = (await db.execute(sql`SELECT count(*)::int AS count FROM properties`)) as unknown as [
    { count: number },
  ];
  console.log(`Seed done: ${created} new listings (${count} total), ${cityRows.length} cities, ${amenityRows.length} amenities.`);
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
