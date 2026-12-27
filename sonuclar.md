# En İyi Tel — Kod Analizi, Tarayıcı Testleri, Yük Testleri ve Sonuç Raporu

**Tarih:** 26 Aralık 2026
**Proje:** `eniyitel` (Node.js, bağımlılıksız, ESM)
**Ortam:** Termux / Android, Node `v26.15.0`, çalışan sunucu `http://localhost:3000` (PID 19222, `node server.js`)
**Kapsam:** Tüm kaynak kodun statik analizi (`server.js`, `lib/*.js`, `public/**/*.js`, `public/*.html`, `public/styles.css`, `scripts/seed.js`, `test/smoke.mjs`, CI), birim testleri, API/CLI testleri, Chrome DevTools ile gerçek tarayıcı testleri, Lighthouse, performans izi, PWA/çevrimdışı kontrolleri, hız sınırı ve eşzamanlılık/yük testleri.

> **Güncelleme (düzeltme sonrası):** Bu raporda listelenen F1–F11 bulguları düzeltildi ve yeniden test edildi. Ayrıntılı düzeltme tablosu, yeni test sonuçları ve performans ölçümleri için **Bölüm 13**'e bakın.

> **Not:** Bu raporun 1–12. bölümleri düzeltme öncesi ilk analiz/test turunun kaydıdır; bu turda hiçbir kaynak dosya değiştirilmedi, commit atılmadı. Çalışma ağacındaki mevcut kullanıcı değişiklikleri (`public/index.html`, `public/js/home.js`, `public/katlanabilir.html`, `public/styles.css`, `public/sw.js`) korunarak test edildi. Canlı testler sunucunun kendi önbellek dosyalarını (`data/phones/*.json`, `data/lists/*.json` vb.) normal çalışma davranışı gereği güncelledi. Anket verisini (`data/polls.json`) bozmamak için geçerli oy gönderilmedi.

---

## 1. Yönetici Özeti

| Alan | Sonuç |
|---|---|
| Otomatik testler (`npm test`) | **98 / 98 geçti** |
| API / komut satırı testleri | Temel uç noktalar, SSR sayfaları, güvenlik başlıkları ve hata kodları büyük ölçüde doğru çalışıyor |
| Tarayıcı testleri (Chrome DevTools) | Masaüstü + mobil görünüm, form → sonuç akışı, sıralama, karşılaştırma modalı, izleme listesi, tema, modeller/anket arama, asistan, telefon detay sayfası çalışıyor; **konsol hatası yok** |
| Erişilebilirlik / Lighthouse | Ana sayfa: A11y 100, Best Practices 100, SEO 100; telefon sayfası mobil: A11y 100, BP 100, SEO 100 ancak 1 erişilebilirlik ihlali var |
| PWA / Service Worker | SW aktif (`v12`), iki önbellek oluşuyor, çekirdek varlıklar önbellekte; çevrimdışı sayfa API'si düşüyor |
| Yük / hız sınırı | 120/dk API, 30/dk yazma, 60/10dk ağır istek limitleri doğru uygulanıyor; 429 yanıtları düzgün |
| **Kritik bulgular** | 1) Aşırı büyük JSON gövdesinde bağlantı sıfırlanıyor (413 yanıtı istemciye ulaşmıyor) 2) `/api/meta` her istekte 737+21 dosyayı sırayla okuyor (300–500 ms) 3) AI araçları tek sohbette 12'ye kadar canlı dış istek zinciri başlatabiliyor 4) Anket oy sayımı istemci tarafından bildirilen `previousOptionId`'ye güveniyor 5) Sıkıştırma yok (`/api/models` 734 KB) |

**Genel değerlendirme:** Uygulama olgun, güvenlik önlemleri güçlü ve işlevsel olarak sağlam. Buna karşılık performans (özellikle `/api/meta` dosya taraması ve sıkıştırma eksikliği), büyük gövde hata yönetimi, anket bütünlüğü ve AI araçlarının dış kaynak kullanımı iyileştirilmesi gereken başlıca alanlar.

---

## 2. Mimari ve Kod Analizi Özeti

