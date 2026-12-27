# En İyi Tel · İnternetten canlı veriyle telefon öneri sitesi

Bütçeni, markanı ve ihtiyaçlarını söyle; site **GSMArena**'dan güncel telefon modellerini ve teknik özelliklerini, **Akakçe**'den ise canlı Türkiye fiyatlarını çeker. Adayları 12 kritere göre puanlayıp sana en uygun telefonu gerekçeleriyle birlikte önerir.

Bağımlılık yoktur: yalnızca Node.js (20+) gerekir. Tek komutla çalışır.

## Hızlı başlangıç

```bash
npm start            # http://localhost:3000
# veya
PORT=8080 node server.js
```

Sunucu açılışta yerel ve ağ adreslerini yazar (aynı Wi-Fi'daki telefondan da açabilirsin). Ortam değişkenleri kökteki `.env` dosyasından otomatik okunur (mevcut kabuk değişkenlerini ezmez); tüm değişkenlerin örnekleri `.env.example` içindedir.

### Yapay zekâ (isteğe bağlı, OpenRouter + Token Harbor yedeği)

Doğal dil araması, sonuç yorumları ve sohbet asistanı öncelikle **OpenRouter** üzerinden ücretsiz modellerle çalışır. OpenRouter anahtarı yoksa veya istekler hata/zaman aşımı/429/401 alırsa aynı AI özellikleri otomatik olarak **Token Harbor** sağlayıcısına (OpenAI uyumlu `/v1/chat/completions`) düşer. Anahtarlar yalnızca sunucuda kalır; tarayıcıya hiçbir zaman gönderilmez.

```bash
cp .env.example .env
# .env içine OPENROUTER_API_KEY=... ve yedek için TOKENHARBOR_API_KEY=... yaz
```

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `OPENROUTER_API_KEY` | — | OpenRouter API anahtarı (`.env` içinde tutulur, repoya eklenmez) |
| `OPENROUTER_KEY` | — | Alternatif/yedek anahtar adı; `OPENROUTER_API_KEY` yoksa okunur |
| `OPENROUTER_MODELS` | 5 ücretsiz model | Virgülle ayrılmış model listesi; 429/hatalı yanıtta sıradaki denenir |
| `OPENROUTER_MODEL` | — | `OPENROUTER_MODELS` boşsa kullanılacak tek model |
| `OPENROUTER_SITE_URL` | `http://localhost:3000` | OpenRouter istek başlığında kullanılan site adresi |
| `OPENROUTER_API_URL` | OpenRouter uç noktası | İsteğe bağlı özel OpenRouter chat/completions adresi |
| `TOKENHARBOR_API_KEY` | — | Token Harbor yedek API anahtarı (`.env` içinde tutulur, repoya eklenmez) |
| `TOKENHARBOR_KEY` | — | Alternatif/yedek anahtar adı; `TOKENHARBOR_API_KEY` yoksa okunur |
| `TOKENHARBOR_MODELS` | 4 ücretsiz model | Virgülle ayrılmış Token Harbor model listesi; sırayla denenir |
| `TOKENHARBOR_MODEL` | — | `TOKENHARBOR_MODELS` boşsa kullanılacak tek model |
| `TOKENHARBOR_BASE_URL` | `https://tokenharbor.ai` | Token Harbor taban adresi (`/v1/chat/completions` eklenir) |
| `AI_ENABLED` | `1` | `0` yapınca AI uçları ve arayüzü kapanır; site normal çalışır |
| `AI_REQUEST_TIMEOUT_MS` | `18000` | Tek AI isteği zaman aşımı (ms) |
| `AI_TOTAL_TIMEOUT_MS` | `26000` | Toplam AI akışı zaman aşımı (ms) |
| `AI_RETRY_DELAY_MS` | `350` | Model/429 yedeğine geçmeden önce bekleme (ms) |
| `AI_PARSE_CACHE_MINUTES` | `10` | Doğal dil araması önbelleği (dakika) |
| `AI_EXPLAIN_CACHE_HOURS` | `24` | Telefon yorumu önbelleği (saat) |
| `AI_RATE_LIMIT_PER_10MIN` | `30` | IP başına 10 dakikada AI isteği sınırı |
| `AI_USAGE_DISABLED` | — | `1` yapınca kullanım sayacı dosyaya yazılmaz |
| `AI_USAGE_FILE` | `DATA_DIR/ai-usage.json` | Günlük istek/token/başarı-failure sayacı yolu (boş bırakılırsa `DATA_DIR` altına yazılır; `.gitignore` ile repodan uzak tutulur) |
| `AI_FEEDBACK_FILE` | `DATA_DIR/ai-feedback.json` | 👍/👎 yanıt geri bildirim sayaçlarının yolu (repodan uzak tutulur) |
| `AI_CIRCUIT_FAILURES` | `3` | Bir sağlayıcı art arda bu kadar istek başarısız olursa devre kesici açılır ve sıradaki sağlayıcıya geçilir |
| `AI_CIRCUIT_COOLDOWN_MS` | `60000` | Açılan devrenin yarım açık deneme öncesi bekleme süresi (ms) |
| `PORT` | `3000` | HTTP portu (Render `PORT` değişkenini kendisi verir) |
| `HOST` | `0.0.0.0` | Sunucunun dinleyeceği adres |
| `SITE_URL` | istekteki Host | Kanonik site adresi (ör. `https://eniyitel.example`); telefon sayfalarının canonical, Open Graph, paylaşım ve sitemap bağlantılarında kullanılır. Boşsa istekteki `Host` başlığından (yalnızca `TRUST_PROXY=1` ise `X-Forwarded-Host/Proto` başlıklarından) türetilir |
| `TRUST_PROXY` | `0` | `1` yapınca ters vekil (Render/Nginx) arkasında `X-Forwarded-For/Proto/Host` başlıklarına güvenilir. Doğrudan dışa açık sunucularda `0` bırakılmalı; aksi hâlde istemci IP'si ve adres başlıkları taklit edilebilir |
| `API_RATE_LIMIT_PER_MIN` | `120` | IP başına dakikada genel API isteği sınırı (bellek içi) |
| `HEAVY_RATE_LIMIT_PER_10MIN` | `60` | IP başına 10 dakikada canlı arama, telefon detayı ve zorunlu model yenileme isteği sınırı |
| `WRITE_RATE_LIMIT_PER_MIN` | `30` | IP başına dakikada oy ve tarama durdurma gibi yazma isteği sınırı |
| `DATA_DIR` | `./data` | Liste/telefon önbelleği ve çalışma zamanı verilerinin kök klasörü |
| `GSM_MIN_INTERVAL` | `700` | GSMArena istekleri arası en az aralık (ms) |
| `GSM_RETRIES` | `2` | GSMArena istek deneme sayısı |
| `AKAKCE_MIN_INTERVAL` | `280` | Akakçe istekleri arası en az aralık (ms) |
| `READER_MIN_INTERVAL` | `3200` | `r.jina.ai` okuyucu istekleri arası en az aralık (ms) |
| `MAX_LIVE_ENRICH` | `70` | Tek aramada canlı zenginleştirilecek en fazla model (tarama modu planının üst sınırı) |
| `LIVE_BATCH_SIZE` | `15` | İstek `batch` parametresi verilmezse kullanılan dalga boyu; mod planı buna göre otomatik ayarlanır |
| `MODELS_PAGE_SIZE` | `60` | `/api/models` varsayılan sayfa boyutu (`limit` parametresiyle değiştirilir) |
| `MODELS_HTTP_CACHE_MS` | `15000` | `/api/models` yanıtlarının bellek içi önbellek süresi + `Cache-Control: max-age` |
| `CACHE_DIR` | `./.runtime` | Geçici/çalışma zamanı önbellek klasörü (katalog `DATA_DIR`'den ayrı tutulur) |
| `LEGACY_WARMER_DISABLED` | — | `1` yapınca 2019–2022 fiyat doldurucu arka plan işi çalışmaz |
| `LEGACY_WARM_LIMIT` | `12` | Arka plan fiyat doldurucunun tur başına deneyeceği model sayısı |

Anahtar yoksa veya tüm modeller yanıt veremezse arayüz anlaşılır bir Türkçe mesaj gösterir ve normal arama formu kullanılmaya devam eder. AI hiçbir zaman puanlama sonuçlarını değiştirmez; yalnızca mevcut puanları ve kaynak verileri yorumlar.

Katalog kayıtları (`data/` klasörü) depoya dâhil olarak gelir; ancak bunlar kaynak değil, hız/yedek katmanıdır. Her aramada:
- marka listeleri açılışta ve 10 dakikada bir GSMArena'dan internetten tazelenir; süresi dolmuş liste arama sırasında canlı çekilir,
- taranan modellerin fiyatları `force` ile her aramada Akakçe'den internetten çekilir; taze bir fiyat kaydı doğrudan sonuç olarak dönmez,
- taranan modellerin eksik veya 14 günden eski teknik özellikleri GSMArena'dan (doğrudan ya da `r.jina.ai` okuyucu yedeğiyle) canlı çekilir; taze teknik özellikler hızlı skorlama için kullanılır,
- JSON kayıtları ağ/rate-limit hatasında yedek olarak kullanılır. Canlı tarama daha yavaş sürebilir; taranacak model sayısı seçilen **tarama modu** ile sınırlanır.
- Arama formunda **Tarama genişliği** seçilebilir: **Hızlı / Dengeli (önerilen) / Geniş**. Seçilen mod ve taranan marka sayısına göre canlı model limiti ve dalga boyu otomatik hesaplanır (`lib/config.js > resolveScanPlan`); sonuç sayfasındaki mod düğmeleriyle aynı kriterlerle yeniden taramak mümkündür. **“Popüler olmayan markaları da tara”** anahtarı işaretlenirse marka seçimi yapılmamışsa 35 markanın tamamı taranır.
- 2019–2022 modelleri (fiyat ipucu olmayanlar öncelikli) dönüşümlü sırayla taranır; hiç fiyatı olmayan eski modellerin ipuçları sunucu açılışında ve 15 dakikada bir **arka plan fiyat doldurucu** ile nazikçe doldurulur (Akakçe/GSMArena beklemedeyse çalışmaz, `/api/health > legacyPriceWarm` durumunu bildirir).
- Arama **dalgalar hâlinde** ilerler: ilk dalga modun planladığı kadar modeli canlı tarar ve sonuçları hemen gösterir; kalan modeller sonuç ekranındaki **“Daha fazla model tara”** düğmesiyle aynı oturumdan sürdürülür. Tarama sırasında **“Taramayı Durdur”** o ana kadar bulunan sonuçları koruyarak dalgayı güvenle sonlandırır. Adaylar markalar arasında dönüşümlü sırayla taranır; bütçeye uygun fiyat ipucu olan modeller öne alınır.
- Tarama şeffaftır: özet ve boş sonuç ekranı kaç modelin canlı tarandığını, kaçında Akakçe'de fiyat bulunamadığını, kaçının bütçe dışı/hata verdiğini ve kaç adayın sınır dışında kaldığını sayıyla bildirir. Uygun model çıkmadıysa **bütçe önerisi** (ör. “en ucuz taranan model 27.400 ₺; üst sınırı 28.000 ₺ yap”) ve hızlı modda **daha geniş mod önerisi** tek düğmeyle uygulanabilir.
- Aynı marka/model için eşzamanlı istekler **single-flight** (`lib/singleflight.js`) ile tekilleştirilir; aynı anda gelen birden çok arama/istek upstream'e tek istek gider ve sonucu paylaşır. Sonuç sayfasındaki **Kaynak durumu** şeridi ve `/api/health` yanıtı GSMArena/Akakçe devre kesici durumunu ve uçuştaki istek sayılarını gösterir.

**Paylaşılabilir telefon sayfaları:** Her model için okunabilir ve kalıcı bir adres vardır: `/telefon/{slug}-{id}` (ör. `/telefon/apple-iphone-18-pro-14934`). Bu sayfalar sunucu tarafında önbellekteki fiyat ve teknik özelliklerden üretilir; arama motorları ve paylaşımlar için canonical, Open Graph/Twitter kartları, `Product` + `BreadcrumbList` JSON-LD, Türkçe özellik tablosu, fiyat teklifleri, benzer modeller ve **Paylaş** (Web Share / panoya kopyala) düğmesi içerir. Eski veya yalnızca kimlikli adresler (`/telefon/14934`) kanonik adrese 301 ile yönlendirilir. Sonuç kartları, detay modalları ve model kartları bu sayfalara bağlantı verir. `/robots.txt` ve `/sitemap.xml` dinamik üretilir; sayfalar yalnızca önbelleği okur, her ziyarette GSMArena/Akakçe'ye canlı istek atmaz. Sayfadaki **Fiyatı Güncelle** düğmesi kullanıcı isterse `/api/phone/:id` üzerinden canlı güncelleme yapar; **Asistana Sor** düğmesi telefonu bağlam olarak `/modeller.html?phone={id}#asistan` sohbetine taşır.

**Fiyat geçmişi ve izleme listesi:** Canlı fiyat her çekildiğinde telefon kaydına tarih damgalı bir fiyat gözlemi eklenir (`priceHistory`; aynı fiyat 24 saat içinde tekilleştirilir, günlük süreklilik ve değişimler nokta açar, en fazla 180 kayıt tutulur). Telefon sayfası ve detay modalı güncel/en düşük/en yüksek/ortalama fiyat özeti, ilk kayda göre değişim, **son 30 günün en düşüğü ve 30 günlük değişim** rozetleri, SVG çizgi grafiği ve son kayıtların tablosunu gösterir. Beğendiğin telefonları telefon sayfası, model kartları, arama sonuçları ve detay modalındaki **İzlemeye Ekle** düğmesiyle `/izleme.html` sayfasındaki listeye ekleyebilirsin; liste hesap gerektirmeden tarayıcının `localStorage` alanında (en fazla 50 telefon) saklanır. İzleme sayfası önbellekteki özetleri `/api/phones?ids=...` ile gösterir; **Fiyatı Güncelle** veya **Tüm Fiyatları Güncelle** dediğinde `/api/phone/:id` üzerinden canlı fiyat ve geçmiş çekilir (ilerleme çubuğuyla). Her izlenen telefona **hedef fiyat** girilebilir: fiyat hedefe inince veya düştüğünde tarayıcı bildirimi (Notification API / PWA service worker) gönderilir; bildirim izni araç çubuğundaki **Fiyat bildirimlerini aç** düğmesiyle verilir.

**Modeller sayfası canlı veri:** `/modeller` açıldığında ve sunucu çalışırken 10 dakikada bir, marka listeleri arka planda internetten (GSMArena doğrudan ya da `r.jina.ai` okuyucu yedeğiyle) tazelenir; yeni modeller ve yeniden adlandırılan modeller (ör. `Fold Wide` → `Galaxy Z Fold8`) eski adlarıyla da aranabilir. Sayfadaki **“Canlı yenile”** düğmesi beklemeden tazeler; durum göstergesi güncelleme sırasında “Canlı GSMArena verileri güncelleniyor…” yazar. Model detayı açıldığında fiyat Akakçe'den, teknik özellikler GSMArena'dan her seferinde canlı çekilir; ağ hatasında son kayıt yedek kalır.

**PWA, çevrimdışı destek ve tema:** Site ana ekrana kurulabilen bir PWA'dır: `/manifest.webmanifest` (192/512 px + maskable ikonlar, kısayollar) ve Apple dokunma ikonu tüm sayfalarda bağlantılıdır. `/sw.js` service worker'ı uygulama kabuğunu (`/`, tüm statik sayfalar, CSS/JS modülleri, fontlar ve ikonlar) sürümlü bir önbelleğe alır; sürüm numarası elle güncellenmez, sunucu her istekte çekirdek varlıkların **içerik hash'inden** (`v-<hash>`) türetir, böylece dosya değişince önbellek kendiliğinden yenilenir. Sayfa gezintilerinde ağ öncelikli çalışır, ağ yoksa önbellekteki sayfayı veya `/offline.html` yedeğini gösterir. Statik dosyalar önbellek öncelikli + arka planda tazelenir; `/api/*`, `/sw.js` ve GET dışı istekler asla önbelleğe alınmaz. Service worker fiyat bildirimi tıklamalarını ilgili sayfaya yönlendirir. Tema tercihi (Sistem / Açık / Koyu) `localStorage` içinde `eniyitel-theme` anahtarıyla saklanır; `theme-init.js` CSS'ten önce çalışıp CSS değişkenlerini uygulayarak açılışta tema titremesini önler, sistem tercihi değişince otomatik güncellenir ve `<meta name="theme-color">` ile eşleşir. Tüm sayfalarda klavye kullanıcıları için **İçeriğe geç** bağlantısı, görünür odak halkaları, modal açıldığında odak tuzağı/ilk odak/Escape ile kapatma/odak geri verme ve `prefers-reduced-motion` desteği bulunur. Plus Jakarta Sans ve Public Sans fontları Google Fonts'tan değil `public/fonts/` altında kendi sunucumuzdan (`/fonts.css`) yüklenir; CSP'de dış font kaynakları ve `<style>` için `unsafe-inline` yoktur (yalnızca JS ile üretilen `style` öznitelikleri `style-src-attr` ile izinlidir).

### Render dağıtımı ve kalıcı veri

- Render Web Service için başlangıç komutu `npm start`, sağlık kontrolü `/api/health` yoludur; `PORT` ve `HOST` ortam değişkenleriyle dinler. Gizli değerleri Render ortam değişkenlerine ekle; `.env` dosyasını repoya koyma. Render bir ters vekil arkasında çalıştırdığı için `TRUST_PROXY=1` ve kendi adresin için `SITE_URL=https://...` ayarla.
- Render'ın yerel dosya sistemi kalıcı değildir. `data/lists/` ve `data/phones/` önbelleği gerektiğinde yeniden doldurulabilir; ancak anket oyları (`DATA_DIR/polls.json`) ve AI kullanım sayacı (`AI_USAGE_FILE` veya `DATA_DIR/ai-usage.json`) çalışma zamanı verisidir ve deploy/restart'ta kaybolur.
- Kalıcılık için Render'da Persistent Disk bağlayıp `DATA_DIR=/var/data` (bağlama noktan) ver; `AI_USAGE_FILE` boş bırakıldığında kullanım sayacı da otomatik olarak `DATA_DIR` altında tutulur. Böylece önbellek, oylar ve kullanım sayacı aynı kalıcı diskte kalır.
- Tüm JSON çalışma zamanı yazımları `lib/json-store.js` üzerinden gider: aynı dosyaya yazımlar sıraya alınır, önce aynı klasörde geçici dosyaya yazılıp `fsync` edilir, sonra `rename` ile hedefin yerine konur; hata hâlinde geçici dosya silinir ve hedef bozulmaz. Telefon kayıtları diske yazılmadan önce `validatePhoneEntry` ile doğrulanır (boş/dizisiz/kimliksiz/isimsiz kayıt reddedilir).
- Sunucu `SIGTERM`/`SIGINT` aldığında yeni bağlantıları kapatır, bekleyen JSON yazımlarını ve AI kullanım kaydını boşaltıp öyle çıkar (en fazla 5 saniye bekleme). Süreç zorla sonlandırılsa bile atomik yazım sayesinde yarım dosya oluşmaz.
- Dosya tabanlı depolama ve bellek içi hız sınırları tek instance içindir; birden çok Render instance'ı aynı diski veya hız sınırı sayaçlarını paylaşmaz. Ölçek gerekirse `lib/store.js` / `lib/polls.js` sınırından harici bir depolamaya (ör. yönetilen DB/Redis) geçilmelidir.
- Sunucu açılışta ve her 10 dakikada bir GSMArena listelerini arka planda tazeler. Render'ın paylaşılan çıkış IP'si 429/403 alırsa nazik istemci bekleme/devre kesici ve `r.jina.ai` yedeği devreye girer; site önbellekteki (bayat olsa bile) kayıtlarla çalışmaya devam eder. Soğuk başlangıçta önbellek yoksa ilk arama daha uzun sürebilir.

### Katalog önbelleğini kendin doldurmak / tazelemek

```bash
npm run seed -- --brands=samsung,apple,xiaomi --per-brand=34   # seçili markalar
npm run seed -- --force-prices                                 # fiyatları yeniden çek
npm run seed -- --brands=samsung --limit=20 --prices-only      # sadece fiyat, ilk 20 aday
```

Diğer seçenekler: `--lists-only` (yalnız marka listeleri), `--force-lists`, `--force-specs`,
`--retry-misses` (yakın zamanda alınamamış teknik özellikleri yeniden dene), `--concurrency=N`.
Betik kesintiden sonra kaldığı yerden devam eder; taze kayıtları atlar.

`data/lists/<marka>.json` marka listelerini, `data/phones/<id>.json` ise her telefona ait teknik özellikleri ve fiyat tekliflerini zaman damgalarıyla saklar.

## Neler yapabilir?

- **Bütçe**: Hazır aralıklar veya serbest "en az / en çok" girişi (TL).
- **Marka**: 35 marka arasından çoklu seçim; boş bırakılırsa popüler 21 marka taranır. **“Popüler olmayan markaları da tara”** anahtarıyla tüm 35 marka dahil edilir.
- **Tarama genişliği**: Hızlı / Dengeli (önerilen) / Geniş modları; seçilen moda ve marka sayısına göre canlı taranacak model sayısı ve dalga boyu otomatik ayarlanır, sonuç sayfasından aynı kriterlerle mod değiştirilebilir.
- **Kullanım profili**: Dengeli, Fotoğraf & Video, Oyun, Pil Ömrü, Fiyat/Performans, Kompakt & Şık, İş & Uzun Ömür.
- **Öncelikler (yüzde bazlı ince ayar)**: Kamera, batarya ömrü, performans, oyun, ekran, hızlı şarj, uzun ömür, kompaktlık, fiyat/performans, depolama, suya dayanıklılık, ses. Seçtiğin profilin öncelikleri yüzdeleriyle birlikte gelir; **Dengeli profilde 12 kriterin tamamı eşit pay alır (%100 / 12 ≈ %8,33)**. **Toplam her zaman %100'dür** ve hiçbir öncelik diğerleri en az %1 kalmadan %100'e çıkamaz. **Dengeli** profil seçildiğinde 12 kriterin tamamı seçili gelir ve hepsi eşit pay alır. Ayrıca **Eşitle** düğmesi, o anda seçili olan tüm kriterlerin yüzdesini tek tıkla eşitler (%100 / seçili kriter sayısı); kapalı kriterlere dokunmaz. Kaydırıcı veya −/+ ile artırdığında fark önce en son değiştirdiğin öncelikten (o yoksa en yüksek paylıdan) düşülür, azalttığında aynı önceliğe eklenir. Sayı kutusuna elle yazdığın değerler sabitlenir (ör. %30 kamera, %50 performans, %20 batarya yazınca tam bu değerler kalır); dengeleme sabit olmayan önceliklerden yapılır. Yeni eklenen öncelik %10 alır, kapatılan önceliğin payı diğerlerine aktarılır; son kalan öncelik kapatılamaz. Kurallar `public/weights.js` içinde saf fonksiyonlar olarak durur ve `npm test` ile doğrulanır.
- **Ayrı sonuç sayfası (`sonuclar.html`)**: Form gönderilince kriterler URL parametrelerine yazılır (`brands`, `min`, `max`, `w`, `p`) ve tarama ayrı bir HTML sayfası olan `sonuclar.html` üzerinde başlar. Sayfa başında aranan kriterler çip hâlinde özetlenir; **Aramayı Değiştir** formu aynı seçimlerle geri yükler, **Yeni Arama** temiz formu açar.
- **Canlı tarama ekranı**: Hangi markadan kaç model bulunduğu, hangi modelin Akakçe'de fiyatının arandığı, hangi telefonun bütçeye uyup listeye eklendiği akış hâlinde gösterilir.
- **Sonuçlar**: En iyi eşleşme kartı (uyum puanı, "neden bu telefon?", dikkat edilecekler, öne çıkan özellikler), 2. ve 3. sıradaki alternatifler, sıralanabilir tam liste. Boş sonuçta bütçeyi %25 genişletme, önerilen bütçeye geçme (ör. “en ucuz taranan model 27.400 ₺”) veya marka seçimini temizleyip yeniden arama; özet satırı taranan/ataranan/fiyatsız model sayılarını sayıyla gösterir.
- **Detay görünümü**: Puan kırılımı, Akakçe fiyat teklifleri, GSMArena laboratuvar testleri ve Türkçe başlıklı tam teknik özellik tablosu. Her telefonun ayrıca paylaşılabilir, arama motorlarına uygun `/telefon/{slug}-{id}` sayfası vardır.
- **Paylaşım ve SEO**: Telefon sayfalarında canonical/OG/Twitter etiketleri, JSON-LD yapılandırılmış veri, `robots.txt`, dinamik `sitemap.xml` ve Web Share/panoya kopyalama düğmeleri bulunur.
- **Fiyat geçmişi ve izleme listesi**: Canlı fiyat güncellemelerinden biriken fiyat geçmişi grafiği/özeti (en düşük, en yüksek, ortalama, değişim) ve hesap gerektirmeyen tarayıcı tabanlı izleme listesi (`/izleme.html`).
- **Karşılaştırma**: 3 telefona kadar seçip yan yana karşılaştırma; ilk üçü tek tıkla kıyaslama.
- **Ortak menü**: Masaüstünde sekmeler, mobilde açılır menü; **Bütçeye Göre Telefon**, **Katlanabilir**, **Modeller & Anketler**, **İzleme Listem** (izleme sayacıyla), **Efsaneler**, **Marka Hikayeleri**, **Özellik Rehberi**, **Nasıl Çalışır?** ve **Kaynaklar** bağlantıları her sayfada.
- **Modeller & Anketler (`modeller.html`)**: 2020 ve sonrasında duyurulan tüm telefon modelleri (marka listeleri + telefon kayıtlarından derlenir); arama, marka/yıl filtresi, fiyat/tarih sıralaması, sayfalama ve model detay modalı. Ayrıca 21 topluluk anketi: en iyi telefon, en iyi fotoğraf/video çeken telefon, pil, oyun, katlanabilir, fiyat/performans, tasarım, yazılım, ekran, şarj, iPhone vs Android ve düellolar. **Telefon modeli seçilen tüm anketlerde (13 anket) arama sistemi vardır**: model adı/marka/yıl yazıp 2020+ katalogdan seçim yapılır; katlanabilir anketi yalnızca katlanabilirleri arar. **En efsane telefon hangisiydi?** anketi ise 2010'dan beri tüm telefonları (2020–2026 katalog + 2010–2019 modeller + 2010–2015 ikonik modeller; toplam ~1.480 model) arar. Katalog açılışta ve 10 dakikada bir internetten canlı tazelenir; yeni keşfedilen modellerde duyuru tarihi henüz bilinmiyorsa GSMArena model kimliğinden tahmin edilir, ürün sayfası açıldığında kesin tarih ve özellikler canlı çekilir. Marka, arayüz, iPhone vs Android ve ikili düellolar gibi tercih anketleri sabit seçenekli kalır. Oylar sunucuda `data/polls.json` içinde saklanır; kullanıcı oyunu değiştirebilir.
- **Yapay zekâ ile doğal dil araması (`index.html`)**: İhtiyacını kendi cümlelerinle yaz (ör. “45 bin liraya kadar kamerası ve bataryası iyi bir telefon”). AI yalnızca bütçe, marka, katlanabilir, profil ve öncelik ağırlıklarına çevirir; anladığı kriterler önizleme çiplerinde gösterilir ve mevcut forma işlenir. **Sonuçları Göster**'e bastığında normal canlı GSMArena + Akakçe taraması çalışır; kriterleri formdan düzenleyebilir veya vazgeçebilirsin. AI kapalıysa/yanıt veremezse normal arama formu kullanılabilir.
- **Yapay zekâ yorumu (`sonuclar.html` ve detay modalı)**: Sonuçların ilk 3'ü için isteğe bağlı olarak kısa Türkçe değerlendirme, artılar ve dikkat edilecekler üretilir; her telefonun detay modalında tek tek yorum alınabilir. Yorum yalnızca sayfadaki puanlar, özellik özetleri ve gerekçelere dayanır; yeni özellik uydurmaması için bağlam sunucuda temizlenir ve yalnızca izin verilen alanlar modele gider.
- **Yapay zekâ asistanı (`asistan.html` / `modeller.html#asistan`)**: GSMArena özellikleri, Akakçe fiyatları, marka hikâyeleri ve topluluk anketlerine dayalı sohbet. Yanıtlar `/api/ai/chat/stream` üzerinden NDJSON ile gerçek zamanlı akar; araç çağrıları sırasında “Katalog taranıyor…” gibi durum satırı gösterilir, model yedeğine geçilirse yarım yanıt sıfırlanır. Her asistan yanıtının altında **👍/👎 geri bildirimi** düğmeleri vardır; sayfanın altındaki **kalite paneli** son 7 günün yanıt sayısı, başarı oranı, token kullanımı, geri bildirim sayaçları ve sağlayıcı devre durumlarını özetler. Yanıtlardaki telefonlar tıklanabilir **AI ön seçimi** kartları ve telefon çipleri olarak listelenir. **Bağlam çubuğu**, açtığın telefonu (`?phone=ID`), tarayıcıdaki izleme listesini ve sonuç sayfasından gelindiyse arama kriterlerini (`min`, `max`, `brands`, `foldable`, `w`, `profileName`) sunucuda doğrulanmış biçimde sohbete taşır; **Bağlamı temizle** ile kaldırılabilir. Yalnızca **okuma** yapan araçlarla (`search_phones`, `get_phone_detail`, `compare_phones`, `list_brands`, `get_brand_story`, `get_poll_results`) katalogdan yanıtlar; en fazla 3 araç turu yapar, oy kaydetmez, hiçbir veriyi değiştirmez. Sohbet geçmişi en fazla 8 mesajla sınırlıdır. Telefon sayfası, sonuç sayfası ve izleme listesindeki **Asistana Sor** bağlantıları bağlamı hazır taşır.
- **Katlanabilir telefonlar (`katlanabilir.html`)**: Bütçeye göre telefon formunun katlanabilirlere özel hâli. Fold, Flip, Razr, Magic V, Mate X, Find N, Mix Fold, OnePlus Open, X Fold gibi modeller isimlerinden otomatik ayırt edilir; `foldable=1` parametresiyle aynı canlı tarama, puanlama ve sonuç ekranı kullanılır. Sonuç sayfasında katlanabilir filtresi çip olarak görünür ve “Aramayı Değiştir” katlanabilir formuna döner.
- **Efsaneler (`efsaneler.html`)**: Telefonlarla ilgili 63 efsane, marka kavgası ve tartışma; arama, kategori ve sonuç etiketi filtreleriyle. Her kartta kısa cevap, detaylı açıklama, pratik tavsiye ve dayanak bulunur.
- **Marka Hikayeleri (`markalar.html`)**: Katalogdaki tüm markalar + sektörden çekilmiş tarihi markalar dahil 53 markanın kuruluş, yükseliş ve düşüş hikayesi. Aktif / sınırlı-niş / sektörden çekildi durum filtresi ve arama.
- **Özellik Rehberi (`sozluk.html`)**: 8 kategoride 69 telefon terimi; “bu ne demek?” kısa cevabı, detaylı açıklama, “neye bakmalısın?” tavsiyesi ve örnek kullanım.
- **Tema seçimi**: Sistem tercihini izleyen otomatik tema ile Açık ve Koyu tema arasında düğmeyle geçiş; tercih cihazda saklanır, tüm sayfalarda tutarlıdır.
- **PWA ve çevrimdışı kullanım**: Manifest, PNG/maskable ikonlar ve service worker ile kurulabilir uygulama; çevrimdışıyken önbellekteki sayfalar ve Türkçe çevrimdışı ekranı çalışır.
- **Erişilebilirlik**: İçeriğe geç bağlantısı, görünür klavye odakları, erişilebilir modallar (odak tuzağı, Escape, odak iadesi), ARIA etiketleri ve hareket azaltma tercihi desteği.
- Mobil uyumlu, koyu/açık tema destekli, Türkçe arayüz.

## Nasıl çalışır?

1. **Keşif**: Seçilen markaların GSMArena marka listeleri alınır; tablet/saat ve 2019 öncesi modeller elenir. Marka başına en yeni 120 aday havuza girer; 2019–2022 arası modeller fiyat ipucu olmayan grupta öncelikli taranır.
2. **Sınıflandırma**: Önbellekteki kayıtlar tazeliklerine göre ayrılır:
   - fiyatı ve özellikleri taze olanlar doğrudan havuza eklenir (anında sonuç),
   - fiyatı eskimiş olanlar Akakçe'den yeniden fiyatlanır,
   - bütçeye uyanların eksik teknik özellikleri GSMArena'dan çekilir.
3. **Fiyat eşleştirme**: Akakçe'de model adına göre arama yapılır. "Z Fold8" ↔ "Z Fold 8", "S24+" ↔ "S24 Plus", "5G" ekleri gibi yazım farkları normalize edilir; `Pro, Max, Ultra, FE, Plus, 5G, 4G…` gibi ayırt edici ek kelimeler yanlış eşleşmeyi engeller. En düşük satıcı teklifi ve depolama/RAM varyantı alınır.
4. **Özellik çıkarımı**: Ekran (panel, Hz, ppi, parlaklık), çipset sınıfı, kamera modülleri (sensör, diyafram, OIS, optik zoom, ultra geniş, ön kamera, video), batarya (mAh, kablolu/kablosuz şarj, GSMArena aktif kullanım testi), ağırlık, IP sertifikası, güncelleme taahhüdü, depolama vb. ham metinlerden sayısal metriklere dönüştürülür.
5. **Puanlama**: Her metrik mutlak kalite çapalarıyla 0–100'e taşınır (ör. kamera 35–165 ham puan aralığı, güncelleme 2–7 yıl). Fiyat/performans, kalite endeksinin fiyata oranıyla havuz içinde göreli hesaplanır. Seçtiğin ağırlıklarla ağırlıklı ortalama alınır ve **uyum puanı** üretilir; gerekçe ve uyarılar en yüksek katkılı kriterlerden otomatik yazılır.

### Kriterler ve ham karşılıkları

| Kriter | Ham metrik |
|---|---|
| Kamera | Ana sensör boyutu, diyafram, OIS, MP; telefoto zoom/MP/OIS; ultra geniş; ön kamera; video (8K / 4K60) |
| Batarya ömrü | GSMArena "Active use score" (yoksa kapasiteden tahmin) |
| Performans | Çipset sınıf puanı (Snapdragon, Dimensity, Exynos, Apple A, Tensor, Kirin, Helio, Unisoc tabloları) |
| Oyun | Çipset + ekran Hz + OLED + batarya dayanıklılığı |
| Ekran | OLED/LTPO, yenileme hızı, ppi, tepe parlaklık, HDR |
| Hızlı şarj | Kablolu watt + kablosuz şarj + ters kablosuz |
| Uzun ömür | GSMArena'daki "up to N major OS updates" / iOS için 6 yıl |
| Kompaktlık | Ağırlık ve ekran boyutu |
| Fiyat/performans | Kalite endeksi ÷ Akakçe en düşük fiyatı |
| Depolama | En düşük fiyatlı varyantın depolama + RAM'i, microSD |
| Suya dayanıklılık | IP68/IP67/… ve MIL-STD-810H |
| Ses | Stereo hoparlör, 3.5 mm giriş, Dolby Atmos, ölçülen LUFS |

## Veri kaynakları ve site dostu politika

- **GSMArena** (`www.gsmarena.com`): model listeleri ve ürün sayfaları HTML olarak ayrıştırılır.
- **Akakçe** (`www.akakce.com`): arama sayfasındaki gömülü ürün verisi okunur; en düşük fiyat, satıcı sayısı ve teklif bağlantısı alınır.

Her iki site de kısa süreli yoğun trafikte `429` döndürebilir. Bu yüzden:

- Tüm dış istekler `lib/polite.js` içindeki **nazik istemciden** geçer: istek başlangıçları aralıklıdır (Akakçe ~280 ms, GSMArena ~700 ms), 429/403 alınınca topluca beklenir. Aralıklar `GSM_MIN_INTERVAL`, `AKAKCE_MIN_INTERVAL`, `READER_MIN_INTERVAL`, deneme sayısı `GSM_RETRIES` ile ayarlanabilir; düşük değerler rate-limit riskini artırır.
- GSMArena ısrarla 429 döndürürse **devre kesici** devreye girer: 5 dakika boyunca doğrudan istek atılmaz. Marka listeleri önbellekten (bayat olsa bile) kullanılır; ürün detayları `r.jina.ai` okuyucusu üzerinden (mobil adres `m.gsmarena.com` kullanılarak) markdown olarak alınıp aynı yapıya çevrilir. Okuyucu da sınırlarsa kısa süreliğine devre dışı kalır ve eski kayıtlar kullanılmaya devam eder.
- Açılışta ve 10 dakikada bir çalışan canlı katalog tazelemesi de aynı kuyruktan geçer. Paylaşılan IP'lerde (ör. Render) sık 429 görülebilir; bu durumda önbellek ve okuyucu yedeği devreye girer, kullanıcı aramaları çalışmaya devam eder.
- Tüm veriler diske önbelleklenir; ağ hatasında eski kayıtlar kullanılmaya devam eder.

## API uç noktaları

| Uç nokta | Açıklama |
|---|---|
| `GET /api/meta` | Markalar, profiller, öncelikler, bütçe aralıkları, katalog istatistikleri |
| `GET /api/recommend?brands=samsung,apple&min=20000&max=35000&w={"camera":3,...}` | NDJSON akışı: `status`, `warn`, `candidates` (`sessionId` dâhil), `hit`, `scan`, `results` (`summary.sessionId`, `hasMore`, `remaining`, `stopped`, `nextBatch`), `done` olayları. `&batch=N` dalga boyunu, `&sessionId=...` sonraki dalgayı sürdürmeyi seçer |
| `POST /api/recommend/stop` | `{ "sessionId": "..." }` → çalışan dalgayı durdurur; kısmi sonuç `results`/`done` olaylarıyla yayınlanır ve oturum kalan modeller için korunur |
| `GET /api/phone/:id` | Tek telefonun tam detayı (özellik bölümleri, fiyat teklifleri, testler, fiyat geçmişi özeti/grafiği) |
| `GET /api/phones?ids=14934,14716` | İzleme listesi için önbellekteki telefon özetleri ve fiyat geçmişi (canlı istek tetiklemez; en fazla 30 kimlik) |
| `GET /telefon/:slug-:id` | Paylaşılabilir, sunucu tarafında render edilen telefon sayfası (SEO meta + JSON-LD + önbellekteki fiyat/özellikler); eski/yanlış slug kanonik adrese 301 yönlenir, bulunamayan telefon 404 `noindex` sayfası döner |
| `GET /telefon` | `/modeller.html` adresine 301 yönlendirir |
| `GET /robots.txt` | Arama motorları için `robots.txt` (API yollarını dışlar, sitemap adresini bildirir) |
| `GET /sitemap.xml` | Ana sayfalar + tüm telefon sayfalarını içeren dinamik XML sitemap |
| `GET /api/models?since=2020&limit=60&offset=0` | Sayfalanmış model kataloğu: `total`, `hasMore`, `nextOffset`, `live` (arka plan yenileme durumu), ETag + `Cache-Control: public, max-age=15, stale-while-revalidate=30`; eşleşen `If-None-Match` isteklerine 304 döner. `?since=2010` efsane anket için tüm modeller; `?refresh=1` (veya `?brand=samsung`) canlı tazeleme başlatır |
| `POST /api/models/refresh` | `{ "brand": "samsung" }` (boşsa tümü) → katalog listelerini kontrollü biçimde arka planda tazeler; yanıt canlı yenileme durumunu taşır |
| `GET /api/polls` | Anket tanımları ve oy sayıları |
| `POST /api/polls/:id/vote` | `{ "optionId": "...", "previousOptionId": "..." }` ile oy ver / oyu değiştir; `en-efsane-telefon` anketinde seçenek `model:<telefon-id>` biçimindedir |
| `GET /api/ai/status` | AI etkin mi, model/sağlayıcı listesi, devre kesici sağlığı (anahtar asla döndürülmez) |
| `GET /api/ai/usage` | Son 7 günün anonim kullanım özeti: istek/token/başarı oranı, model kırılımı, 👍/👎 geri bildirim sayaçları, sağlayıcı devre durumları |
| `POST /api/ai/feedback` | `{ "rating": "up" \| "down", "provider": "...", "model": "...", "note": "..." }` → asistan yanıtına 👍/👎 geri bildirimi kaydeder (anonim sayaç + isteğe bağlı kısa not) |
| `POST /api/ai/parse` | `{ "query": "..." }` → doğrulanmış `{ criteria: { min, max, brands, foldable, profile, weights }, interpretation, model, source }` |
| `POST /api/ai/explain` | `{ "phones": [...], "criteria": {...} }` → en fazla 3 telefon için `{ summaries: [{ id, summary, pros, cons }], model, source }` |
| `POST /api/ai/chat` | `{ "messages": [{ "role": "user", "content": "..." }], "context": { "phoneId": "...", "watchlistIds": ["..."], "criteria": { "min": 0, "max": 40000, "brands": ["apple"], "foldable": false, "weights": { "camera": 60, "battery": 40 }, "profileName": "Özel seçim" } } }` → `{ answer, model, toolsUsed, phones, preselect, contextUsed }`; `context` isteğe bağlıdır ve sunucuda yalnızca izin verilen alanlara indirgenir |
| `POST /api/ai/chat/stream` | Aynı gövdeyle NDJSON akışı (`application/x-ndjson`): `start`, `status` (araç durumu), `delta` (metin parçası), `reset` (model yedeğinde yarım yanıtı temizle), `done` (`result` alanında `/api/ai/chat` yanıtıyla aynı nesne), `error` olayları. AI kapalıysa veya istek geçersizse JSON hata döner |
| `GET /api/health` | Sağlık kontrolü: `ok`, `status` (`ok`/`degraded`), `sources` (GSMArena/okuyucu/Akakçe devre kesici ve istek sayaçları), `inFlight`, `scanSessions`, `liveModels` (marka bazlı ilerleme), `legacyPriceWarm` (arka plan fiyat doldurucu), `hotCache` (LRU telefon önbelleği isabet oranı), `ai` (etkinlik + sağlayıcı devre sağlığı), `config` (doğrulanmış yapılandırma, sorunlar, katalog sınırları) |

AI uçları gövde boyutu (parse/chat 24 KB, explain 64 KB), IP başına istek sınırı ve sunucu tarafı önbellekle korunur; tüm AI hataları Türkçe mesaj ve `fallback: true` döndürür. Girdi metni en fazla 500 karakter, sohbet geçmişi en fazla 8 mesajdır; model yanıtı JSON doğrulamasından geçmeden kullanılmaz.

`w` parametresi öncelik ağırlıklarının JSON'udur. `&foldable=1` yalnızca katlanabilir modelleri döndürür. `&live=N` ilk N adayın canlı taranmasını sınırlar (varsayılan `MAX_LIVE_ENRICH`); `&live=0` canlı taramayı kapatır ve hiçbir JSON kaydını sonuç olarak döndürmez. `&batch=N` tek dalgadaki model sayısını belirler (varsayılan `LIVE_BATCH_SIZE`); `&sessionId=...` önceki yanıttaki oturumu sürdürür. Tarama oturumları 30 dakika boyunca ve en fazla 40 oturum olacak şekilde bellekte tutulur.

## Dosya yapısı

```
server.js               HTTP sunucusu, statik dosyalar ve API rotaları
lib/
  config.js             Ortam değişkenleri (import anında .env yükler), markalar, tarama modları, süreler, yapılandırma doğrulama
  env.js                .env yükleyici (mevcut ortam değişkenlerini ezmez)
  http.js               Zaman aşımlı fetch, HTML temizleme, yardımcılar
  polite.js             Nazik istek kuyruğu + devre kesici desteği
  gsmarena.js           Marka listesi ve ürün sayfası ayrıştırıcıları (HTML + markdown yedeği)
  akakce.js             Akakçe arama ayrıştırma ve model adı eşleştirme
  foldables.js          Katlanabilir model adı tespiti ve türü (book / flip / tri)
  models.js             2020+ model kataloğu (marka listeleri + telefon kayıtları)
  polls.js              Anket tanımları, oy sayımı ve data/polls.json kalıcılığı (atomik yazım)
  ai.js                 AI istemcisi: OpenRouter + Token Harbor yedek zinciri, akış (SSE/NDJSON) + JSON, model/429 yedeği, devre kesici, doğrulama, önbellek, hız sınırı, sohbet bağlamı/ön seçim, atomik kullanım + geri bildirim kaydı
  legacy-warmer.js      2019–2022 modelleri için arka plan fiyat ipucu doldurucu (plan + durum)
  ai-tools.js           Asistanın salt-okuma araçları (marka verisini public/data/brands.json'dan okur)
  features.js           Ham özelliklerden sayısal metrikler ve özetler
  scoring.js            Profiller, öncelikler, puanlama, gerekçe/uyarı üretimi
  store.js              Disk önbelleği (atomik JSON yazımı), telefon kaydı doğrulama, listeler, fiyat ve detay
  json-store.js         Sıralı, fsync'li atomik JSON yazımı; okuma, hata toleransı ve kapanışta boşaltma
  rate-limit.js         Sınırlı bellekli, temizlenen sabit pencereli hız sınırlayıcı
  security.js           Güvenlik başlıkları, CSP + JSON-LD hash, TRUST_PROXY, istemci IP, aynı-kaynak ve JSON türü denetimi
  pipeline.js           Arama akışı (NDJSON olayları, dalga oturumları) ve detay nesnesi
  phone-url.js          Telefon sayfaları için okunabilir slug/URL üretimi ve yol çözümleme
  price-history.js      Fiyat geçmişi normalizasyonu, birleştirme, özet ve SVG grafik üretimi
  phone-page.js         Telefon sayfası SSR şablonu, SEO meta/JSON-LD, fiyat geçmişi, robots.txt ve sitemap.xml
  singleflight.js       Aynı anahtara ait eşzamanlı istekleri tek promise'te birleştirme
scripts/seed.js         Katalog ısıtma betiği
test/smoke.mjs          Ağ gerektirmeyen doğrulama testleri (npm test)
test/integration.mjs    Sahte ağ + gerçek sunucu bütünleme testleri (npm run test:integration)
test/e2e.mjs            Gerçek Chromium + CDP tarayıcı testleri (npm run test:e2e)
test/fixtures/          Deterministik çevrimdışı GSMArena / Akakçe / telefon kaydı fikstürleri
.github/workflows/ci.yml Bağımlılıksız CI: node --check + ağsız duman testleri (Node 20/22/24)
public/
  index.html            Ana sayfa: hero + arama formu + nasıl çalışır + efsane tanıtımı + kaynaklar
  sonuclar.html         Sonuç sayfası: kriter çubuğu + canlı tarama + sıralı sonuçlar, modallar
  katlanabilir.html     Katlanabilir telefon arama formu (aynı form akışı, foldable=1)
  efsaneler.html        Efsaneler sayfası: arama, kategori/sonuç filtreleri, 63 efsane kartı
  markalar.html         Marka hikayeleri sayfası: 53 marka, durum filtresi ve arama
  sozluk.html           Özellik rehberi: 69 terim, kategori filtresi ve arama
  modeller.html         Tüm modeller (2020+) + anketler sayfası + model detay modalı
  asistan.html          Bağımsız telefon asistanı sayfası (GSMArena + Akakçe + site bağlamıyla sohbet)
  izleme.html           İzleme listesi sayfası (localStorage + önbellek/canlı fiyat güncelleme, noindex)
  styles.css            Tüm stiller (koyu/açık tema değişkenleri, odak, atlama bağlantısı, hareket azaltma)
  fonts.css             Kendi barındırdığımız Plus Jakarta Sans / Public Sans @font-face kuralları
  fonts/                woff2 font dosyaları (Google Fonts bağımlılığı yok)
  menu.js               Tüm sayfalarda ortak menü, tema düğmesi, atlama bağlantısı, service worker kaydı ve CSP uyumlu ortak görsel yedeği
  theme-init.js         CSS'ten önce çalışan tema başlangıcı (sistem/açık/koyu tercihini localStorage'dan uygular, titremeyi önler)
  manifest.webmanifest  PWA manifesti (ad, kısayollar, 192/512 px ve maskable ikonlar)
  sw.js                 Service worker (uygulama kabuğu önbelleği, ağ öncelikli sayfalar, çevrimdışı yedek, API dışlama)
  offline.html          Çevrimdışıyken gösterilen Türkçe yedek sayfa
  icons/                192/512 px, maskable 512 px ve Apple dokunma ikonu PNG'leri
  weights.js            Yüzde ağırlık modeli (toplam daima %100; tarayıcı + Node testleri)
  app.js                İnce ES modülü giriş noktası (build adımı gerekmez)
  js/
    util.js             DOM/kaçış/tarih/ikon/işlev yardımcıları
    state.js            İstemci durumu ve sayfa/tarama sabitleri
    api.js              /api/meta dışı yardımcı istekler ve detay önbelleği
    form-ui.js          Bütçe, marka, profil ve yüzde öncelik arayüzü
    navigation.js       Form → sonuç URL'si, kriter ayrıştırma
    ai.js               AI doğal dil araması, sonuç/detay yorumları
    scan.js             NDJSON tarama akışı, dalga devamı/durdurma, kaynak durumu + otomatik/elle yeniden deneme
    render.js           Sonuç listesi, karşılaştırma, modallar, detay görünümü
    modal.js            Erişilebilir ortak modal yönetimi (ilk odak, odak tuzağı, Escape, odak iadesi)
    results-page.js     Sonuç sayfası başlatma ve kriter çubuğu
    home.js             Ana sayfa / katlanabilir form başlatma
    phone-page.js       Telefon sayfası paylaşma ve canlı fiyat güncelleme
    asistan-page.js     Bağımsız asistan sayfası: akışlı sohbet, bağlam, ön seçim ve izleme düğmeleri
    watchlist.js        İzleme listesi localStorage yardımcıları, düğme üretimi ve global senkronizasyon
    watchlist-global.js Tüm sayfalarda izleme düğmelerini ve sayaçları bağlar
    watchlist-page.js   /izleme.html kart çizimi, canlı fiyat güncelleme ve liste yönetimi
  efsaneler.js          Efsane arayüzü + arama/filtre mantığı (veri: data/myths.json)
  markalar.js           Marka hikayeleri arayüzü + arama/filtre mantığı (veri: data/brands.json)
  sozluk.js             Özellik rehberi arayüzü + arama/filtre mantığı (veri: data/terms.json)
  modeller.js           Model kataloğu + anket oylama + yapay zekâ asistanı arayüzü
  data/
    myths.json          63 efsane, kategoriler ve sonuç etiketleri
    brands.json         53 marka hikayesi ve durumları
    terms.json          69 telefon terimi ve kategorileri
  favicon.svg
.env.example            Tüm ortam değişkenlerinin yer tutuculu şablonu
data/                   Çalışma zamanı önbelleği (lists/, phones/) ve git dışı çalışma verileri
exports/                Dışa aktarılan arşivler (git dışı)
```

Kısayol yolları: `/sonuclar` → `sonuclar.html`, `/katlanabilir` → `katlanabilir.html`, `/efsaneler` → `efsaneler.html`, `/markalar` → `markalar.html`, `/sozluk` ve `/ozellik-rehberi` → `sozluk.html`, `/modeller` ve `/anketler` → `modeller.html`, `/asistan` → `asistan.html`, `/izleme` → `izleme.html`. Anket oyları çalışma zamanında `data/polls.json` dosyasına yazılır (`.gitignore` ile repodan uzak tutulur). Sayfa verileri `public/data/*.json` dosyalarından `fetch` ile yüklenir; geliştirme için derleme/bundle adımı yoktur. `.env` mevcut kabuk değişkenlerini ezmeden otomatik yüklenir.

Ağ gerektirmeyen doğrulama testleri için: `npm test` (model eşleştirme, özellik çıkarımı, puanlama, yüzde ağırlık modeli, efsane/marka/terim verilerinin JSON'dan tarayıcı gibi yüklenmesi, telefon kaydı doğrulaması, `.env.example` değişken kapsamı, katlanabilir tespiti, 2020+ model kataloğu, anket oy mantığı, tüm sayfalarda menü-ikon bütünlüğü, sahte `fetch` ile AI katmanı (JSON doğrulama, model/429 yedeği, önbellek, salt-okuma araç döngüsü ve Türkçe hata yanıtları), güvenlik başlıkları/CSP hash'leri, IP/TRUST_PROXY ve aynı-kaynak denetimi, hız sınırlayıcı, atomik JSON yazımı, `test/fixtures/` altındaki deterministik ayrıştırma fikstürleri, PWA manifest/ikon bütünlüğü, service worker önbellek/API dışlama politikası, tema başlangıç mantığı, açık tema/odak/hareket azaltma CSS kuralları ve erişilebilir modal davranışı sınanır). Ayrıca yeni fazlar için: tarama modu planı (`resolveScanPlan`), şeffaf tarama özeti, arka plan fiyat doldurucu planı, yapılandırma doğrulaması, AI devre kesici (sahte ağ ile), 👍/👎 geri bildirim + kullanım özeti, izleme listesi hedef fiyat, 30 günlük fiyat penceresi, `/api/models` sayfalama/ETag kaynak kontrolleri ve içerik hash'li SW sürümü aynı suite'te test edilir.

Ek test betikleri:

```bash
npm run test:integration   # sahte ağ ile gerçek sunucu: health, models ETag/304, sw sürümü, feedback, AI parse
npm run test:e2e           # gerçek Chromium + CDP: 5 sayfa × mobil/masaüstü, taşma ve konsol hatası denetimi
```

## Güvenlik, arşiv ve dışa aktarma hijyeni

- Gerçek sırlar yalnızca sunucudaki `.env` içinde tutulur; `.env` ve `.env.*` (`.env.example` hariç) `.gitignore` ile dışlanır. Depoya sızan bir anahtar olursa OpenRouter panelinden iptal edip yenisini üret; eski anahtarı geçmişten silmek tek başına yeterli değildir.
- **Güvenlik başlıkları ve CSP:** Tüm yanıtlarda `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` ve `Cross-Origin-Resource-Policy` bulunur; HTTPS ardında `Strict-Transport-Security` eklenir. CSP `script-src 'self'` ile çalışır; satır içi script ve `onerror` gibi olay işleyicileri yoktur. Sunucunun telefon sayfalarına gömdüğü JSON-LD bloğu, yanıt başına hesaplanan `sha256` hash'i ile istisna edilir. Stiller `style-src 'self'` ile yalnızca kendi CSS dosyalarımızdan yüklenir (`<style>` ve dış font kaynakları engellenir); JS ile üretilen genişlik/boyut `style` öznitelikleri `style-src-attr 'unsafe-inline'` ile çalışır. Fontlar Google Fonts'tan değil `public/fonts/` altından sunulur; görseller `https:`/`data:` kaynaklarından yüklenebilir. Görsel yüklenemezse tüm sayfalardaki ortak `menu.js` yakalama dinleyicisi kartları yer tutucuya çevirir.
- **İstek sıkılaştırma:** `POST /api/ai/*`, `POST /api/polls/:id/vote` ve `POST /api/recommend/stop` yalnızca `application/json` içerik türüyle ve aynı kaynaktan (`Origin`/`Sec-Fetch-Site` denetimi) kabul edilir; aksi hâlde Türkçe `415`/`403` JSON yanıtı döner. İstek gövdeleri uç noktaya göre 4–64 KB ile sınırlıdır. Geçersiz URL'ler ve bozuk yüzde kodlamalı statik yollar `400`, desteklenmeyen yöntemler `Allow: GET, HEAD` ile `405` döner. HTTP sunucusunda `requestTimeout`, `headersTimeout`, `keepAliveTimeout` ve başlık sayısı sınırı tanımlıdır.
- **Hız sınırları:** IP başına bellek içi sabit pencereli sınırlar uygulanır: genel API `API_RATE_LIMIT_PER_MIN` (varsayılan 120/dk), ağır uçlar (`/api/recommend`, `/api/phone/:id`, `/api/models?refresh=1`) `HEAVY_RATE_LIMIT_PER_10MIN` (60/10 dk), yazma uçları `WRITE_RATE_LIMIT_PER_MIN` (30/dk) ve AI uçları `AI_RATE_LIMIT_PER_10MIN` (30/10 dk). Aşımda `429`, `Retry-After` ve `code: "rate_limited"` döner; AI uçlarında `fallback: true` korunur. Kovalar süresi dolunca temizlenir ve toplam sayı sınırlıdır; sayaçlar süreç yeniden başlayınca sıfırlanır ve tek instance içindir. `X-Forwarded-For` yalnızca `TRUST_PROXY=1` iken güvenilir; varsayılan `0` doğrudan bağlantı IP'sini kullanır.
- Çalışma zamanı verileri (`data/polls.json`, `data/ai-usage.json`, `data/ai-feedback.json`, `.runtime/`) ve geçici/arşiv dosyaları (`*.log`, `*.tmp`, `*.bak`, `*.zip`, `backup/`, `exports/`) repoya girmez. `node_modules/` de dışlanır. Katalog önbelleği `DATA_DIR` (varsayılan `./data`) altında, geçici çalışma önbellekleri ise `CACHE_DIR` (varsayılan `./.runtime`) altında tutulur.
- Paylaşmadan önce kontrol: `git status --short --ignored` ve `git ls-files .env` (boş dönmeli).
- Dışa aktarma: `npm run export` yalnızca commit edilmiş dosyaları `exports/eniyitel.tar.gz` olarak paketler (`git archive`); `.git/` ve takip edilmeyen `.env` arşive hiç girmez. Yerel çalışma kopyası için: `tar --exclude=.git --exclude=.env --exclude=.env.local --exclude=node_modules --exclude=exports --exclude=data/polls.json --exclude=data/ai-usage.json -czf exports/eniyitel-local.tar.gz .`

## Notlar ve sınırlar

- Fiyatlar bilgilendirme amaçlıdır; Akakçe'deki en düşük satıcı teklifini gösterir, satın alma satıcıda tamamlanır.
- Fiyatlar TL'dir ve yalnızca Akakçe'de listelenen modeller için bulunur. Türkiye'de satılmayan modeller elenir.
- GSMArena sayfa yapısı değişirse `lib/gsmarena.js` içindeki seçicilerin güncellenmesi gerekebilir; ayrıştırma `data-spec` alan adlarına ve bölüm başlıklarına dayanır.
- Çipset puanları kural tabanlıdır (gerçek AnTuTu/GeekBench sonuçları bilgi amaçlı ayrıca gösterilir); yeni çipler çıktıkça `lib/features.js` tabloları güncellenebilir.
- `data/` klasörünü (`DATA_DIR`) silmek siteyi bozmaz; ilk aramada katalog canlı olarak yeniden doldurulur (biraz daha uzun sürer). Kalıcı disk yoksa anket oyları ve AI kullanım sayacı korunmaz; Render için yukarıdaki kalıcı veri bölümüne bak.
- Ücretsiz AI modelleri yoğunlukta 429 döndürebilir; istek sırayla yedek modellere geçer, yine olmazsa arayüz normal aramaya yönlendirir. AI yorumları ve asistan yanıtları bilgilendirme amaçlıdır, hata yapabilir; satın alma öncesi GSMArena/Akakçe verilerini doğrula.
- AI kullanım sayacı varsayılan olarak `data/ai-usage.json` (veya `AI_USAGE_FILE`) içinde yalnızca tarih, model ve token sayılarını tutar; anahtar ve sohbet içerikleri kaydedilmez. `.env` ve bu dosya `.gitignore` ile repodan uzak tutulur.
