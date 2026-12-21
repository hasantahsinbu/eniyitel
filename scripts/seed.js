#!/usr/bin/env node
/**
 * Katalog ısıtma betiği: GSMArena marka listelerini, Akakçe fiyatlarını ve GSMArena
 * ürün detaylarını çekip data/ altına kaydeder. Sunucu bu kayıtları önbellek olarak kullanır.
 *
 * Kullanım:
 *   node scripts/seed.js                         # tüm markalar, eksik olanları tamamla
 *   node scripts/seed.js --brands=samsung,apple  # sadece seçili markalar
 *   node scripts/seed.js --force-prices          # fiyatları yeniden çek
 *   node scripts/seed.js --lists-only            # sadece marka listeleri
 *   node scripts/seed.js --limit=20              # ilk 20 adayla sınırla (test)
 */
import { BRANDS, MIN_YEAR, MAX_PER_BRAND, FETCH_CONCURRENCY } from '../lib/config.js';
import * as store from '../lib/store.js';
import { mapPool } from '../lib/http.js';
import { buildNonConnBaseSet, hasConnSuffix, modelBaseKey } from '../lib/akakce.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, def = null) => {
  const a = args.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : def;
};

const brandFilter = String(opt('brands', '')).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const brands = brandFilter.length ? BRANDS.filter((b) => brandFilter.includes(b.slug)) : BRANDS;
const concurrency = Math.max(1, Number(opt('concurrency', FETCH_CONCURRENCY)) || FETCH_CONCURRENCY);
const limit = Number(opt('limit', 0)) || Infinity;
const perBrand = Math.max(1, Number(opt('per-brand', MAX_PER_BRAND)) || MAX_PER_BRAND);
const listsOnly = flag('lists-only');
const pricesOnly = flag('prices-only');
const specsOnly = flag('specs-only');
const forceLists = flag('force-lists');
const forcePrices = flag('force-prices');
const forceSpecs = flag('force-specs');
const retryMisses = flag('retry-misses'); // yakın zamanda alınamamış özellikleri yeniden dene

const t0 = Date.now();
const stamp = () => `[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`;
const log = (...a) => console.log(stamp(), ...a);

async function main() {
  log(`Katalog ısıtma başladı — ${brands.length} marka, eşzamanlılık ${concurrency}`);

  /* 1) Marka listeleri */
  if (!specsOnly) {
    let listDone = 0;
    const listRes = await mapPool(brands, 3, async (brand) => {
      const res = await store.getBrandList(brand.slug, { force: forceLists });
      listDone++;
      log(`Liste ${String(listDone).padStart(2)}/${brands.length} ${brand.name}: ${res.source === 'live' ? 'canlı' : res.source} ${res.list.length} telefon${res.error ? ' — ' + res.error : ''}`);
      return res;
    }, { onError: (err, brand) => { listDone++; log(`Liste HATA ${brand.name}: ${err.message}`); } });
    const failed = listRes.filter((r) => r == null).length;
    if (failed) log(`Uyarı: ${failed} marka listesi alınamadı.`);
  }
  if (listsOnly) return summary([]);

  /* 2) Adaylar */
  const seen = new Set();
  const candidates = [];
  for (const brand of brands) {
    let data;
    try {
      data = await store.getBrandList(brand.slug);
    } catch (err) {
      log(`Liste atlandı ${brand.name}: ${err.message}`);
      continue;
    }
    let count = 0;
    for (const p of data.list) {
      if (p.kind !== 'phone' || !p.name || (p.announcedYear || 0) < MIN_YEAR) continue;
      if (seen.has(p.id)) continue;
      if (count >= perBrand) break;
      seen.add(p.id);
      count++;
      candidates.push({ ...p, maker: brand.slug, makerName: brand.name });
    }
  }
  const allCount = candidates.length;
  const list = candidates.slice(0, limit);
  log(`Aday havuzu: ${allCount} telefon${limit < allCount ? ` (ilk ${list.length} tanesi işlenecek)` : ''}`);

  // 5G/4G ekli modellerde kesin bağlantı eşleştirmesi için tüm liste adlarından kardeş model kümesi
  const allNames = [];
  for (const brand of brands) {
    try {
      const data = await store.getBrandList(brand.slug);
      for (const p of data.list) if (p.kind === 'phone' && p.name) allNames.push(p.name);
    } catch { /* yoksay */ }
  }
  const nonConnBases = buildNonConnBaseSet(allNames);
  const strictFor = (phone) => hasConnSuffix(phone.name) && nonConnBases.has(modelBaseKey(phone.name));

  /* 3) Fiyatlar (Akakçe) */
  if (!specsOnly) {
    let done = 0, found = 0, missed = 0, failed = 0, skipped = 0;
    await mapPool(list, concurrency, async (phone) => {
      const entry = await store.getPhoneEntry(phone.id);
      const pf = store.priceFreshness(entry);
      if (!forcePrices && pf.fresh) { skipped++; done++; return; }
      try {
        const res = await store.ensurePrice(phone, { force: forcePrices, strictConn: strictFor(phone) });
        if (res.price) found++; else missed++;
      } catch (err) {
        failed++;
        log(`  Fiyat HATA ${phone.name}: ${err.message}`);
      } finally {
        done++;
        if (done % 10 === 0 || done === list.length) log(`Fiyat ${done}/${list.length} — bulunan ${found}, bulunamayan ${missed}, hata ${failed}`);
      }
    });
    log(`Fiyat taraması bitti: ${found} bulundu, ${missed} bulunamadı, ${failed} hata, ${skipped} taze önbellekten.`);
  }
  if (pricesOnly) return summary(list);

  /* 4) Teknik özellikler (GSMArena) — sadece fiyatı bulunanlar */
  let specDone = 0, specLive = 0, specCached = 0, specFailed = 0;
  const priced = [];
  for (const phone of list) {
    const entry = await store.getPhoneEntry(phone.id);
    if (entry?.price?.bestPrice) priced.push(phone);
  }
  log(`Teknik özellikler çekilecek fiyatlı model sayısı: ${priced.length}`);
  await mapPool(priced, concurrency, async (phone) => {
    const entry = await store.getPhoneEntry(phone.id);
    if (!forceSpecs && (store.specsFreshness(entry) || (!retryMisses && store.specsMissedRecently(entry)))) {
      specCached++;
      specDone++;
      return;
    }
    try {
      const res = await store.ensureSpecs(phone, { force: forceSpecs });
      if (res.source === 'live') specLive++; else specCached++;
    } catch (err) {
      specFailed++;
      log(`  Detay HATA ${phone.name}: ${err.message}`);
    } finally {
      specDone++;
      if (specDone % 10 === 0 || specDone === priced.length) log(`Detay ${specDone}/${priced.length} — canlı ${specLive}, önbellek ${specCached}, hata ${specFailed}`);
    }
  });
  return summary(priced);
}

async function summary(priced) {
  const stats = await store.getStats();
  log('— Özet —');
  log(`Katalog: ${stats.catalogPhones} telefon kaydı | fiyatlı: ${stats.withPrice} | teknik özellikli: ${stats.withSpecs} | marka listesi: ${stats.lists}`);
  log(`Toplam süre: ${((Date.now() - t0) / 1000).toFixed(1)} sn`);
}

main().catch((err) => {
  console.error('Seed hatası:', err);
  process.exitCode = 1;
});