- **Sunucu:** Bağımlılıksız Node HTTP sunucusu (`server.js`). Statik dosya sunumu + SSR telefon sayfası + NDJSON akışlı arama + JSON API + anket oylama + AI proxy.
- **Veri katmanı:** `data/phones/*.json` (737 dosya, ~3,8 MB), `data/lists/*.json` (21 liste, ~940 KB), `lib/store.js` atomik yazma ve tek-uçuş (single-flight) ile dosya tabanlı önbellek; `lib/json-store.js` geçici dosya + `fsync` + `rename` ile atomik yazma ve dosya başına sıralı yazma zinciri.
- **Arama / puanlama:** `lib/pipeline.js` dalga dalga canlı tarama (`MAX_LIVE_ENRICH=70`, `LIVE_BATCH_SIZE=15`), `lib/scoring.js` profil ağırlıkları ve normalizasyon, `lib/features.js` özellik çıkarımı, `lib/foldables.js` katlanabilir sınıflandırması, `lib/price-history.js` fiyat geçmişi grafiği.
- **Dış kaynaklar:** `lib/gsmarena.js` + `lib/akakce.js` + `lib/polite.js` nazik istemci, soğuma (cooldown), devre kesici ve `r.jina.ai` okuyucu yedeği.
- **AI:** `lib/ai.js` OpenRouter istemcisi, akışlı sohbet, model yedekleme, kullanım kaydı, IP başına 30/10 dk sınırı; `lib/ai-tools.js` araç çağrıları (`search_phones`, `get_phone_detail`, `compare_phones`, marka/efsane/terim araçları).
- **Güvenlik:** `lib/security.js` CSP (hash'li inline JSON-LD desteğiyle), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP; `server.js` aynı-kaynak + `application/json` zorunluluğu; `lib/rate-limit.js` sabit pencereli, 5000 kovalı bellek içi sınırlayıcı.
- **Ön yüz:** Bağımlılıksız ES modülleri (`public/js/*.js`), SSR telefon sayfası, PWA manifest + service worker (`v12`), tema başlatıcı, erişilebilirlik odaklı modal/menü davranışları.

### 2.1 Güçlü Yönler (doğrulanan)

- CSP ve güvenlik başlıkları tüm yanıtlarda mevcut; inline script yalnızca hash ile izinli.
- `safeJsonLd` `<`, `>`, `&`, `U+2028/29` kaçışlarıyla JSON-LD XSS'ini engelliyor; `lib/phone-page.js` genelinde `esc()` kullanımı tutarlı.
- Statik dosya sunumunda `path.join` + `PUBLIC_DIR` `startsWith` kontrolü ile dizin dışına çıkma engellenmiş; `/../lib/ai.js`, `/%2e%2e/lib/ai.js`, `/js/../server.js` denemeleri 404 döndü.
- POST uç noktalarında yabancı `Origin` → 403, JSON dışı `Content-Type` → 415, bozuk JSON → 400, bilinmeyen yöntem → 405.
- Hız sınırlayıcı bellek sızıntısına karşı kova sayısını 5000 ile sınırlıyor ve eski kovaları temizliyor; 429 yanıtları `Retry-After`, `X-RateLimit-*` ve `code: "rate_limited"` içeriyor.
- NDJSON arama akışı `sessionId` ile dalgalı devam ve `POST /api/recommend/stop` ile güvenli durdurma destekliyor; istemci bağlantısı kapanınca `shouldCancel` devreye giriyor.
- Fiyat/özellik önbelleği yedekli çalışıyor: GSMArena doğrudan erişimi engelliyken okuyucu yedeği ve kayıtlı verilerle arama tamamlanıyor.
- Kullanıcının yeni eklediği katlanabilir öncelik çekmecesi (`#priorities-toggle` / `#priorities-drawer`) erişilebilir (`aria-expanded`, `aria-controls`, `hidden`) ve doğru çalışıyor.

### 2.2 Bulgular ve Riskler

| # | Önem | Konu | Konum |
|---|---|---|---|
| F1 | **Yüksek (Performans)** | `/api/meta` her istekte tüm veri dosyalarını sırayla okuyor | `lib/store.js:463-491`, `server.js:468-492`, `public/app.js:22` |
| F2 | **Yüksek (Hata/Protokol)** | Aşırı büyük JSON gövdesinde bağlantı kapatılıyor; 413 yanıtı istemciye ulaşmıyor | `server.js:263-278` |
| F3 | **Orta (Performans)** | HTML/JS/CSS/JSON yanıtlarında gzip/brotli sıkıştırma yok | `server.js:161-208`, tüm JSON yanıtları |
| F4 | **Orta (Dış kaynak / AI)** | AI araçları her detay çağrısında zorunlu canlı Akakçe + GSMArena isteği tetikliyor; sohbet başına 12 araç çağrısına kadar | `lib/pipeline.js:482-555`, `lib/ai-tools.js:154-180`, `lib/ai.js:1149-1160, 1215-1226` |
| F5 | **Orta (Veri bütünlüğü)** | Anket oyunda `previousOptionId` istemciden geliyor; sunucu tarafı oy sahibi doğrulaması yok | `lib/polls.js:373-388, 417-433`, `server.js:420-439` |
| F6 | **Orta (Erişilebilirlik)** | Telefon sayfası izleme düğmesinde görünen ad (`İzlemede`) erişilebilir adla uyuşmuyor (WCAG 2.5.3) | `public/js/watchlist.js:166-202` |
| F7 | **Düşük (PWA/Depolama)** | Service worker `RUNTIME_CACHE` sınırsız büyüyor; gezinme URL'leri sorgu parametreleriyle birlikte birikiyor | `public/sw.js:90-115, 145-165` |
| F8 | **Düşük (API tutarlılığı)** | Telefon kimliği katı doğrulanmıyor (`/api/phone/14941abc` → 14941); geçersiz kimlik de ağır kota tüketiyor | `server.js:304-311, 557-559, 525-532` |
| F9 | **Düşük (API semantiği)** | AI uçlarında yanlış yöntem 405'i yanıltıcı mesajla dönüyor; GET AI ucu 404 veriyor | `server.js:319-337, 461-466` |
| F10 | **Düşük (Gözlem)** | `live=0` parametresi tüm canlı zenginleştirmeyi kapatıp 0 sonuç döndürüyor; arayüz bunu "0 uygun model" olarak gösteriyor | `lib/pipeline.js:330-475`, `public/js/scan.js:120-127` |
| F11 | **Bilgi** | Health `scanSessions.active` gerçekte toplam saklanan oturum sayısı; model sayısı yorumu güncel değil (737 dosya / 1.305 model) | `lib/pipeline.js:147-150`, `lib/models.js:19` |

#### F1 — `/api/meta` her çağrıda tüm veri dosyalarını okuyor (Yüksek)
`store.getStats()` (`lib/store.js:463-491`) 21 liste dosyasını ve 737 telefon dosyasını `for` döngüsünde **sırayla** okuyup sayıyor; hiçbir önbellek kullanmıyor. `/api/meta` (`server.js:468-469`) her istekte bunu çağırıyor. `public/app.js:22` ana sayfa ve sonuç sayfasında açılışta `/api/meta` çekiyor.

**Ölçüm:** Ardışık 3 çağrı: **492,2 / 304,2 / 415,8 ms** (5.650 bayt yanıt). Karşılaştırma: `/api/polls` 3,5–4,9 ms, `/api/ai/status` 1,6–2,7 ms. Bu, her sayfa açılışına 0,3–0,5 sn gecikme ve yoğun trafikte disk/event-loop doygunluğu demek.

**Öneri:** İstatistikleri bellekte tutup yazma işlemlerinde (fiyat/özellik/liste güncellemeleri) artımlı güncellemek veya en azından TTL'li (ör. 30–60 sn) önbelleğe almak; dosya okumalarını `Promise.all` ile sınırlı eşzamanlılıkta yapmak. `lib/models.js` içindeki `phoneMeta` önbelleği de burada yeniden kullanılabilir.

#### F2 — Aşırı büyük gövdede 413 yanıtı kayboluyor (Yüksek)
`readJsonBody()` limit aşılınca `reject({status: 413})` çağırıp hemen ardından `req.destroy()` yapıyor (`server.js:270-272`). Üst katman `json(res, 413, ...)` yazmaya çalışsa da soket kapanmış olduğundan istemci boş yanıt alıyor.

**Doğrulama:**
- `POST /api/ai/chat` 40 KB gövde → `curl: (52) Empty reply from server`
- `POST /api/ai/parse` 30 KB gövde → `Empty reply from server`
- `POST /api/polls/.../vote` 17 KB gövde (16 KB limit) → `code=000`, boş yanıt
- Ek olarak AI hız sınırı gövde doğrulamasından **önce** tüketiliyor; geçersiz büyük istekler AI kotasından düşüyor.

**Öneri:** `req.destroy()` yerine gövdeyi okumayı durdurup (`req.pause()` / `req.resume()` ile boşaltıp) 413 + `Connection: close` yanıtını gönderdikten sonra soketi kapatmak; mümkünse `Content-Length` başlığını erken kontrol etmek. Hız sınırı kontrolünü gövde doğrulamasından sonraya almak veya başarısız istekleri kotadan düşmemek.

#### F3 — Yanıtlarda sıkıştırma yok (Orta)
Sunucuda `gzip`/`brotli`/`Content-Encoding` kullanımı yok. Ölçülen boyutlar: `styles.css` **132.154 bayt**, `modeller.js` **60.864 bayt**, `index.html` **22.529 bayt**, `modeller.html` **18.474 bayt**, `/api/models?since=2020` **734.053 bayt**. Lighthouse performans izi `DocumentLatency` için 12,4 kB boşa giden bayt raporladı. Statik CSS 132 KB sıkıştırılmadan gönderildiği için yük testinde diğer dosyalardan belirgin yavaş kaldı (bkz. Bölüm 7).

**Öneri:** `Accept-Encoding`'e göre brotli/gzip sıkıştırma (özellikle HTML/CSS/JS/JSON için) veya önceden sıkıştırılmış `.br`/`.gz` dosyalarını sunmak; JSON API'lerde büyük katalog yanıtı için sayfalama veya alan seçimi de düşünülebilir.

#### F4 — AI araçları zorunlu canlı dış istek zinciri başlatıyor (Orta)
`getPhoneDetailTool` ve `comparePhones` (`lib/ai-tools.js:154-180`) `getPhoneDetail()` çağırıyor. `getPhoneDetail` her çağrıda `store.ensurePrice(..., { force: true })` ve `store.ensureSpecs(..., { force: true })` yapıyor (`lib/pipeline.js:537-555`) — yani Akakçe ve GSMArena'ya zorunlu canlı istek. Sohbet akışı 3 turda en fazla 4'er araç çağrısı yapabiliyor (`lib/ai.js:1149-1160, 1215-1226`): tek bir AI isteği **12 detay çağrısına** (teorik olarak 24 dış istek) yol açabilir. AI uçları yalnızca IP başına 30/10 dk AI sınırlayıcısına tabi; ağır (heavy) sınırlayıcıya dahil değil.

**Etki:** Yavaş yanıt, dış kaynak rate-limit/cooldown tetikleme ve AI kotasının dış isteklerle tükenmesi. Test sırasında GSMArena doğrudan erişimi cooldown'daydı (`requests:19, rateLimits:19`) ve okuyucu yedeği devredeydi; Akakçe sağlıklıydı (`requests:65, rateLimits:0, errors:2`).

**Öneri:** AI araçları için kısa TTL'li detay önbelleği kullanmak veya `force: true` yerine taze kaydı kabul etmek; sohbet başına detay/karşılaştırma araç çağrısını sınırlamak (ör. 2–3); AI uçlarını da ağır tarama bütçesine dahil etmek veya ayrı bir dış-istek kotası koymak.

#### F5 — Anket oylamasında istemci bildirimine güven (Orta)
`applyVote(counts, pollId, optionId, previousOptionId)` (`lib/polls.js:373-388`), istemcinin gönderdiği `previousOptionId` geçerli bir seçenekse önce onun sayımını 1 azaltıp yeni seçeneği 1 artırıyor. Sunucu, aynı IP'nin daha önce hangi seçeneğe oy verdiğini tutmuyor. `POST /api/polls/:id/vote` yalnızca 30/dk yazma sınırına tabi.

**Etki:** Bir istemci farklı `previousOptionId` değerleri göndererek oyları sistematik biçimde başka seçeneğe kaydırabilir veya sayaçları şişirebilir (her istekte +1, yalnızca kendi bildirdiği seçenekten -1). Halka açık bir anket için oy bütünlüğü riski.

**Öneri:** Oy veren kimliğini sunucu tarafında (imzalı çerez/oturum belirteci veya IP+token) saklamak; önceki oyu sunucu kaydından bulup düzeltmek; istemcinin gönderdiği `previousOptionId`'yi yok saymak veya yalnızca doğrulanmış belirteçle kabul etmek. En azından aynı anda birden çok oy değişimini sınırlamak.

#### F6 — İzleme düğmesinde görünen ad / erişilebilir ad uyuşmazlığı (Orta)
Lighthouse mobil telefon sayfası denetimi `label-content-name-mismatch` ihlali verdi:
- Seçici: `.dm-actions .btn-watch.active`
- Görünen metin: `İzlemede`
- `aria-label`: `Samsung Galaxy A18 4G · İzleme listesinden çıkar`

Neden: `public/js/watchlist.js:166-202` içinde düğme metni `activeLabel` ("İzlemede") olurken `aria-label` `${name} · ${action}` biçiminde ayarlanıyor; görünen "İzlemede" erişilebilir adda geçmiyor. (Aynı durum sonuç kartlarındaki mini düğmelerde de oluşabilir; orada görünen metin yoksa sorun olmaz.)

**Öneri:** `aria-label`'ı görünen metni içerecek şekilde kurmak (ör. `İzlemede · Samsung Galaxy A18 4G, izleme listesinden çıkarmak için tıkla`) ya da görünen etiketi `aria-hidden` yapıp erişilebilir adı `aria-label`/gizli metinle vermek.

#### F7 — Service worker çalışma zamanı önbelleği sınırsız (Düşük)
`public/sw.js` gezinme (navigation) yanıtlarını ve statik yanıtları `RUNTIME_CACHE` içine sorgu parametreleriyle birlikte yazıyor (`90-115`, `109-143`); silme/sınırlama yok. Test sırasında `/sonuclar.html` farklı sorgularla birkaç kez önbelleğe girdi; uzun kullanımda gereksiz büyüme ve güncelliğini yitirmiş sayfa birikimi olabilir.

**Öneri:** Önbellek için maksimum kayıt/boyut sınırı ve eski kayıtları atma (LRU/trim) eklemek; gezinmelerde yalnızca yol (query'siz) veya bilinen rotalar için yazmak; `Cache-Control: no-store` yanıtlarını önbelleğe yazmamak.

#### F8 — Gevşek telefon kimliği ayrıştırma ve kota tüketimi (Düşük)
`/api/phone/14941abc` isteği rakam dışı karakterleri silip 14941 olarak **200** döndürdü (`server.js:557-559`); `/api/phone/abc` 400 döndü. `/api/phones` tarafında da kimlikler rakam dışı karakterlerden arındırılıyor (`server.js:525-532`). Ayrıca ağır limiter kontrolü kimlik doğrulamasından önce yapıldığından `/api/phone/abc` gibi geçersiz istekler bile 60/10 dk ağır kotasından düşüyor (yük testinde doğrulandı).

**Öneri:** API yolundaki kimlikleri `/^\d{1,12}$/` gibi katı kuralla doğrulamak; ağır limiter sayacını parametre doğrulamasından sonra tüketmek (veya geçersiz istekleri saymamak).

#### F9 — AI uçlarında yöntem hatası mesajı (Düşük)
`PATCH /api/ai/parse` → `405 {"error":"Yalnızca GET destekleniyor"}`; `GET /api/ai/parse` → `404 {"error":"Bilinmeyen API yolu"}`. AI rotaları yalnızca `POST` eşleşmesiyle ele alındığından genel GET dalına düşüyor (`server.js:319-337, 461-466`).

**Öneri:** Yol eşleşmesini yöntemden bağımsız yapıp AI uçları için `Allow: POST` ve doğru 405 mesajı döndürmek; GET'te 405 dönmek.

#### F10 — `live=0` parametresi tüm sonuçları boşaltıyor (Düşük / gözlem)
`/api/recommend?...&live=0` çağrısında `maxLive=0` → `liveTodo=[]` → hiçbir model zenginleştirilmiyor; özet "60/840 aday tarandı · 0 canlı sorgu" derken sonuç listesi boş kalıyor. Formdan `?live=0` ile gidildiğinde arayüz "Kriterlere uygun telefon bulamadık" ve öneri düğmelerini gösteriyor (çökme yok). Normal kullanıcı akışında varsayılan 70'tir; ancak paylaşılan bir URL'de `live=0` varsa kullanıcı sebepsiz boş sonuç görür.

**Öneri:** `live` için alt sınırı 1 yapmak veya `live=0` isteğini yok saymak; ya da arayüzde "canlı tarama kapalı" açıklaması göstermek.

#### F11 — Küçük tutarsızlıklar (Bilgi)
- `GET /api/health` içindeki `scanSessions.active` değeri `SCAN_SESSIONS.size` döndürüyor (`lib/pipeline.js:147-150`), yani aktif olmayan duraklatılmış oturumlar da sayılıyor (test sonunda 2 görüldü). İzleme için `active` sayısı ayrı hesaplanabilir.
- `lib/models.js:19` yorumu ~1.250 dosyadan söz ediyor; güncel durum 737 telefon dosyası ve 1.305 katalog modeli.
- AI sağlayıcı testi: `POST /api/ai/parse` → **19,63 sn** sonra `503 {"code":"ai_unavailable","fallback":true,"upstreamStatus":429}`. Uygulama zarifçe yedek mesaj döndürdü; ancak 19,6 sn bekleme süresi kullanıcı deneyimi için uzun. Ücretsiz model havuzunda daha kısa toplam zaman aşımı veya devre kesici düşünülebilir.

---

## 3. Otomatik Testler

```bash
npm test   # node test/smoke.mjs
```

**Sonuç:** `98 test geçti.`

Kapsanan alanlar (test dosyasından): duman testleri, AI katmanı, fiyat geçmişi, izleme listesi, güvenlik/CSP, hız sınırı, atomik JSON yazma, fikstürler, PWA/tema/erişilebilirlik.

---

## 4. API ve Komut Satırı Testleri

Tüm istekler `http://localhost:3000` üzerinde `curl`/Node `fetch` ile yapıldı.

### 4.1 Başarılı / beklenen davranışlar

| İstek | Durum | Gözlem |
|---|---|---|
| `GET /api/meta` | 200 | 5.650 B; yanıt süresi **304–492 ms** (F1) |
| `GET /api/health` | 200 | `ok:true, status:"degraded"` — GSMArena doğrudan `cooldown` (`blocked:true`, 19 istek/19 rate-limit), okuyucu yedeği `ok`, Akakçe `ok` (`65 istek, 0 rate-limit, 2 hata`); `inFlight` 0; `liveModels.refreshing:false` |
| `GET /api/ai/status` | 200 | `enabled:true`, 5 ücretsiz model, `rateLimitPer10Min:30` |
| `GET /api/polls` | 200 | 8.580 B, 21 anket kategorileriyle |
| `GET /api/models?since=2020` | 200 | 734.053 B, `count:1305` model; ~23–52 ms (önbellekten) |
| `GET /api/phones?ids=14941,14938` | 200 | 5.489 B; ilk çağrı 270 ms, sonrası 4–6 ms |
| `GET /api/phones?ids=` | 200 | `{"items":[],"missing":[]}` |
| `GET /api/phone/abc` | 400 | `Geçersiz telefon kimliği` |
| `GET /api/phone/14941abc` | 200 | 14941 olarak kabul ediliyor (F8) |
| `GET /api/unknown` | 404 | `Bilinmeyen API yolu` |
| `GET /api/recommend/stop` | 404 | POST bekleniyor |
| `PUT /api/meta`, `PUT /` | 405 | `Yalnızca GET destekleniyor` |
| `OPTIONS /api/recommend` | 405 | `Yalnızca GET destekleniyor` |
| `HEAD /` | 200 | Gövde yok, `Content-Length` doğru |
| `GET /robots.txt` | 200 | `text/plain`, `/api/` engelli, sitemap bağlantısı |
| `GET /sitemap.xml` | 200 | 164.595 B XML, 126 ms |
| `GET /manifest.webmanifest` | 200 | 1.921 B, `standalone`, 3 ikon, 3 kısayol |
| `GET /sw.js` | 200 | 5.058 B, `Cache-Control: no-cache, no-store, must-revalidate`, `Service-Worker-Allowed: /` |
| Kısa rotalar `/sonuclar`, `/efsaneler`, `/katlanabilir`, `/markalar`, `/sozluk`, `/ozellik-rehberi`, `/modeller`, `/izleme`, `/asistan`, `/anketler` | 200 | HTML; `sozluk` ve `ozellik-rehberi` aynı içerik (12.247 B) |
| `GET /offline.html` | 200 | 4.982 B |
| `GET /telefon/14941` | 301 | → `/telefon/samsung-galaxy-a18-4g-14941` |
| `GET /telefon/yanlis-14941` | 301 | Kanonik slug'a yönlendirme |
| `GET /telefon/999999999` | 404 | HTML "Telefon bulunamadı" sayfası |
| `GET /telefon/%3Cscript%3E-14941` | 404 | Kanonik olmayan/geçersiz slug güvenli |
| `GET /../lib/ai.js`, `/%2e%2e/lib/ai.js`, `/js/../server.js` | 404 | Dizin dışına çıkma engelli |
| `GET /olmayan-sayfa` | 404 | `text/plain` "404 · Sayfa bulunamadı" |

**Güvenlik başlıkları (örnek `GET /`):** `Content-Security-Policy` (default-src 'self'; object-src 'none'; frame-ancestors 'none' vb.), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`. API yanıtlarında `Cache-Control: no-store`, HTML/JS/CSS'te `no-cache`, görsellerde `public, max-age=3600`.

### 4.2 Hata ve kötüye kullanım testleri

| İstek | Beklenen | Gerçekleşen |
|---|---|---|
| `POST /api/meta` (JSON) | 405 | 405 `Yalnızca GET destekleniyor` |
| `POST /api/recommend/stop` boş `{}` | 400 | 400 `sessionId gerekli` |
| `POST /api/recommend/stop` `Content-Type` yok | 415 | 415 `unsupported_media_type` |
| `POST /api/recommend/stop` `Origin: https://evil.example` | 403 | 403 `forbidden_origin` |
| `POST /api/recommend/stop` bozuk JSON | 400 | 400 `Geçersiz JSON` |
| `POST /api/recommend/stop` bilinmeyen `sessionId` | 200 | `{"ok":true,"stopped":false}` |
| `POST /api/polls/yok-boyle-anket/vote` | 404 | 404 `Anket bulunamadı` |
| `POST /api/polls/duello-batarya-govde/vote` geçersiz seçenek | 400 | 400 `Geçersiz seçenek` |
| Aynı uç bozuk JSON | 400 | 400 `Geçersiz JSON` |
| Aynı uç `text/plain` | 415 | 415 `unsupported_media_type` |
| Aynı uç yabancı Origin | 403 | 403 `forbidden_origin` |
| `POST /api/ai/parse` yabancı Origin | 403 | 403 `forbidden_origin` |
| `POST /api/ai/parse` `Content-Type` yok | 415 | 415 `unsupported_media_type` |
| `POST /api/ai/parse` bozuk JSON | 400 | 400 `invalid_json`, `fallback:true` |
| `POST /api/ai/parse` `{}` | 400 | 400 `invalid_query` "Arama için kısa bir cümle yaz." |
| `POST /api/ai/chat` `{}` | 400 | 400 `invalid_request` "Sohbet için bir mesaj yaz." |
| `POST /api/ai/explain` 40 KB / geçersiz | 400 (limit içinde) | 400 `invalid_request` "Açıklama için en az bir telefon gerekli." (AI kotası tüketildi) |
| `POST /api/ai/chat` 40 KB | 413 | **Bağlantı sıfırlandı, boş yanıt (F2)** |
| `POST /api/ai/parse` 30 KB | 413 | **Bağlantı sıfırlandı, boş yanıt (F2)** |
| `POST /api/polls/.../vote` 17 KB | 413 | **Bağlantı sıfırlandı, boş yanıt (F2)** |
| `GET /api/ai/parse` | 405/404 | 404 `Bilinmeyen API yolu` (F9) |
| `PATCH /api/ai/parse` | 405 | 405 `Yalnızca GET destekleniyor` (F9) |
| `GET /api/recommend` (canlı, parametresiz) | 200 NDJSON | 200 `application/x-ndjson`, 68.100 B, 5,18 sn (GSMArena cooldown + okuyucu yedeği) |
| `GET /api/recommend?...&live=0` (çeşitli) | 200 NDJSON | Bozuk `w` JSON ve negatif ağırlıklar güvenle yok sayıldı; `min>max` takas edildi; geçersiz `sessionId` akışta `{"type":"error",...}` üretti; `live=99999` sınırlandı; `live=0` 0 sonuç (F10) |
| `POST /api/ai/parse` geçerli kısa sorgu | 200 | **503 `ai_unavailable`, `upstreamStatus:429`, 19,63 sn**, `fallback:true` (ücretsiz model sağlayıcısı yoğun) |

---

## 5. Tarayıcı Testleri (Chrome DevTools MCP)

Araç: `chrome-devtools` MCP (`navigate_page`, `take_snapshot`, `click`, `fill`, `press_key`, `evaluate_script` salt-okunur kontroller, `list_console_messages`, `list_network_requests`, `take_screenshot`, `resize_page`, `emulate`).

### 5.1 Sayfa gezintisi ve görünüm

- Masaüstü `1440×900`: `/`, `/sonuclar.html?...`, `/modeller.html`, `/izleme.html`, `/asistan.html`, `/efsaneler.html`, `/markalar.html`, `/sozluk.html`, `/katlanabilir.html`, `/offline.html`, `/telefon/samsung-galaxy-a18-4g-14941` yüklendi.
- **Konsol:** Tüm sayfalarda hata/uyarı yok (`<no console messages found>`); ağ isteklerinde 4xx/5xx yok (404 test sayfası hariç).
- **Yatay taşma:** `360×800` mobil görünümde 10 sayfada `scrollWidth == innerWidth` (taşma 0); hiçbir sayfada taşan öğe yok. Masaüstünde de taşma yok.
- **Tema:** `açık → koyu → sistem` geçişleri çalışıyor; `data-theme`, `data-theme-pref`, düğme `aria-label`'ı ve canlı bölge (`#theme-status`) doğru güncelleniyor. Yeniden yüklemede tercih korunuyor.

### 5.2 Ana sayfa formu ve öncelik çekmecesi

- `#priorities-toggle` başlangıçta `aria-expanded="false"`, çekmece `hidden` (`display:none`), 12 öncelik satırı, toplam `%100`. Tıklanınca `hidden:false`, `display:block`, `aria-expanded="true"`, etiket "İnce ayarları aç" → "İnce ayarları kapat"; tekrar tıklanınca kapanıyor. Kullanıcının yeni çekmece değişikliği çalışıyor.
- Form: Samsung marka düğmesi `aria-pressed=true`, en yüksek bütçe `25.000` girildi, "En İyi Telefonu Bul" → `sonuclar.html?brands=samsung&min=20000&max=25000&w=...&p=balanced&live=0` URL'si üretildi; tarama tamamlandı; sonuç yoksa "Kriterlere uygun telefon bulamadık" + "Bütçeyi %25 genişlet" / "Marka seçimini temizle" önerileri gösterildi.
- Mobil menü (`390×844`, sonuç sayfası): `#nav-toggle` ile açıldı (`nav-open`, `aria-expanded=true`, panel 362×480 px), `Escape` ile kapandı ve odak `#nav-toggle`'a döndü; yatay taşma yok.

### 5.3 Sonuçlar sayfası (canlı tarama, sıralama, karşılaştırma, izleme)

- `sonuclar.html?brands=samsung&max=35000&live=3` → 3 uygun model, 60 aday, 3 canlı sorgu, 1,2 sn:
  1. Samsung Galaxy A18 4G — %73 uyum, 14.849 ₺
  2. Samsung Galaxy A07s — %72 uyum, 9.999 ₺
  3. Samsung Galaxy A08 4G — %69 uyum, 11.799 ₺
- Sıralama `Uyum puanı → Fiyat (artan)`: sıra #2 (9.999 ₺), #3 (11.799 ₺), #1 (14.849 ₺) olarak değişti.
- Karşılaştırma: 3 model seçildi, çubuk "Karşılaştır (3)" gösterdi; modal 26 satırla açıldı, odak kapatma düğmesine taşındı, gövde kaydırması kilitlendi; `Escape` ile kapandı, odak tetikleyiciye döndü.
- İzleme: A18 için "İzleme listesinden çıkar" → çıkarıldı, rozet 0, mesaj "izleme listesinden çıkarıldı."; tekrar eklendi, rozet 1, mesaj "izleme listesine eklendi." (`localStorage`).
- Detay modalı (`#detail-modal`): açıldı, odak tuzağı/`Escape` çalıştı, gövde kaydırma geri yüklendi; modal içinden detay yükleme `/api/phone/14941` çağrısıyla çalıştı.
- Canlı `live=1` Samsung ≤35.000 taraması: 1 model, 60 aday, 1 canlı sorgu, 0,7 sn; "Daha fazla model tara" alanı görünür durumda; konsol temiz.

### 5.4 Telefon detay sayfası (SSR)

- `GET /telefon/samsung-galaxy-a18-4g-14941`: başlık "Samsung Galaxy A18 4G Fiyatı ve Teknik Özellikleri (Sep 2026) · En İyi Tel", `<h1>` doğru, canonical doğru, JSON-LD mevcut, 39 özellik satırı, 4 teklif satırı, 3 ana düğme (Paylaş, İzlemede, Fiyatı Güncelle), taşma yok.
- Yanlış slug (`/telefon/yanlis-slug-14941`) tarayıcıda kanonik adrese yönlendi; olmayan kimlik 404 "Telefon bulunamadı" sayfası gösterdi.

### 5.5 İzleme listesi

- `/izleme.html`: 1 telefon (Samsung Galaxy A18 4G), 14.849 ₺, 173 teklif, "2 kayıt", "Değişim yok", fiyat grafiği görseli mevcut.
- "Tüm Fiyatları Güncelle" tıklandı → "1 telefonun fiyatı güncellendi." mesajı; kart yenilendi; konsol temiz.

### 5.6 Modeller ve anketler

- `/modeller.html`: ilk yüklemede 48 model kartı (sayfalama; toplam 1.305 model) ve 21 anket kartı; yıl çipleri `Tüm yıllar 1305 / 2026 433 / 2025 380 / 2024 205 / 2023 123 / 2022 96 / 2021 35 / 2020 33`; kategori çipleri ve "Canlı yenile" düğmesi mevcut.
- Model arama: "iPhone 18" → 9 / 1.305 model gösterildi (iPhone 18 Pro, 18 Pro Max, 16e, 16 vb. eşleşmeleri).
- Anket arama: Efsane Telefonlar anketinde "iPhone 4" → "16 sonuç (ilk 16)" listesi; öneri düğmeleri (`Apple iPhone 16`, `16 Plus`, `16 Pro`, `16 Pro Max`, `14` …) seçilebilir durumda. **Geçerli oy gönderilmedi** (veri dosyasını değiştirmemek için); oy API'si geçersiz girdilerle test edildi.

### 5.7 Asistan sayfası

- `/asistan.html`: model etiketi "Ücretsiz modeller · yedekli · canlı akış"; bağlam kutusu gizli; giriş alanı ve "Gönder" etkin; boş gönderim istemci tarafında hiçbir istek üretmeden yoksayıldı; hata/uyarı yok. Gerçek AI sohbeti sağlayıcı 429'u nedeniyle API testiyle sınırlı kaldı (bkz. Bölüm 4).

---

## 6. PWA, Service Worker ve Çevrimdışı

| Kontrol | Sonuç |
|---|---|
| SW kaydı | `active`, kapsam `http://localhost:3000/`, `navigator.serviceWorker.controller` **true** |
| Önbellekler | `eniyitel-core-v12` (40 varlık) + `eniyitel-runtime-v12` (gezilen sayfalar, `/telefon/...`, statikler, JSON verileri) |
| Manifest | `manifest.webmanifest` 200; `name`, `short_name`, `display:standalone`, `start_url:/`, 3 ikon, 3 kısayol |
| Çevrimdışı sayfa API'si | `emulate Offline`: `navigator.onLine=false`, `fetch('/api/health')` → `TypeError: Failed to fetch`, konsolda `ERR_INTERNET_DISCONNECTED`; `/offline.html` önbellekte 200 |
| Çevrimdışı gezinme | Önbellekteki `/efsaneler.html` çevrimdışıyken açıldı (başlık, h1 ve 63 kart geldi) |
| Sınırlama | DevTools'un sayfa düzeyi çevrimdışı emülasyonu service worker'ın kendi ağ isteğini kapsamadığı için önbellekte olmayan bir adres yine sunucudan 404 aldı; `offlineFallback()` kod yolu bu nedenle tarayıcıda doğrudan gözlemlenemedi. `caches.match('/offline.html')` önbellekte 200 dönüyor. |

**Gözlem:** `RUNTIME_CACHE` çok sayıda sorgulu `/sonuclar.html` girdisi ve tekrar eden `/` girdileri biriktirdi; F7'deki sınırsız büyüme riski sahada da gözlendi.

---

## 7. Lighthouse ve Performans

### 7.1 Lighthouse

**Ana sayfa (`/`, masaüstü):**

| Kategori | Puan |
|---|---|
| Accessibility | **100** |
| Best Practices | **100** |
| SEO | **100** |
| Agentic Browsing | 93 |
| Başarısız denetim | `cumulative-layout-shift` (CLS **0,118**, puan 0,85) |

**Telefon sayfası (`/telefon/samsung-galaxy-a18-4g-14941`, mobil):**

| Kategori | Puan |
|---|---|
| Accessibility | **100** |
| Best Practices | **100** |
| SEO | **100** |
| Agentic Browsing | **100** |
| Başarısız denetim | `label-content-name-mismatch` (puan 0) — `.dm-actions .btn-watch.active`, görünen "İzlemede" vs `aria-label` "Samsung Galaxy A18 4G · İzleme listesinden çıkar" (F6) |

> Not: Lighthouse aracı bu koşuda ayrı bir "Performance" kategorisi döndürmedi; performans ölçümleri aşağıdaki iz ve stress testleriyle yapıldı.

### 7.2 Performans izi (`/modeller.html`, soğuk yükleme, önbellek bypass)

- **LCP:** 543 ms (TTFB 42 ms + render delay 501 ms)
- **CLS:** 0,08
- **DOM:** 2.439 öğe, 12 seviye derinlik, en fazla 48 çocuk (`#model-grid`)
- **Layout/style:** 127 ms layout güncellemesi, 66 ms stil hesaplama (3.688 öğe)
- **CLS suçlusu:** Web fontları (Google Fonts `Plus Jakarta Sans` / `Public Sans` woff2) yüklenirken metin değişimi; ana sayfadaki CLS 0,118'in de benzer font/hero yüklemesinden kaynaklanması muhtemel.
- **Render-blocking:** CSS render'ı bloke ediyor; 132 KB sıkıştırılmamış `styles.css` bunun ana nedeni.
- **Öneri:** `font-display: swap` + `size-adjust`/fallback metrikleri, kritik CSS'i satır içi veya bölerek yüklemek, Google Fonts'u self-host etmek, CSS/JS/HTML'i brotli ile sunmak.

---

## 8. Yük ve Stres Testleri

Tüm testler aynı sunucuya (PID 19222) karşı Node `fetch` ile yapıldı.

### 8.1 Statik dosya eşzamanlılığı (rate-limit dışı)

240 istek / 40 eşzamanlı bağlantı, tüm yanıtlar 200:

| Yol | Boyut | İstek/sn | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| `/styles.css` (ilk koşu) | 132.154 B | 171,7 | 163 ms | 379,8 ms | 407,0 ms | 409,3 ms |
| `/styles.css` (sıcak tekrar) | 132.154 B | 187,0 | 125,4 ms | 344,5 ms | 395,7 ms | 445,7 ms |
| `/modeller.js` | 60.864 B | 476–537 | 65,5–90,9 ms | 116,8–120,1 ms | 129,5–146,6 ms | 132,5–148,2 ms |
| `/` (HTML) | 22.529 B | 417–505 | 57,9–75,1 ms | 167,7–173,6 ms | 184,7–191,7 ms | 186,0–194,7 ms |
| `/modeller.html` | 18.474 B | 546 | 63,9 ms | 99,9 ms | 182,9 ms | 186,7 ms |

**Yorum:** Hata yok; ancak 132 KB sıkıştırılmamış CSS, 60 KB JS'e göre ~2,5× daha yavaş (187 vs 476+ istek/sn). Sıkıştırma ve CSS küçültme/bölme belirgin kazanç sağlar. Ölçümler Termux/Android üzerindeki tek süreçli Node sunucusunda alındı; mutlak değerler donanıma bağlıdır.

### 8.2 Hız sınırları

| Sınır | Ayar | Test | Sonuç |
|---|---|---|---|
| Genel API | 120 / dk / IP | Pencere başına 106 istek tüketildikten sonra 40 eşzamanlı `GET /api/health` (C=20) | **13 × 200, 27 × 429** (`code:"rate_limited"`, `Retry-After: 59`, `X-RateLimit-Limit: 120`, `Remaining: 0`); beklenen 14 değil 13 çünkü önceki bir istek sayacı 1 azaltmıştı |
| Yazma | 30 / dk / IP | Durdurma testinden sonra 34 ardışık `POST /api/recommend/stop` geçerli gövde | **29 × 200, 5 × 429**; ilk 429 30. istekte (indeks 29), `Retry-After: 60`, `Limit: 30` |
| Ağır | 60 / 10 dk / IP | 70 eşzamanlı `GET /api/phone/abc` (C=8; önceden 2 ağır istek kullanılmıştı) | **58 × 400 (`Geçersiz telefon kimliği`), 12 × 429**; ilk 429 indeks 58, `Retry-After: 191`, `Limit: 60` |

Tüm 429 yanıtları JSON gövdesinde `rate_limited` kodu ve anlamlı Türkçe mesaj içerdi; 5xx veya çökme görülmedi; maksimum yanıt süresi < 50 ms.

### 8.3 NDJSON akışı ve oturum durdurma

- `GET /api/recommend?brands=samsung&max=35000&live=2&batch=2` → 200 `application/x-ndjson; charset=utf-8`
- `candidates` olayından sonra ~30 ms'de `POST /api/recommend/stop` → **200 `{ok:true, stopped:true}`** (77 ms'de)
- Akış normal biçimde `status:score → results → done` ile kapandı; toplam 813,6 ms, 11 olay. Durdurma isteği anında iptal etmiyor; başlamış 2 canlı görev tamamlanıp 2 `hit` yayınlandı (bu beklenen "kısmi sonuç" davranışı).
- Oturum durdurma ve geçersiz oturum mesajları doğru çalışıyor.

### 8.4 Bellek / süreç

- Stres testleri öncesi/sonrası Node süreci ayakta; RSS ~75 MB (`ps` 74.904 KB), CPU %0,1. Test sonunda `/api/health` 200 `ok:true` (yalnızca GSMArena cooldown'ı nedeniyle `degraded`).

---

## 9. Güvenlik Değerlendirmesi

**Olumlu:**
- Güçlü CSP, tüm sayfalarda hash'li inline script desteği; XSS kaçışları yaygın.
- Aynı-kaynak ve JSON içerik türü zorunluluğu POST uçlarında tutarlı; yabancı origin 403.
- Dizin geçişi denemeleri 404; kullanıcı girdileri SSR sayfasında kaçırılıyor.
- Hız sınırları bellek sınırlı ve doğru çalışıyor (API/yazma/ağır/AI).
- `.env` içindeki `OPENROUTER_API_KEY` hiçbir yanıtta/logda açığa çıkmadı.
- Atomik JSON yazımı ve `fsync` ile veri bozulmasına karşı sağlamlık.

**İyileştirme gerektirenler:**
- F2 (413 yanıtı kaybı ve AI kotası tüketimi) protokol/hata yönetimi açığı.
- F5 (anket oyu bütünlüğü) kötüye kullanılabilir.
- F4 (AI araçlarının dış istekleri) kaynak tüketimi / dolaylı dış servis kötüye kullanımı riski.
- F8 (gevşek kimlik ayrıştırma) düşük riskli API katılığı.
- `req.destroy()` sonrası hata işleme ve gövde limiti kontrolleri gözden geçirilmeli.

---

## 10. Öncelikli Öneriler

1. **F2'yi düzeltin:** Büyük gövdede 413 JSON yanıtı döndürün; AI hız sınırını gövde doğrulamasından sonra uygulayın (veya başarısız istekleri saymayın).
2. **F1'i iyileştirin:** `getStats()` sonucunu önbelleğe alın / yazma anında artımlı güncelleyin. `/api/meta` 300–500 ms'den birkaç ms'e iner.
3. **F3'ü ekleyin:** Brotli/gzip yanıt sıkıştırması; 132 KB CSS ve 734 KB `/api/models` için özellikle önemli.
4. **F4'ü sınırlayın:** AI araçlarında zorunlu canlı çekimi kaldırın/önbellekleyin, araç çağrısı ve dış istek kotası koyun.
5. **F5'i düzeltin:** Anket oylarında sunucu tarafı oy sahibi takibi ve `previousOptionId` doğrulaması.
6. **F6'yı düzeltin:** İzleme düğmesi `aria-label`'ını görünen metinle uyumlu hale getirin.
7. **F7, F8, F9, F10:** SW runtime cache temizliği, katı kimlik doğrulama, doğru 405/404 AI yöntem yanıtları, `live` alt sınırı.
8. **CLS ve fontlar:** self-host font + `font-display`/metrik ayarı ile CLS'yi 0,1 altına düşürün (ana sayfa 0,118, modeller 0,08).

---

## 11. Test Sınırlamaları ve Notlar

- **GSMArena doğrudan erişimi** test boyunca cooldown/blocked durumundaydı (19 istekte 19 rate-limit); uygulama `r.jina.ai` okuyucu yedeğini kullandı. Bu nedenle canlı tarama testleri küçük `live` değerleriyle (1–3) ve çoğunlukla Akakçe + önbellek üzerinden yapıldı; yüksek `live` değerleriyle dış servislere yük bindirilmedi. Test bitimindeki son sağlık kontrolünde cooldown süresi dolmuştu ve `/api/health` yeniden `status:"ok"` döndü.
- **Anket verisi:** Geçerli oy gönderilmedi; `data/polls.json` değiştirilmedi. Oy uçları yalnızca geçersiz girdi/limit testleriyle doğrulandı.
- **AI sağlayıcısı:** Ücretsiz model havuzu 429 döndürdüğü için gerçek AI yanıtı alınamadı; uygulamanın 503 + `fallback:true` hata yolunun çalıştığı doğrulandı. AI sınırlayıcısı 30/10 dk'dan testlerde 7 birim tükendi (kalan 23).
- **Çevrimdışı SW testi:** DevTools sayfa düzeyi offline emülasyonu service worker'ın ağ çağrılarını kapsamadığından, `offlineFallback()` yolunun uçtan uca çevrimdışı doğrulaması bu ortamda sınırlı kaldı; önbellek içeriği ve sayfa düzeyi ağ kesintisi doğrulandı.
- **Ekran görüntüleri ve rapor dosyaları** oturum geçici dizininde (`/data/data/com.termux/files/usr/tmp/opencode/`) tutuldu; proje deposuna eklenmedi.
- **Çalışma ağacı:** Kaynak dosyalarda bu oturumda değişiklik yapılmadı; `git status` yalnızca önceden var olan 5 kaynak değişikliğini ve veri dosyalarını gösteriyor. Canlı testler `data/phones/14941.json` gibi önbellek dosyalarını güncelledi.

---

## 12. Sonuç

Proje, bağımlılıksız ve iyi yapılandırılmış bir Node.js uygulaması; 98 otomatik testin tamamı geçiyor, tarayıcıda tüm kritik kullanıcı akışları (arama, sıralama, karşılaştırma, izleme, tema, PWA, modeller/anketler, telefon sayfası) sorunsuz çalışıyor ve güvenlik duruşu güçlü. Buna karşılık üretim yükü ve güvenilirlik açısından öncelikle **büyük gövde 413 hatası**, **`/api/meta` dosya tarama maliyeti**, **sıkıştırma eksikliği**, **AI araçlarının kontrolsüz canlı dış istekleri** ve **anket oyu bütünlüğü** ele alınmalı. Bu bulgular giderildiğinde uygulama hem daha hızlı hem daha dayanıklı olacaktır.

---

## 13. Düzeltme Sonrası Güncelleme (26 Aralık 2026)

Yukarıdaki F1–F11 bulgularının tamamı kaynak kodda düzeltildi; kaynak dışındaki kullanıcı verileri (`data/`) değiştirilmedi. Testler ayrı bir portta (`127.0.0.1:3100`) ve geçici kopya veri diziniyle (`DATA_DIR`) çalıştırıldı; böylece canlı veri dosyalarına yazılmadı.

### 13.1 Düzeltilen bulgular

| # | Durum | Yapılan düzeltme | Doğrulama |
|---|---|---|---|
| F1 | ✅ Düzeltildi | `lib/store.js`: `getStats()` 30 sn TTL'li önbellek + eşzamanlı istekleri tekilleştiren `statsInFlight`; telefon/liste yazımında `invalidateStatsCache()`; dosya okumaları 16/24 eşzamanlılıkla havuzlandı | `/api/meta`: ilk **142,8 ms**, sonraki **3,8 / 1,8 ms** (önceden 304–492 ms); 60 eşzamanlı istekte p50 **25,5 ms**, tümü 200 |
| F2 | ✅ Düzeltildi | `server.js`: `readJsonBody()` limit aşımında soketi yok etmek yerine dinleyicileri kaldırıp `req.resume()` ile gövdeyi boşaltıyor; 413 JSON yanıtı ulaşıyor. AI kotası gövde + temel girdi doğrulamasından sonra tüketiliyor | 30–40 KB gövde: `/api/ai/chat`, `/api/ai/parse` → **413 `{code:"too_large",fallback:true}`**; oy 17 KB ve stop 5 KB → **413**; boş/bozuk AI isteklerinde `X-RateLimit-Limit: 120` (AI kotası 30 tüketilmedi) |
| F3 | ✅ Düzeltildi | `server.js`: `Accept-Encoding` ile **brotli (q4) / gzip** sıkıştırma; HTML/CSS/JS/JSON/XML/SVG/metin; statik dosyalar ve JSON yanıtları sınırlı (120 kayıt) bellek önbelleğinde tutuluyor; `Vary: Accept-Encoding`; `sw.js` sıkıştırılmıyor | `styles.css`: 132.154 B → **25.025 B br** / 23.335 B gzip; `/api/models`: 734.054 B → **68.916 B br**; `br/gzip/identity` başlıkları doğrulandı; statik CSS br ile **995 istek/sn** (önceden 187) |
| F4 | ✅ Düzeltildi | `lib/pipeline.js`: `getPhoneDetail(id, { live })`; `lib/ai-tools.js` detay/karşılaştırma araçları `{ live: false }` ile yalnızca önbellekten okuyor; `lib/ai.js`: sohbet başına en fazla **4 telefon detayı** inceleme bütçesi | `fetch` engellenmiş ortamda `get_phone_detail` + `compare_phones` harici istek yapmadan döndü; 12 araç çağrılı senaryoda 4'ü çalıştı, 8'i bütçe hatasıyla reddedildi |
| F5 | ✅ Düzeltildi | `lib/polls.js`: oy veren başına son oy sunucu tarafında (`voterVotes`, TTL 180 gün, en fazla 50.000 kayıt) tutuluyor; istemcinin `previousOptionId` alanı yok sayılıyor; aynı seçeneğe tekrar oy `unchanged:true` döndürüyor; `server.js` `voterId: getClientIp(req)` gönderiyor | Geçici veriyle: ilk oy + yanıltıcı `previousOptionId` → yalnızca +1; seçenek değişimi → eski seçenek sunucu kaydından düşüldü, toplam sabit; aynı oy tekrarı → `unchanged:true`; başka seçeneğin oyu düşürülemedi |
| F6 | ✅ Düzeltildi | `public/js/watchlist.js`: `buildWatchButton` ve `syncWatchButtons` erişilebilir adı `görünen etiket · telefon adı · eylem` biçiminde üretiyor (WCAG 2.5.3 label-in-name) | Tarayıcıda "İzlemede · Samsung Galaxy A18 4G · İzleme listesinden çıkar"; Lighthouse mobil telefon sayfası **56 geçti, 0 başarısız**, `label-content-name-mismatch` yok |
| F7 | ✅ Düzeltildi | `public/sw.js`: `VERSION='v13'`; gezinme önbelleği sorgu parametrelerini atan `navigationCacheKey()` ile normalize ediliyor; `RUNTIME_MAX_ENTRIES=60` + `trimRuntimeCache()`; `Cache-Control: no-store` yanıtları önbelleğe yazılmıyor | Tarayıcıda `eniyitel-core-v13` + `eniyitel-runtime-v13`; `?x=1/2/3` gezinmelerinden sonra runtime anahtarlarında sorgu yok, tek `/efsaneler.html` kaydı; konsol temiz. Sunucu durdurulup önbelleksiz adres açıldığında **`/offline.html` ("İnternet bağlantısı yok")** servis edildi |
| F8 | ✅ Düzeltildi | `server.js`: `PHONE_ID_RE = /^\d{1,12}$/`; `/api/phone/:id` ve `/api/phones?ids=` katı doğrulama; `/api/phone/` ağır kotası kimlik doğrulandıktan sonra uygulanıyor | `/api/phone/14941abc` → **400 `invalid_phone_id`**; `/api/phones?ids=14941abc,14941,14938` yalnızca iki geçerli kayıt; `HEAVY_RATE_LIMIT_PER_10MIN=2` ile 5 geçersiz istek sonrası 2 geçerli istek 200, 3.'sü 429 |
| F9 | ✅ Düzeltildi | `server.js`: AI rotaları yöntemden bağımsız eşleşiyor; POST dışı istekler `Allow: POST` + **405 `method_not_allowed` / "Yalnızca POST destekleniyor"** | `GET/PATCH/PUT/DELETE /api/ai/parse` → 405 `Allow: POST`; `GET /api/ai/status` → 200; `PUT /api/meta` → 405 (diğer rotalar değişmedi) |
| F10 | ✅ Düzeltildi | `server.js` + `lib/pipeline.js`: `live` alt sınırı **1** (`parseBoundedNumber(..., 1, LIVE_HARD_CAP)` ve `Math.max(1, ...)`) | `live=0&batch=1` → `scannedLive=1`, `items=1` (boş sonuç yok); tarayıcı formunda `live=0` URL'si artık "1 uygun model" gösteriyor |
| F11 | ✅ Düzeltildi | `lib/pipeline.js`: `getScanSessionStats()` gerçek `active` sayısı + `total` döndürüyor; `lib/models.js` yorumu güncellendi; `public/index.html` AI arama kartı ilk boyamada görünür (CLS düzeltmesi), fontlar `display=optional` | `/api/health`: `scanSessions:{active:0,total:...}`; Lighthouse ana sayfa **49 geçti, 0 başarısız**, CLS **0** (önceden 0,118), Agentic Browsing **100** |

### 13.2 Düzeltme sonrası test özeti

- **`npm test`:** **99 / 99 geçti** (önceki 98 test + yeni düzeltme regresyon testi).
- **API doğrulama betiği (`verify-fixes.mjs`):** F1, F2, F3, F5, F8, F9, F10, F11 kontrollerinin tamamı geçti.
- **F4 doğrulama betiği:** araçların harici istek yapmadan önbellekten çalışması ve sohbet detay bütçesi geçti.
- **Hız sınırı regresyonu:** `WRITE_RATE_LIMIT_PER_MIN=3` → 200,200,200,429; `API_RATE_LIMIT_PER_MIN=10` → 6×200, 429; `HEAVY_RATE_LIMIT_PER_10MIN=2` → 2 geçerli istek 200, 3.'sü 429; tüm 429'larda `code:"rate_limited"` ve `Retry-After` doğru.
- **Tarayıcı (Chrome DevTools):**
  - Telefon sayfası: izleme düğmesi `aria-pressed=true`, görünen "İzlemede", erişilebilir ad "İzlemede · Samsung Galaxy A18 4G · İzleme listesinden çıkar".
  - Lighthouse mobil telefon sayfası: A11y 100, Best Practices 100, SEO 100, Agentic 100, **56 geçti / 0 başarısız**.
  - Lighthouse masaüstü ana sayfa: A11y 100, Best Practices 100, SEO 100, Agentic 100, **49 geçti / 0 başarısız**, CLS 0.
  - Ana sayfa `/?live=0` form akışı: Samsung + 20.000–25.000 ₺ → `sonuclar.html?...&live=0` → "1 uygun model · 60 aday tarandı · 1 canlı sorgu · 0,6 sn", Samsung Galaxy A37 5G kartı görüntülendi; boş durum hatası yok.
  - 360×800 mobilde `/`, `/sonuclar.html?brands=samsung&max=35000&live=1`, telefon detay sayfası: `scrollWidth=360`, taşan öğe 0, konsol temiz.
  - Service worker `v13`: runtime önbelleği 24 kayıt, sorgulu anahtar 0; sunucu kapalıyken önbelleksiz adres `offline.html` yedeğini gösterdi.
- **Performans (düzeltme sonrası):**
  - `/api/meta`: 142,8 ms (ilk) → 3,8 / 1,8 ms (önbellek); 60 eşzamanlı istekte p50 25,5 ms, p95 148 ms.
  - `/styles.css` (240 istek / 40 eşzamanlı): identity 420 istek/sn, **br 995 istek/sn** (25 KB), gzip 702 istek/sn.
  - `/api/models?since=2020`: 734.054 B → 68.916 B br; tek istek 33–56 ms (10 eşzamanlı yük altında JSON üretimi nedeniyle p95 ~1,6 sn — bilinen CPU maliyeti).
  - Sunucu RSS: stres sonrası ~87 MB, çökme/5xx yok.

### 13.3 Değiştirilen dosyalar

`server.js`, `lib/store.js`, `lib/polls.js`, `lib/pipeline.js`, `lib/ai.js`, `lib/ai-tools.js`, `lib/models.js`, `public/sw.js`, `public/js/watchlist.js`, `public/index.html` (AI kartı + `display=optional`), diğer 8 HTML sayfası (`display=optional`), `test/smoke.mjs`. `data/` altındaki kullanıcı verileri bu düzeltme turunda değiştirilmedi; commit atılmadı.

**Kalan not:** F5'teki oy veren kaydı bellek içidir; sunucu yeniden başlarsa aynı IP'nin önceki oy eşlemesi sıfırlanır (oy sayımları diskte korunur). Kalıcı oy bütünlüğü için bu kaydın imzalı çerez + kalıcı depolama ile desteklenmesi önerilir. `/api/models` yanıtının 734 KB JSON üretimi hâlâ CPU maliyetlidir; ileride yanıt önbelleği veya sayfalama düşünülebilir.

---

## 14. Token Harbor Yedek AI Sağlayıcısı (26 Aralık 2026)

OpenRouter'a ek olarak **Token Harbor** (`https://tokenharbor.ai`, OpenAI uyumlu `/v1/chat/completions`) yedek sağlayıcısı eklendi. Sağlayıcı sırası: **OpenRouter → Token Harbor**. OpenRouter anahtarı yoksa veya istek 401/403, 429, 5xx, ağ hatası, zaman aşımı, boş/geçersiz yanıt verirse aynı istek otomatik olarak Token Harbor modelleriyle yeniden denenir.

- **Kapsam:** Doğal dil araması (`/api/ai/parse`), telefon yorumu (`/api/ai/explain`), sohbet (`/api/ai/chat`) ve akışlı sohbet (`/api/ai/chat/stream`) — tümü aynı sağlayıcı zincirini kullanıyor. Akışta OpenRouter yarım yanıt verdikten sonra hata verirse `reset` olayı yayınlanıp Token Harbor yanıtı baştan akıtılıyor.
- **Yapılandırma:** `.env` içine `TOKENHARBOR_API_KEY` eklendi (`.env` gitignored; anahtar repoya yazılmadı). Varsayılan Token Harbor modelleri ücretsiz ve araç çağrısı destekli: `deepseek-v4.1-flash:free`, `deepseek-v4-flash:free`, `mimo-v2.6-flash:free`, `mimo-v2.5:free`. `TOKENHARBOR_MODELS`, `TOKENHARBOR_MODEL`, `TOKENHARBOR_BASE_URL`, `TOKENHARBOR_API_URL` ile özelleştirilebilir; `OPENROUTER_API_URL` da eklendi. `.env.example` ve README güncellendi.
- **Süre bütçesi:** Toplam süre içinde birincil sağlayıcıya ayrılan süre, yedek sağlayıcıya en az ~8 sn kalacak şekilde sınırlandırıldı; böylece OpenRouter zaman aşımına uğrasa bile Token Harbor denenir.
- **Gözlem:** `/api/ai/status` artık `provider`, `providers`, `fallbackProviders` ve `fallback` alanlarını döndürüyor; `ai-usage.json` içinde Token Harbor kullanımı `tokenharbor/<model>` anahtarıyla ayrı kaydediliyor.

### 14.1 Test sonuçları

- `npm test`: **101 / 101 geçti** (Token Harbor durum/yapılandırma, dört özellikte yedek geçiş ve akışta `reset` sonrası yedek testleri eklendi).
- **Canlı yedek testi (geçersiz OpenRouter anahtarı + gerçek Token Harbor anahtarı):**
  - `POST /api/ai/parse` → 200, **2,6 sn**, `provider:"tokenharbor"`, `model:"deepseek-v4.1-flash:free"`, max 30000 doğru.
  - `POST /api/ai/explain` → 200, **2,6 sn**, `provider:"tokenharbor"`, özet üretildi.
  - `POST /api/ai/chat` → 200, **1,3 sn**, `provider:"tokenharbor"`; araç gerektiren soruda `toolsUsed:["search_phones","get_phone_detail"]` ve doğru fiyat yanıtı (**6,5 sn**).
  - `POST /api/ai/chat/stream` → 200 NDJSON, 17 olay, `done.result.provider:"tokenharbor"`, yanıt akışı tamamlandı.
- **Canlı normal test (gerçek OpenRouter + Token Harbor yapılandırması):** `POST /api/ai/parse` → 200, **6,5 sn**, `provider:"openrouter"` (OpenRouter sağlıklıyken birincil kullanılmaya devam ediyor).
- **Tarayıcı (Chrome DevTools, `localhost:3000`):**
  - `/asistan.html`: durum etiketi "Ücretsiz modeller · yedekli · canlı akış"; sohbet isteği `/api/ai/chat/stream` 200 NDJSON ile tamamlandı, yanıt baloncuğu geldi, konsol temiz.
  - `/`: "Yapay zekâ ile ara" alanına "30 bin TL altı kamerası iyi Samsung telefon" yazılıp gönderildi; önizleme "30.000 ₺ altında, kamerası iyi Samsung telefonlar" + Kamera %70 / Fiyat-performans %30 çipleriyle geldi, konsol temiz.

---

## 15. Keşif Alt Yaş Sınırı 2019 ve Eski Modellerin Taranması (26 Aralık 2026)

Keşif aşamasının alt yaş sınırı **2023 → 2019** olarak güncellendi; böylece 2019–2022 arasındaki ucuz modeller de taranabiliyor.

- **`lib/config.js`:** `MIN_YEAR = 2019`. Marka başına aday sınırı `MAX_PER_BRAND = 60 → 120` yapıldı; aksi hâlde Samsung, Infinix, Tecno gibi 60'tan fazla yeni modeli olan markalarda 2019–2022 modelleri aday havuzuna hiç girmiyordu.
- **`lib/pipeline.js`:** Fiyat ipucu olmayan 2019–2022 modelleri, aynı gruptaki daha yeni ipucusuz modellerden önce taranacak şekilde sıralandı (`legacyRank`). Böylece düşük bütçeli aramalarda eski/ucuz adaylar ilk 70 canlı tarama içinde yer alıyor.
- **Dokümantasyon:** `README.md` keşif adımı 2019 ve 120 aday olarak güncellendi. `test/smoke.mjs` bu ayarları ve öncelik sırasını doğrulayan testle genişletildi.
- **Menü taşması düzeltmesi:** Web fontu yüklendiğinde 10 sekmeli masaüstü başlık 1440 px'te 37 px taşıyordu. Header genişliği/gap ve sekme iç boşlukları sıkılaştırıldı, mobil menü kırılımı `1320 px`'e çekildi (`public/styles.css`, `public/menu.js`), service worker sürümü `v15` yapıldı.

### 15.1 Test sonuçları

- `npm test`: **102 / 102 geçti.**
- **Canlı API:** `GET /api/recommend?brands=samsung&max=8000&live=1&batch=1` → 200; `candidates.total: 115` (önceden 60), `byBrand: [{ slug: "samsung", count: 115 }]`; ilk canlı tarama 2019–2022 önceliğiyle **2022 Samsung Galaxy M04** üzerinde çalıştı (0,7 sn, 1 canlı sorgu; Akakçe'de bu model için teklif dönmediğinden uygun sonuç 0).
- **Tarayıcı (Chrome DevTools, `localhost:3000`):**
  - `/sonuclar.html?brands=samsung&max=8000&live=1&batch=1`: "0 uygun model · 115 aday tarandı · 1 canlı sorgu · 0,7 sn" özeti görüntülendi, yatay taşma yok, konsol temiz.
  - Header kontrolü: 1440, 1401, 1400, 1321 px masaüstü ve 1320, 1180, 390 px mobil genişliklerde `scrollWidth == innerWidth`, header taşması yok; 390 px'te menü düğmesi açılıyor, Asistan görünür ve `/asistan.html`'e bağlantı veriyor.
- Sunucu yeni kodla `http://localhost:3000` adresinde çalışıyor (PID `16422`).

---

## 16. Yedi Aşamalı İyileştirme Paketi (26–27 Aralık 2026)

Ekran görüntüsündeki 7 aşamanın tamamı uygulandı; tüm değişiklikler commit edilmeden çalışma kopyasında bırakıldı.

### 16.1 Aşama 1 — 2019–2022 ucuz model sonuçları

- **Esnek Akakçe eşleştirmesi:** `lib/akakce.js > lookupPrice` artık ilk sorgu sonuç döndürse bile eşleşme bulunamazsa alternatif sorgu biçimlerini denemeye devam eder (`maxQueries` 2 → 3). Samsung için “Galaxy” önekini atlayan, Xiaomi alt markalarında bağlantı ekini düşüren ek sorgular `priceQueries` içine eklendi.
- **Arka plan fiyat doldurucu:** Yeni `lib/legacy-warmer.js`, fiyat ipucu olmayan/süresi dolmuş 2019–2022 modellerini marka bazlı dönüşümlü sırayla planlar ve sunucu açılışında + 15 dakikada bir nazikçe doldurur (Akakçe/GSMArena beklemedeyse çalışmaz, `LEGACY_WARMER_DISABLED=1` ile kapanır, tur başına `LEGACY_WARM_LIMIT` (varsayılan 12) model). Durum `/api/health > legacyPriceWarm` alanında.
- **Şeffaf raporlama:** Tarama özeti ve boş sonuç ekranı `noPrice`, `outOfBudget`, `belowBudget`, `noSpecs`, `errors`, `skipped` sayılarını içerir; sonuç alt başlığı ve “Daha fazla model tara” metni bu sayıları gösterir.
- **Otomatik bütçe önerisi:** Uygun model çıkmazsa taranan en ucuz bütçe-dışı modele göre önerilen üst sınır (`budgetSuggestion`) üretilir ve boş sonuç ekranındaki düğme tek tıkla yeni bütçeyle aramayı başlatır. Hızlı modda sonuç yoksa **daha geniş mod önerisi** (`modeSuggestion`) gösterilir.

### 16.2 Aşama 2 — Kullanıcı seçmeli tarama modları

- `lib/config.js` içine `SCAN_MODES` (hizli/dengeli/geniş), `normalizeScanMode` ve `resolveScanPlan` eklendi: mod + seçilen marka sayısına göre canlı model limiti ve dalga boyu otomatik hesaplanır (`MAX_LIVE_ENRICH` üst sınır korunur).
- `lib/pipeline.js` `parseCriteria` artık `mode` ve `allBrands` parametrelerini okur; oturum/özet `mode`, `modeLabel`, `plan`, `liveLimit`, `skippedModels` alanlarını taşır. Marka seçilmemişse `allBrands=1` 35 markanın tamamını tarar.
- Formda (index.html) **“Tarama genişliği”** adımı (3 kart) ve **“Popüler olmayan markaları da tara”** anahtarı; sonuç sayfasında kriter çubuğunda Hızlı/Dengeli/Geniş geçiş düğmeleri. `navigation.js`, `home.js`, `state.js`, `scan.js` ve CSS güncellendi; tarama ekranı aday bildiriminde modu ve canlı limiti yazıyor.

### 16.3 Aşama 3 — AI kalitesi ve güvenilirlik

- **Devre kesici:** `lib/ai.js` sağlayıcı başına hata sayacı tutar; `AI_CIRCUIT_FAILURES` (varsayılan 3) hatadan sonra sağlayıcı `AI_CIRCUIT_COOLDOWN_MS` (60 sn) boyunca “open” olur, yarım açık tek deneme yapılır. Sağlık `getAiProviderHealth()` ile `/api/ai/status` ve `/api/health`'te.
- **Geri bildirim:** `POST /api/ai/feedback` anonim 👍/👎 sayaçlarını `data/ai-feedback.json`'a yazar (model/sağlayıcı kırılımı + isteğe bağlı kısa not, en fazla 100 kayıt). Asistan her yanıtın altında 👍/👎 düğmeleri gösterir.
- **Kullanım/kalite paneli:** `GET /api/ai/usage` son 7 günün istek/token/başarı oranını (başarısız denemeler dahil) ve model kırılımını döner; asistan sayfasındaki panel bunları + geri bildirim sayaçlarını + açık devre uyarılarını gösterir.
- **Yapılandırılmış yedek günlüğü:** `logAiEvent` tek satır JSON (provider_fallback, circuit_open, all_circuits_open) yazar; gizli bilgi taşımaz.
- `resetAiState` devre durumunu da temizler; Türkçe kalite testleri (`test/smoke.mjs`) devre kesiciyi sahte ağla, geri bildirim/kullanım özetini geçici dosyalarla sınar.

### 16.4 Aşama 4 — İzleme listesi: hedef fiyat ve bildirimler

- İzleme kayıtlarına `targetPrice` alanı eklendi (`normalizeWatchItem` doğrular; `updateWatchlistItem` günceller/temizler).
- İzleme sayfasında her kartta **hedef fiyat** girişi; fiyat hedefe inince “Hedef fiyata ulaştı” rozeti + tarayıcı bildirimi (Notification API, yoksa PWA service worker `showNotification`; `notificationclick` ilgili sayfayı açar). Fiyat düştüğünde “fiyatı düştü” bildirimi; aynı fiyat için tekrar bildirim `localStorage` dedupe ile engellenir.
- Fiyat geçmişi özetine **30 günlük pencere** eklendi (`lib/price-history.js`): `low30Price`, `high30Price`, `low30d`, `is30DayLow`, `change30`, `change30Pct`, `windowDays`. Telefon SSR sayfası, detay modalı ve izleme kartları “Son 30 günün en düşük fiyatı” rozetini ve 30 günlük değişimi gösterir.
- Toplu güncelleme ilerlemesi: araç çubuğunda ilerleme çubuğu + “x/y · tamam/hata” metni, kart düğmeleri tek tek güncelleniyor durumuna geçer.

### 16.5 Aşama 5 — Performans

- `/api/models` sayfalandırma (`limit`/`offset`, `total`, `hasMore`, `nextOffset`), ETag + `If-None-Match` 304 ve kısa bellek içi yanıt önbelleği (`MODELS_PAGE_SIZE` 60, `MODELS_HTTP_CACHE_MS` 15 sn, `Cache-Control: public, max-age=15, stale-while-revalidate=30`). Normal GET artık otomatik global tazeleme başlatmaz; kontrollü yenileme `POST /api/models/refresh` (marka bazlı) veya `?refresh=1&brand=` ile.
- `lib/models.js > startLiveRefresh` marka bazlı ilerleme durumunu tutar (`getLiveStatus().progress`: hedefler, tamamlanan, güncellenen/başarısız markalar, marka başına durum).
- Görseller: modeller detay/modal görsellerine `loading="lazy" decoding="async"` eklendi; mevcut `imgHtml`, izleme, tarama akışı zaten lazy/async.
- Sıcak bellek: `lib/store.js` telefon kayıt önbelleği LRU'ya çevrildi (2500 kayıt, erişim sırası, tahliye sayacı); `getHotCacheStatus()` isabet oranıyla `/api/health`'te.

### 16.6 Aşama 6 — Sürdürülebilirlik

- **SW sürümü otomatik:** Sunucu `/sw.js` yanıtındaki `VERSION` değerini çekirdek varlıkların (sw.js dâhil) **sha256 içerik hash'inden** (`v-<12 hex>`) üretir; elle sürüm güncelleme bitti. `CORE_ASSETS` listesine `/js/watchlist-page.js` ve `/fonts.css` eklendi; `notificationclick` işleyicisi eklendi.
- **E2E testleri:** `test/e2e.mjs` gerçek Chromium'u CDP ile sürer; 5 sayfa × 390 px/1280 px gezinti, `#finder-form`/`#criteria-chips`/`#ai-chat-form`/`#model-grid`/`#watch-grid` kontrolü, yatay taşma ve tarayıcı konsolu hatası denetimi. `npm run test:e2e`.
- **Sahte ağ bütünleme testleri:** `test/integration.mjs` dış ağ isteklerini kesip gerçek sunucuyu kısa ömürlü portta başlatır; health, models sayfalama/ETag/304, sw sürümü, fonts.css + woff2, CSP, feedback/usage uçları, `/api/models/refresh` doğrulaması ve sahte ağ üzerinden AI parse sınar. `npm run test:integration`.
- **Dizin stratejisi:** `lib/config.js > CACHE_DIR` (varsayılan `./.runtime`, `CACHE_DIR` ile özelleştirilebilir) katalog verisinden ayrı çalışma önbelleği köküdür; `.gitignore` kapsamında. Mevcut `data/` verileri korundu.

### 16.7 Aşama 7 — Güvenlik ve bağımlılıklar

- **Kendi fontlarımız:** Plus Jakarta Sans + Public Sans woff2 dosyaları `public/fonts/` altına indirildi (ağırlık başına aynı değişken font dosyası; 4 dosyaya indirgendi), `public/fonts.css` `@font-face` kurallarını içerir. Tüm 9 statik sayfa ve SSR telefon şablonu Google Fonts bağlantılarını kaldırıp `href="/fonts.css"` kullanır.
- **CSP sıkılaştırma:** `style-src 'self'`, `style-src-elem 'self'`, `style-src-attr 'unsafe-inline'`, `font-src 'self' data:` — Google Fonts dış kaynağı ve satır içi `<style>` izni kalktı; JS ile üretilen `style` öznitelikleri ayrı yönergeyle çalışmaya devam eder.
- **Yapılandırma doğrulama + genişletilmiş health:** `lib/config.js > validateConfig` port/host/live-limit/AI süreleri/SITE_URL/CACHE_DIR değerlerini denetler, sorunları raporlar; `/api/health` `config`, `catalog`, `hotCache`, `legacyPriceWarm`, `ai.providerHealth` alanlarını ekledi.
- **Yapılandırılmış AI günlükleri:** sağlayıcı yedeği/devre olayları JSON satırlarını yazdırır (bkz. 16.3).

### 16.8 Test sonuçları

- `npm test`: **115 / 115 geçti** (yeni: tarama modu planı, kriter mode/allBrands, şeffaf özet kaynak kontrolleri, warmer plan/durum, yapılandırma doğrulama, devre kesici sahte ağ testi, geri bildirim + kullanım özeti, logAiEvent, hedef fiyat, 30 günlük fiyat penceresi, models sayfalama/ETag kaynak kontrolü, içerik hash SW sürümü, LRU önbellek durumu; güncellenen: CSP/font beklentileri, `display=optional` yerine `/fonts.css`).
- `npm run test:integration`: **8 / 8 geçti** (health, models ETag/304 + sayfalama, sw sürüm `v-<hash>`, fonts.css/woff2, CSP, feedback/usage, models/refresh, sahte ağ AI parse).
- `npm run test:e2e`: **11 / 11 geçti** (5 sayfa × mobil/masaüstü + konsol temizliği; ilk turda yakalanan `fmtNum` import eksikliği düzeltildi).
- `git diff --check`: temiz.
- Sunucu yeni kodla `http://localhost:3000` üzerinde yeniden başlatıldı; Chrome DevTools ile 390 px ve masaüstünde ana sayfa/sonuç/asistan/izleme gezintisi, taşma ve konsol kontrolleri tekrar doğrulandı.
- **Kapsamlı GUI turu (27 Aralık):** Tüm sayfalar 390 px mobil ve 1280/1440 px masaüstünde gezildi; ana sayfa formu, AI ön ayarı, canlı tarama, “Daha fazla model tara”, Dengeli moda geçiş, boş sonuç bütçe önerisi ve tek tıkla genişletme, model arama/sayfalama/yıl filtresi/detay modalı, anket kategori filtresi, marka arama/hikâye açma, katlanabilir formu, efsane ve sözlük filtreleri, asistan yanıtı + 👍 geri bildirimi, izleme hedef fiyatı/30 gün rozetleri/toplu güncelleme/bildirim izni, telefon sayfası canlı güncelleme ve paylaşım doğrulandı; yatay taşma ve yeni konsol hatası görülmedi. Turda bulunan iki hata düzeltildi: `tl()` zaten `₺` döndürdüğü için bütçe önerisi ve izleme bildirimlerinde oluşan çift `₺` (`public/js/render.js`, `public/js/watchlist-page.js`) ve hedef fiyatı boş olan izleme kartında girişin `0` görünmesi (`hasTarget` kontrolü).
