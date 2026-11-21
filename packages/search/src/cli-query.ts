/** Usage: pnpm search:query "شقة بحرية" [ar|en] */
import { isLocale } from '@realestate/i18n';
import { ES_ALIAS, buildSearchQuery, es } from './index';

type Hit = { _score: number | null; _source: { title: { ar: string; en: string }; city_code: string; price: number } };

async function main() {
  const [q = '', lang = 'ar'] = process.argv.slice(2);
  const locale = isLocale(lang) ? lang : 'ar';
  const res = await es<{ hits: { total: { value: number }; hits: Hit[] } }>(`/${ES_ALIAS}/_search`, {
    body: buildSearchQuery({ q, locale }),
  });
  console.log(`"${q}" (${locale}) → ${res.hits.total.value} hit(s)`);
  for (const h of res.hits.hits) {
    console.log(`  ${(h._score ?? 0).toFixed(2).padStart(6)}  ${h._source.title[locale]}  [${h._source.city_code}]`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
