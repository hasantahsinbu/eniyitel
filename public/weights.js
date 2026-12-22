/*
 * En İyi Tel — öncelik ağırlığı modeli (yüzde bazlı, toplam her zaman %100)
 * ---------------------------------------------------------------------------
 * Tarayıcıda window.WeightModel olarak, testlerde Node vm içinde yüklenir.
 *
 * Temel kurallar:
 *  - Etkin önceliklerin yüzdeleri pozitiftir (en az %1) ve toplamları HER ZAMAN 100'dür.
 *    Dengeli profilde 12 kritere eşit pay (%8,333...) düşer; kullanıcı değişimiyle ondalıklı olabilir.
 *  - Hiçbir öncelik diğerleri en az %1 kalmadan %100'e kadar yükseltilemez (üst sınır: 100 − (n−1)).
 *  - Artırma farkı diğer önceliklerden düşülür, azaltma farkı diğerlerine eklenir; böylece toplam
 *    101, 110, 800 gibi değerlere asla çıkmaz.
 *
 * Kimden alınır / kime eklenir?
 *  - Kaydırıcı ve −/+ (adımlı) değişikliklerde önce "en son değiştirdiğin farklı öncelik" tercih edilir;
 *    o yoksa (veya tükendiyse) en yüksek paylı diğer önceliklerden alınır / en yüksek paylıya eklenir.
 *  - Sayı kutusuna elle yazılan değerler "sabit" (manual) işaretlenir: kullanıcı 30, 50, 20 yazdığında
 *    bu üç değer korunur; dengeleme önce sabit olmayan önceliklerden yapılır. Sabit olmayanlar
 *    tükendiyse en yüksek paylı sabit öncelikten alınır.
 *  - Yeni öncelik eklemek varsayılan %10 alır; payı aynı sırayla diğerlerinden düşülür.
 *  - Bir önceliği kapatmak payını aynı sırayla diğerlerine aktarır.
 *  - Son kalan öncelik kapatılamaz; tek öncelik varken ağırlığı %100'dür.
 */
