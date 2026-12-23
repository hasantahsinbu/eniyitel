/**
 * Aynı anahtara ait eşzamanlı işleri tek bir promise'te birleştirir.
 * İş bitince (başarı ya da hata) kayıt temizlenir; sonraki çağrı yeniden çalışır.
 */
export function singleFlight(map, key, fn) {
  const existing = map.get(key);
  if (existing) return existing;
  const promise = Promise.resolve()
    .then(fn)
    .finally(() => {
      if (map.get(key) === promise) map.delete(key);
    });
  map.set(key, promise);
  return promise;
}