(function (root) {
  'use strict';

  const TOTAL = 100;
  const MIN_PCT = 1;

  function activeKeys(weights, order) {
    return order.filter((k) => (weights[k] || 0) > 0);
  }

  function sumWeights(weights) {
    return Object.values(weights).reduce((s, w) => s + (w > 0 ? w : 0), 0);
  }

  /**
   * key dışındaki etkin önceliklerin bağışçı/alıcı sırası.
   * usePrev=true ise "en son değiştirilen farklı öncelik" kendi grubunun başında gelir.
   * Grup sırası: sabit olmayanlar (payı büyükten küçüğe) → sabit olanlar (payı büyükten küçüğe).
   */
  function orderOthers(weights, track, order, manualSet, key, usePrev) {
    const active = activeKeys(weights, order);
    const others = active.filter((k) => k !== key);
    const pos = (k) => active.indexOf(k);
    const byWeight = (a, b) => weights[b] - weights[a] || pos(a) - pos(b);
    const nonManual = others.filter((k) => !manualSet.has(k)).sort(byWeight);
    const manual = others.filter((k) => manualSet.has(k)).sort(byWeight);

    let prev = null;
    if (usePrev) {
      if (track.runKey === key) prev = track.runDonor;
      else if (track.lastKey && track.lastKey !== key) prev = track.lastKey;
    }
    if (prev && nonManual.includes(prev)) return [prev, ...nonManual.filter((k) => k !== prev), ...manual];
    if (prev && manual.includes(prev)) return [...nonManual, prev, ...manual.filter((k) => k !== prev)];
    return [...nonManual, ...manual];
  }

  /** donors sırasıyla, her bağışçıda en az %1 bırakarak toplam `amount` kadar pay toplar. */
  function takeFromOthers(weights, donors, amount) {
    let need = amount;
    for (const k of donors) {
      if (need <= 0) break;
      const give = Math.min(need, weights[k] - MIN_PCT);
      if (give > 0) {
        weights[k] -= give;
        need -= give;
      }
    }
    return amount - need; // gerçekten alınabilen miktar
  }

  /**
   * key'in yüzdesini targetRaw'a ayarlar; toplamı 100'de tutmak için farkı diğerlerine dağıtır.
   * weights, track ve manualSet yerinde değiştirilir. Değişiklik olduysa true döner.
   *
   * @param {Set<string>} manualSet Elle yazılarak sabitlenmiş öncelikler
   * @param {Object} opts { typed: boolean } true → sayı kutusuna yazma (key sabitlenir, dengeleme önce sabit olmayanlardan)
   */
  function adjust(weights, track, order, manualSet, key, targetRaw, opts) {
    const typed = !!(opts && opts.typed);
    const active = activeKeys(weights, order);
    const n = active.length;
    if (!active.includes(key)) return false;

    // Sayı kutusuna yazılan değer her zaman sabitlenir (değişim olmasa bile)
    if (typed) manualSet.add(key);
    else manualSet.delete(key); // kaydırıcı/+/− ile oynanan öncelik esnek hâle gelir

    if (n <= 1) return false; // tek öncelik: %100 olarak kalır

    const old = weights[key];
    const maxAllowed = TOTAL - (n - 1); // diğer her etkin öncelik en az %1 kalır
    let t = Math.round(Number(targetRaw) * 100) / 100;
    if (!Number.isFinite(t)) t = old;
    const target = Math.max(MIN_PCT, Math.min(maxAllowed, t));
    const delta = target - old;

    if (delta === 0) {
      // Değer değişmedi ama elle yazıldıysa sabitleme yeterli; sürükleyerek seçim turu bittiyse sıfırla
      if (typed) {
        track.runKey = null;
        track.runDonor = null;
        track.lastKey = key;
      }
      return false;
    }

    const donors = orderOthers(weights, track, order, manualSet, key, !typed);
    if (delta > 0) {
      const taken = takeFromOthers(weights, donors, delta);
      weights[key] = old + taken;
    } else {
      // azaltma: fark ilk sıradaki (tercih edilen ya da en yüksek paylı) önceliğe eklenir
      weights[donors[0]] += -delta;
      weights[key] = target;
    }

    if (typed) {
      // Elle yazımda ardışık adım kavramı yok; sonraki adımlı değişikliklerde bu öncelik "önceki" olur
      track.runKey = null;
      track.runDonor = null;
    } else if (track.runKey !== key) {
      // Aynı anahtar üzerinde ardışık değişikliklerde tercih edilen bağışçı korunur
      track.runKey = key;
      track.runDonor = track.lastKey && track.lastKey !== key && active.includes(track.lastKey) ? track.lastKey : null;
    }
    track.lastKey = key;
    return true;
  }

  /** Pasif bir önceliği varsayılan payla (varsayılan %10) etkinleştirir; pay diğerlerinden düşülür. */
  function enable(weights, track, order, manualSet, key, defaultPct) {
    const pct = defaultPct == null ? 10 : Math.max(MIN_PCT, Math.round(defaultPct));
    const active = activeKeys(weights, order);
    if (active.includes(key)) {
      // Zaten etkin öncelik: payını mevcut toplamı bozmadan yeni değere ayarla
      return adjust(weights, track, order, manualSet, key, pct, { typed: false });
    }
    manualSet.delete(key);
    if (!active.length) {
      weights[key] = TOTAL;
      track.lastKey = null;
      track.runKey = null;
      track.runDonor = null;
      return;
    }
    const maxNew = TOTAL - active.length; // diğerleri en az %1 kalacak şekilde yeni önceliğin üst sınırı
    const want = Math.min(pct, maxNew);
    const donors = orderOthers(weights, track, order, manualSet, key, true);
    const taken = takeFromOthers(weights, donors, want);
    weights[key] = Math.max(MIN_PCT, taken);
    track.runKey = null;
    track.runDonor = null;
  }

  /** Etkin bir önceliği kapatır; payını diğer önceliklere (tercih sırasıyla) aktarır. */
  function disable(weights, track, order, manualSet, key) {
    const active = activeKeys(weights, order);
    if (!active.includes(key) || active.length <= 1) return false;
    const share = weights[key];
    delete weights[key];
    manualSet.delete(key);
    const others = orderOthers(weights, track, order, manualSet, key, true);
    weights[others[0]] += share;
    track.lastKey = null;
    track.runKey = null;
    track.runDonor = null;
    return true;
  }

  /**
   * Seçili (etkin) tüm önceliklerin yüzdesini eşitler: her biri %100 / etkin sayısı.
   * Kapalı önceliklere dokunulmaz; elle yazılan sabit değerler ve tercih sırası temizlenir.
   * @returns {number} eşitlenen etkin öncelik sayısı (etkin öncelik yoksa 0)
   */
  function equalize(weights, order, manualSet) {
    const active = activeKeys(weights, order);
    if (!active.length) return 0;
    const share = TOTAL / active.length;
    for (const k of active) weights[k] = share;
    if (manualSet) manualSet.clear();
    return active.length;
  }

  function isValid(weights) {
    const values = Object.values(weights).filter((w) => w > 0);
    if (!values.length) return false;
    return values.every((w) => Number.isFinite(w) && w >= MIN_PCT - 1e-9)
      && Math.abs(values.reduce((s, w) => s + w, 0) - TOTAL) < 0.01;
  }

  root.WeightModel = { TOTAL, MIN_PCT, activeKeys, sumWeights, orderOthers, adjust, enable, disable, equalize, isValid };
})(typeof window !== 'undefined' ? window : globalThis);
