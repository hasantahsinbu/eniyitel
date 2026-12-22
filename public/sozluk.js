/* ==========================================================================
   En İyi Tel — Telefon özellikleri sözlüğü / "bu ne demek?" rehberi
   Veri kısmı ağ gerektirmez; Node testlerinde vm ile yüklenebilir.
   ========================================================================== */
(function (root) {
  "use strict";

  const CATEGORIES = [
    { key: "all", name: "Tümü", icon: "spark" },
    { key: "ekran", name: "Ekran", icon: "display" },
    { key: "performans", name: "Performans & Depolama", icon: "chip" },
    { key: "kamera", name: "Kamera", icon: "camera" },
    { key: "pil", name: "Batarya & Şarj", icon: "battery" },
    { key: "baglanti", name: "Bağlantı", icon: "globe" },
    { key: "dayaniklilik", name: "Dayanıklılık", icon: "shield" },
    { key: "yazilim", name: "Yazılım", icon: "refresh" },
    { key: "ses", name: "Ses", icon: "speaker" },
  ];

  const TERMS = [
    /* --------------------------------- Ekran --------------------------------- */
    {
      id: "oled", category: "ekran", term: "OLED / AMOLED",
      short: "Her pikselin kendi ışığını ürettiği ekran paneli. Derin siyah, yüksek kontrast ve ince gövde sağlar.",
      detail: "LCD'de arka aydınlatma tüm ekranı aydınlatırken OLED'de her piksel ayrı ayrı yanıp söner. Siyah piksel tamamen kapanabildiği için siyahlar gerçek siyahtır, kontrast yüksektir ve pil tüketimi koyu temalarda azalır. AMOLED ise Samsung'un aktif matris OLED teknolojisinin adıdır; pratikte çoğu üretici OLED ve AMOLED'i benzer anlamda kullanır.",
      tip: "OLED genelde daha iyi görüntü ve daha ince gövde demek; ancak çok parlak statik içerikte uzun vadede yanma riski için parlaklığı otomatikte tutmak iyi olur.",
      example: "Örnek: “6.7″ LTPO AMOLED, 120Hz” → OLED tabanlı, uyarlanabilir yenileme hızlı büyük ekran.",
      tags: ["oled", "amoled", "ekran", "panel", "lcd", "siyah"],
    },
    {
      id: "lcd-ips", category: "ekran", term: "LCD / IPS",
      short: "Arka aydınlatmalı sıvı kristal ekran. IPS, geniş görüş açısı ve doğru renk sunan yaygın LCD türüdür.",
      detail: "LCD panellerde ışık arka aydınlatmadan gelir; pikseller bu ışığı geçirip engeller. Bu yüzden siyahlar tam kapanmaz, genelde griye çalar ve kontrast OLED'e göre düşüktür. Buna karşılık LCD'ler uzun ömürlü ve maliyet avantajlıdır; bütçe telefonlarında ve bazı oyun ekranlarında tercih edilir.",
      tip: "Bütçe telefonunda OLED şart değil; iyi bir IPS LCD de günlük kullanımda yeterli olabilir. Önemli olan parlaklık ve dokunma tepkisidir.",
      example: "Örnek: “6.6″ IPS LCD, 90Hz” → OLED olmayan, uygun maliyetli panel.",
      tags: ["lcd", "ips", "ekran", "panel"],
    },
    {
      id: "yenileme-hizi", category: "ekran", term: "Yenileme hızı (Hz)",
      short: "Ekranın saniyede kaç kez yeni kare çizdiğini gösterir: 60Hz, 90Hz, 120Hz, 144Hz gibi.",
      detail: "Yenileme hızı yükseldikçe kaydırma, animasyon ve oyunlar daha akıcı görünür. 60Hz standart kabul edilir; 90–120Hz günlük kullanımda belirgin fark yaratır. Yüksek Hz daha fazla güç tüketebilir; bu yüzden birçok telefon 1–120Hz arasında uyarlanabilir (LTPO) çalışır veya ayarlardan 60Hz'e düşürülebilir.",
      tip: "Akıcılık istiyorsan 120Hz, pil ömrü öncelikliyse uyarlanabilir yenileme hızı veya 60Hz modu daha mantıklı.",
      example: "Örnek: “120Hz LTPO OLED” → içerik durunca hız düşer, kaydırırken 120Hz'e çıkar.",
      tags: ["hz", "yenileme", "120hz", "akıcılık", "ekran"],
    },
    {
      id: "ltpo", category: "ekran", term: "LTPO",
      short: "Ekran yenileme hızını 1Hz ile 120Hz arasında dinamik olarak ayarlayabilen düşük güç tüketimli panel teknolojisi.",
      detail: "LTPO (Low-Temperature Polycrystalline Oxide) özellikle amiral gemisi OLED ekranlarda kullanılır. Ekran statikken 1Hz'e kadar düşerek pil tasarrufu sağlar; oyun veya kaydırma sırasında 120Hz'e çıkar. Her zaman açık ekran (Always-on Display) gibi özelliklerin pil dostu çalışmasına da yardımcı olur.",
      tip: "LTPO bir “daha iyi ekran” işaretidir ama tek başına yeterli değil; parlaklık ve renk kalitesine de bak.",
      example: "Örnek: “1–120Hz LTPO” → uyarlanabilir yenileme hızı.",
      tags: ["ltpo", "adaptif", "yenileme", "ekran", "pil"],
    },
    {
      id: "cozunurluk", category: "ekran", term: "Çözünürlük (HD+ / FHD+ / QHD+)",
      short: "Ekrandaki yatay ve dikey piksel sayısıdır; görüntünün ne kadar detaylı ve keskin olacağını belirler.",
      detail: "HD+ (ör. 720 × 1600), FHD+ (ör. 1080 × 2400) ve QHD+/2K (ör. 1440 × 3200) yaygın etiketlerdir. Çözünürlük arttıkça görüntü keskinleşir ama ekran kartını daha çok yorar ve pil tüketimini artırabilir. 6–7 inç telefonlarda FHD+ çoğu kişi için yeterlidir; QHD+ farkı ancak yakından bakınca veya VR/çok büyük ekranlarda daha belirgindir.",
      tip: "Çözünürlük kadar ekran boyutu ve piksel yoğunluğu (PPI) da önemli; sadece “2K” yazısına bakma.",
      example: "Örnek: “1080 × 2400, 120Hz” → FHD+ çözünürlük.",
      tags: ["çözünürlük", "fhd", "qhd", "2k", "ekran", "piksel"],
    },
    {
      id: "ppi", category: "ekran", term: "PPI (piksel yoğunluğu)",
      short: "İnç başına düşen piksel sayısıdır; ekranın ne kadar keskin göründüğünü anlatır.",
      detail: "PPI, çözünürlüğün ekran boyutuna oranıyla hesaplanır. Yaklaşık 300 PPI üzeri telefonlarda pikseller normal kullanımda gözle ayırt edilmez; 400–500 PPI amiral gemilerinde yaygındır. Çok yüksek PPI her zaman daha iyi görüntü demek değildir; panel kalitesi, parlaklık ve renk kalibrasyonu da belirleyicidir.",
      tip: "6,5 inçlik bir FHD+ ekran ~400 PPI civarındadır ve fazlasıyla keskindir; PPI'yi tek başına kriter yapma.",
      example: "Örnek: “6.7″ 1080×2400 → ~393 PPI”.",
      tags: ["ppi", "piksel", "yoğunluk", "ekran", "keskinlik"],
    },
    {
      id: "parlaklik-nit", category: "ekran", term: "Nit (parlaklık)",
      short: "Ekranın ne kadar parlak ışıdığını gösteren ölçü birimidir. Güneş altında okunabilirlik için önemlidir.",
      detail: "Üreticiler genelde iki değer verir: tipik parlaklık (normal kullanım) ve tepe/HBM parlaklığı (güneş altında kısa süreli). 1000 nit üzeri tepe parlaklığı güneşli ortamda rahat okuma sağlar; HDR içerikte de parlaklık önemlidir. Ancak göz konforu ve pil tüketimi için otomatik parlaklık tercih edilmelidir.",
      tip: "Açık havada çok kullanıyorsan tepe parlaklığı (peak/HBM) 1000 nit üzeri modellere bak; sadece “tipik 500 nit” yazabilir.",
      example: "Örnek: “1200 nit (HBM), 2600 nit (peak)” → güneş altında güçlü.",
      tags: ["nit", "parlaklık", "ekran", "güneş", "hdr"],
    },
    {
      id: "hdr", category: "ekran", term: "HDR10+ / Dolby Vision",
      short: "Sahnedeki karanlık ve aydınlık bölgelerin daha geniş bir aralıkta gösterildiği yüksek dinamik aralık formatlarıdır.",
      detail: "HDR, ekranın ve video içeriğinin daha fazla parlaklık ve renk bilgisini işlemesini sağlar; karanlık sahnelerde detay korunur, parlak bölgeler patlamaz. HDR10+ ve Dolby Vision sahne bazlı dinamik metadata kullanır. İçerik, ekran ve oynatıcı uyumlu değilse fayda görmezsin.",
      tip: "Netflix/YouTube HDR içerik izliyorsan ekranın HDR10+ veya Dolby Vision desteğine bak.",
      example: "Örnek: “HDR10+, Dolby Vision” → desteklenen içeriklerde canlı görüntü.",
      tags: ["hdr", "hdr10", "dolby vision", "ekran", "video"],
    },
    {
      id: "pwm", category: "ekran", term: "PWM kısılma (dimming)",
      short: "OLED ekranların düşük parlaklıkta ışığı hızlı açıp kapatarak azaltma yöntemi; bazı kişilerde göz yorgunluğu yapabilir.",
      detail: "OLED'de parlaklık düşürülürken piksel çoğu zaman çok hızlı yanıp söner; buna PWM dimming denir. Frekans düşükse hassas kullanıcılar baş ağrısı veya göz yorgunluğu hissedebilir. Üreticiler yüksek frekanslı PWM veya DC benzeri kısılma (ör. 2160Hz) ile etkiyi azaltmaya çalışır. Bu konuda kişisel hassasiyet çok değişkenlik gösterir.",
      tip: "OLED'e hassassan incelemelerde PWM frekansına ve “DC dimming” desteğine bak; mağazada düşük parlaklıkta deneyimle.",
      example: "Örnek: “2160Hz PWM” → daha yüksek kısılma frekansı.",
      tags: ["pwm", "dimming", "oled", "göz", "baş ağrısı"],
    },

    /* --------------------------- Performans & Depolama --------------------------- */
    {
      id: "cipset", category: "performans", term: "Çipset (SoC)",
      short: "İşlemci, grafik birimi, modem ve bellek denetleyicisini tek yongada toplayan telefonun beyni.",
      detail: "SoC (System on Chip) telefonun hızını, oyun performansını, kamera işlemesini, şarj yönetimini ve verimliliğini doğrudan etkiler. Qualcomm Snapdragon, MediaTek Dimensity, Apple A, Samsung Exynos, Google Tensor, Huawei Kirin ve Unisoc gibi aileler vardır. Aynı çipset farklı telefonlarda soğutma ve yazılım nedeniyle farklı performans gösterebilir.",
      tip: "Çipsetin sınıfı (amiral gemisi, üst-orta, giriş) ve sürdürülebilir performansı önemli; isimden çok gerçek testlere bak.",
      example: "Örnek: “Snapdragon 8 Gen 4” → üst segment amiral gemisi çipseti.",
      tags: ["çipset", "soc", "işlemci", "snapdragon", "dimensity", "exynos", "tensor"],
    },
    {
      id: "cpu", category: "performans", term: "CPU ve çekirdek türleri",
      short: "Telefonun hesaplamalarını yapan işlemci birimi; genelde büyük (performans) ve küçük (verimlilik) çekirdeklerden oluşur.",
      detail: "Modern mobil CPU'lar heterojen yapıdadır: 1–2 adet büyük “prime” çekirdek ağır işleri, birkaç performans çekirdeği oyun/çoklu görevi, verimlilik çekirdekleri ise arka planı üstlenir. Çekirdek sayısı tek başına hız demek değildir; mimari, saat hızı ve üretim teknolojisi belirleyicidir. Bazı yeni çiplerde tüm çekirdekler aynı mimaride olabilir.",
      tip: "“8 çekirdek” yazısına değil, çekirdeklerin türüne ve tek/çok çekirdek test sonuçlarına bak.",
      example: "Örnek: “1×3.4 GHz Cortex-X + 3×3.1 GHz + 4×2.2 GHz” → 1 büyük + 3 performans + 4 verimlilik çekirdek.",
      tags: ["cpu", "çekirdek", "prime", "performans", "verimlilik"],
    },
    {
      id: "gpu", category: "performans", term: "GPU",
      short: "Grafik işlem birimi; oyunlarda, arayüz animasyonlarında ve video işlemede görüntüyü hesaplar.",
      detail: "GPU, ekrandaki pikselleri ve 3B sahneleri oluşturur. Adreno (Snapdragon), Mali (Exynos/Dimensity), Immortalis (MediaTek) ve Apple GPU gibi farklı aileler vardır. Oyun performansını yalnızca GPU değil; çipset, soğutma, ekran Hz'i ve oyun optimizasyonları birlikte belirler. Uzun oyun seanslarında ısınma nedeniyle frekans düşebilir.",
      tip: "Oyun oynayacaksan GPU testlerine ve özellikle “sürdürülebilir FPS / throttling” incelemelerine bak.",
      example: "Örnek: “Adreno 830” → Snapdragon amiral gemisi grafik birimi.",
      tags: ["gpu", "oyun", "grafik", "fps", "adreno", "mali"],
    },
    {
      id: "nm", category: "performans", term: "Üretim teknolojisi (nm)",
      short: "Çipsetin kaç nanometrelik üretim süreciyle üretildiğini gösterir; daha küçük genelde daha verimli demektir.",
      detail: "3 nm, 4 nm gibi değerler transistörlerin küçüklüğünü ifade eder. Daha küçük süreç genelde aynı performansta daha az ısı ve daha az güç tüketimi sağlar. Ancak yalnızca nm değerine bakmak yanıltıcıdır; farklı firmaların süreçleri aynı değil ve mimari farkı çoğu zaman daha önemlidir.",
      tip: "nm değerini çipset sınıfıyla birlikte değerlendir; “4 nm” bir giriş çipiyle “3 nm” amiral gemisi aynı değil.",
      example: "Örnek: “3 nm Snapdragon 8 Elite” → güncel amiral gemisi süreci.",
      tags: ["nm", "nanometre", "üretim", "verimlilik", "çipset"],
    },
    {
      id: "ram", category: "performans", term: "RAM",
      short: "Açık uygulamaların ve sistemin geçici olarak tutulduğu hızlı bellek. Çoklu görev ve uygulama geçişlerini etkiler.",
      detail: "RAM (Random Access Memory) ne kadar büyükse telefon o kadar çok uygulamayı arka planda tutabilir. Ancak RAM miktarı tek başına hız demek değildir; çipset, depolama hızı ve yazılım yönetimi de önemlidir. 8 GB günlük kullanım için yeterlidir; 12–16 GB yoğun çoklu görev ve oyun için avantaj sağlar.",
      tip: "Bütçe kısıtlıysa 8–12 GB RAM + iyi çipset, 16 GB RAM + zayıf çipsetten daha akıcı olur.",
      example: "Örnek: “12 GB RAM” → çoklu görev için rahat.",
      tags: ["ram", "bellek", "çoklu görev", "performans"],
    },
    {
      id: "lpddr", category: "performans", term: "LPDDR5X",
      short: "Telefonlarda kullanılan düşük güçlü, yüksek bant genişlikli RAM standardı.",
      detail: "LPDDR (Low Power DDR) mobil cihazlara özel bellek türüdür. LPDDR5X, LPDDR5'e göre daha yüksek hız ve daha düşük güç tüketimi sunar. Aynı RAM kapasitesindeki iki telefon arasında eski LPDDR4X ile yeni LPDDR5X arasında günlük kullanımda fark sınırlı olsa da oyun ve yapay zekâ işlerinde avantaj olabilir.",
      tip: "Amiral gemisi alırken LPDDR5X tercih edilir; giriş segmentte LPDDR4X yaygın ve normaldir.",
      example: "Örnek: “12 GB LPDDR5X” → güncel nesil hızlı bellek.",
      tags: ["lpddr", "ram", "bellek", "5x"],
    },
    {
      id: "sanal-ram", category: "performans", term: "Sanal RAM (RAM genişletme)",
      short: "Depolama alanının bir kısmının RAM gibi kullanılmasını sağlayan yazılım özelliği.",
      detail: "Sanal RAM, arka plandaki az kullanılan verileri depolamaya taşıyarak RAM'i rahatlatmayı amaçlar. Depolama RAM'den çok daha yavaş olduğu için gerçek performans artışı sınırlıdır; bazen uygulama geçişlerini yavaşlatabilir. Genelde 4–8 GB RAM'li bütçe telefonlarında “+4 GB sanal RAM” gibi pazarlanır.",
      tip: "Pazarlama değerine değil gerçek RAM kapasitesine bak; sanal RAM'i istersen ayarlardan kapatabilirsin.",
      example: "Örnek: “8 GB + 8 GB sanal RAM” → gerçek RAM 8 GB'dır.",
      tags: ["sanal ram", "ram genişletme", "performans", "depolama"],
    },
    {
      id: "ufs", category: "performans", term: "UFS / eMMC",
      short: "Telefonun dahili depolama (flash) teknolojisidir. UFS, eMMC'den çok daha hızlıdır.",
      detail: "UFS (Universal Flash Storage) modern telefonlarda kullanılan yüksek hızlı depolama standardıdır; UFS 4.0 en güncel sürümdür. eMMC ise daha eski ve yavaştır; uygulama açılışı, güncelleme ve dosya kopyalama işlemlerinde belirgin fark yaratır. Depolama hızı aynı zamanda RAM yetersizliğini de azaltır.",
      tip: "Orta-üst segmentte UFS 3.1/4.0, bütçe telefonlarında UFS 2.2 veya eMMC görülebilir; ürün sayfasında depolama türüne bak.",
      example: "Örnek: “256 GB UFS 4.0” → hızlı depolama.",
      tags: ["ufs", "emmc", "depolama", "hız", "flash"],
    },
    {
      id: "throttling", category: "performans", term: "Isınma ve throttling",
      short: "Telefon ısındığında çipin kendini korumak için frekansını düşürmesi; bu da performansın azalmasına yol açar.",
      detail: "Yoğun oyun, video çekimi veya hızlı şarj sırasında cihaz ısınır. Belirli sıcaklık sınırında işlemci ve GPU yavaşlatılır (thermal throttling). Bu bir arıza değil, güvenlik önlemidir; ancak düşük soğutmalı cihazlarda ilk dakikalardaki yüksek FPS hızla düşebilir. Buhar odası, grafit katman ve iyi gövde tasarımı bu düşüşü geciktirir.",
      tip: "Oyun testlerinde ilk 5 dakikaya değil, 30 dakika sonundaki FPS ve sıcaklık değerlerine bak.",
      example: "Örnek: “Başlangıçta 60 FPS, 20. dakikada 45 FPS” → belirgin throttling.",
      tags: ["ısınma", "throttling", "performans", "oyun", "soğutma"],
    },
    {
      id: "benchmark", category: "performans", term: "Antutu / Geekbench",
      short: "İşlemci ve grafik performansını sayısal olarak ölçen sentetik testlerdir; kaba karşılaştırma sağlar.",
      detail: "Geekbench tek ve çok çekirdek CPU performansını, Antutu ise CPU/GPU/bellek gibi bileşenlerin toplamını ölçer. Puanlar kısa süreli zirve performansını gösterir; sürdürülebilir oyun performansını veya günlük akıcılığı tek başına anlatmaz. Test sürümleri ve cihaz ayarları puanları etkileyebilir.",
      tip: "Benchmark puanını başlangıç noktası say; gerçek kullanım ve termal test incelemelerini de oku.",
      example: "Örnek: Geekbench tek çekirdek 2800 → güçlü amiral gemisi seviyesi.",
      tags: ["antutu", "geekbench", "benchmark", "test", "puan"],
    },
    {
      id: "sogutma", category: "performans", term: "Buhar odası / grafit soğutma",
      short: "Çipsetin ısısını gövdeye yaymak için kullanılan iç soğutma çözümleridir.",
      detail: "Buhar odası (vapor chamber), sıvı ve buhar döngüsüyle ısıyı hızlıca dağıtır; grafit katmanlar ise ısıyı yüzeye yayar. İyi soğutma, uzun oyun ve video çekimlerinde throttling'i geciktirir. Soğutma sistemi büyükse cihaz biraz daha kalın veya ağır olabilir.",
      tip: "Oyun odaklı telefonlarda buhar odası boyutu ve gerçek sıcaklık testleri önemli bir kriterdir.",
      example: "Örnek: “Büyük buhar odası + grafit katman” → sürdürülebilir performans.",
      tags: ["soğutma", "buhar odası", "vapor chamber", "grafit", "oyun"],
    },

    /* --------------------------------- Kamera --------------------------------- */
    {
      id: "mp", category: "kamera", term: "Megapiksel (MP)",
      short: "Kameranın kaç megapiksel çözünürlükte fotoğraf çekebildiğini gösterir; tek başına kaliteyi belirlemez.",
      detail: "Megapiksel, sensördeki piksel sayısıdır. Yüksek MP daha büyük baskı ve kırpma için avantaj sağlayabilir; ancak düşük ışıkta asıl belirleyici sensör boyutu, lens kalitesi, diyafram, OIS ve görüntü işlemedir. Küçük sensörde 200 MP, büyük sensörlü iyi bir 50 MP'den kötü sonuç verebilir.",
      tip: "MP sayısına değil sensör boyutu (ör. 1/1.3″), OIS, diyafram ve gerçek örnek fotoğraflara bak.",
      example: "Örnek: “200 MP OIS” → yüksek çözünürlük; ama sensör ve lens de önemli.",
      tags: ["megapiksel", "mp", "kamera", "çözünürlük"],
    },
    {
      id: "sensor", category: "kamera", term: "Sensör boyutu (1/1.3″)",
      short: "Kamera sensörünün fiziksel büyüklüğüdür; ne kadar büyükse o kadar çok ışık toplar.",
      detail: "Sensör boyutu genelde inç kesriyle yazılır: 1/1.3″ büyük, 1/2.55″ daha küçüktür. Büyük sensör düşük ışıkta daha az gürültü, daha iyi dinamik aralık ve daha doğal bulanıklık (bokeh) sağlar. Ancak büyük sensör daha büyük kamera çıkıntısı ve ağırlık demektir.",
      tip: "Gece fotoğrafı önemliyse sensör boyutuna bak: 1/1.5″ ve altındaki kesirler (1/1.3″) daha büyük sensör demektir.",
      example: "Örnek: “50 MP, 1/1.3″, f/1.6, OIS” → büyük sensörlü güçlü ana kamera.",
      tags: ["sensör", "sensor", "kamera", "düşük ışık", "gece"],
    },
    {
      id: "diyafram", category: "kamera", term: "Diyafram (f/1.8)",
      short: "Kamera lensinin ışık geçiş açıklığıdır; f değeri küçüldükçe daha fazla ışık girer.",
      detail: "f/1.4, f/1.8 gibi değerler lensin ışık toplama yeteneğini gösterir. Küçük f sayısı (ör. f/1.4) düşük ışıkta avantaj ve daha sığ alan derinliği sağlar; büyük f sayısı (ör. f/2.4) daha az ışık alır. Lens kalitesi, sensör ve yazılım işleme diyafram kadar önemlidir.",
      tip: "Ana kamerada f/1.8 ve altı iyi sayılır; ancak sensör boyutuyla birlikte değerlendir.",
      example: "Örnek: “50 MP f/1.6 (wide)” → geniş diyaframlı ana kamera.",
      tags: ["diyafram", "aperture", "f", "kamera", "ışık"],
    },
    {
      id: "ois", category: "kamera", term: "OIS (optik görüntü sabitleme)",
      short: "Kamera lensini fiziksel olarak hareket ettirerek el titremesini azaltan donanımsal sabitleme sistemidir.",
      detail: "OIS, özellikle düşük ışıkta uzun pozlamada ve video çekiminde netliği artırır. Lens modülü jiroskopla birlikte hareket ederek titremeyi telafi eder. Ana kamerada OIS olması önemli bir kalite göstergesidir; telefoto lenste OIS de zoom netliği için değerlidir.",
      tip: "Kamera öncelikliysa ana kamerada mutlaka OIS ara; yalnızca yazılımsal EIS çoğu zaman yeterli olmaz.",
      example: "Örnek: “50 MP OIS” → optik sabitlemeli ana kamera.",
      tags: ["ois", "sabitleme", "titreme", "kamera", "video"],
    },
    {
      id: "eis", category: "kamera", term: "EIS (elektronik görüntü sabitleme)",
      short: "Görüntüyü kırpıp yazılımla hizalayarak titremeyi azaltan dijital sabitleme yöntemidir.",
      detail: "EIS ekstra donanım gerektirmez; video karelerini karşılaştırarak titremeyi yumuşatır. Genellikle görüntünün kenarlarından kırpma yapar ve bazı durumlarda görüntüyü yumuşatabilir. OIS ile birlikte kullanıldığında (hibrit) çok daha iyi video sabitleme sağlar.",
      tip: "Video çekimi öncelikliyse OIS + EIS birlikte olan modelleri tercih et; aşırı EIS kadrajı kırpabilir.",
      example: "Örnek: “OIS + EIS” → donanım + yazılım sabitleme.",
      tags: ["eis", "sabitleme", "video", "kamera"],
    },
    {
      id: "pdaf", category: "kamera", term: "PDAF / otomatik odak",
      short: "Faz farkı algılama ile hızlı ve isabetli odaklanma sağlayan otomatik odak teknolojisidir.",
      detail: "PDAF (Phase Detection Autofocus) sensördeki özel piksellerle lensin odak yönünü hızlıca bulur; hareketli nesnelerde ve düşük ışıkta avantaj sağlar. Günümüzde birçok kamera PDAF veya gelişmiş tüm piksel çift çekirdekli AF kullanır. Kontrast AF ise daha yavaş ama kesin olabilir; lazer AF kısa mesafede yardımcı olur.",
      tip: "Hareketli çocuk/evcil hayvan çekiyorsan hızlı PDAF ve iyi Af performansı önemli.",
      example: "Örnek: “PDAF, lazer AF” → hızlı odaklama.",
      tags: ["pdaf", "af", "odak", "otomatik odak", "kamera"],
    },
    {
      id: "telefoto", category: "kamera", term: "Telefoto lens",
      short: "Uzağı optik olarak yakınlaştıran, ana kameradan farklı odak uzaklığına sahip kamera modülü.",
      detail: "Telefoto lens genelde 2x, 3x, 5x veya 10x optik zoom sunar. Gerçek telefoto, portre ve uzak nesne çekimlerinde detay kaybını azaltır; dijital zoom gibi pikselleri kırpmaz. Telefoto lenste de OIS olması düşük ışıkta ve uzun zoom'da netliği artırır.",
      tip: "Sık zoom yapıyorsan gerçek telefoto lensi olan modele bak; reklamlardaki “100x” dijital zoom yanıltıcı olabilir.",
      example: "Örnek: “50 MP 5x optik telefoto” → 5 kat fiziksel yakınlaştırma.",
      tags: ["telefoto", "zoom", "kamera", "optik"],
    },
    {
      id: "periskop", category: "kamera", term: "Periskop lens",
      short: "Işığı prizma/ayna ile kıvırıp gövdenin içine yatay yerleştirilen uzun zoom lensidir.",
      detail: "Yüksek optik zoom (ör. 5x–10x) için lensin fiziksel uzunluğu gerekir; periskop tasarım ışığı 90 derece kıvırarak bunu telefon kalınlığına sığdırır. Genelde üst segment modellerde bulunur ve uzaktaki nesneleri kalite kaybı olmadan çekmeyi sağlar.",
      tip: "5x ve üzeri optik zoom önemliyse periskop telefoto lensli modellere bak.",
      example: "Örnek: “Periskop 10x optik zoom” → güçlü uzak çekim.",
      tags: ["periskop", "telefoto", "zoom", "kamera"],
    },
    {
      id: "optik-zoom", category: "kamera", term: "Optik zoom / dijital zoom",
      short: "Optik zoom lensle fiziksel büyütmedir; dijital zoom görüntüyü kırpıp yazılımla büyütür.",
      detail: "Optik zoom kalite kaybı yaşatmaz; dijital zoom ise sensördeki pikselleri kırptığı için zoom arttıkça detay azalır. Birçok telefon 2x–5x arasında lens + sensör kırpma + yapay zekâ birleşimi (hibrit zoom) kullanır. Bu iyi sonuç verebilir ama gerçek optik lensin avantajını tamamen karşılamaz.",
      tip: "Zoom öncelikliyse kaç katın gerçek optik olduğuna bak; “30x/100x” dijitaldir.",
      example: "Örnek: “3x optik, 30x dijital zoom”.",
      tags: ["zoom", "optik", "dijital", "kamera"],
    },
    {
      id: "ultra-genis", category: "kamera", term: "Ultra geniş kamera",
      short: "Çok geniş görüş açısıyla manzara, grup fotoğrafı ve kalabalık sahneleri tek kareye sığdıran yardımcı lens.",
      detail: "Ultra geniş lensler genelde 0.5x–0.6x eşdeğer görüş açısı sunar. Kalitesi ana kameradan düşüktür; sensör boyutu, çözünürlüğü ve otomatik odak olup olmaması önemlidir. Bazı modellerde ultra geniş lens makro çekim için de kullanılır. Kenarlarda bozulma ve düşük ışık performansı sık görülen zayıf noktalardır.",
      tip: "Manzara ve grup fotoğrafı çekiyorsan ultra genişin MP'sine ve AF desteğine bak.",
      example: "Örnek: “12 MP ultra geniş, 120°”.",
      tags: ["ultra geniş", "ultrawide", "kamera", "manzara"],
    },
    {
      id: "makro-derinlik", category: "kamera", term: "Makro / derinlik sensörü",
      short: "Genelde 2 MP olan yardımcı modüller; makro çok yakın çekim veya portre bulanıklığı için kullanılır.",
      detail: "Birçok bütçe telefonunda 2 MP makro ve 2 MP derinlik sensörü pazarlama amaçlı eklenir; kaliteleri sınırlıdır. Derinlik sensörü portre modunda arka planı bulanıklaştırmaya yardımcı olur, ancak yazılım bunu tek kamerayla da yapabilir. Gerçek makro deneyimi için iyi bir ultra geniş lens veya yüksek çözünürlüklü makro kamera gerekir.",
      tip: "Kamera sayısına kanma; 2 MP makro/derinlik modülleri kaliteyi pek artırmaz.",
      example: "Örnek: “50 MP ana + 8 MP ultra geniş + 2 MP makro + 2 MP derinlik”.",
      tags: ["makro", "derinlik", "portre", "kamera", "yardımcı"],
    },
    {
      id: "pixel-binning", category: "kamera", term: "Pixel binning",
      short: "Birden fazla küçük pikseli birleştirerek daha büyük ve daha ışık toplayan piksel oluşturma tekniği.",
      detail: "Yüksek MP'li sensörler normalde 4 veya 9 pikseli birleştirip 12–25 MP'lik fotoğraf üretir. Bu sayede daha az gürültü ve daha iyi dinamik aralık elde edilir. Tam çözünürlük modu daha fazla detay verebilir ama dosya boyutu büyür ve düşük ışıkta gürültü artar.",
      tip: "Gece ve günlük çekimlerde varsayılan mod genelde daha iyidir; yüksek MP'yi gündüz manzara için dene.",
      example: "Örnek: “200 MP sensör, 16-in-1 binning ile 12.5 MP çıktı”.",
      tags: ["pixel binning", "mp", "sensör", "kamera", "gece"],
    },
    {
      id: "gece-modu", category: "kamera", term: "Gece modu",
      short: "Düşük ışıkta birden fazla kareyi birleştirip parlaklık ve detayı artıran hesaplamalı fotoğrafçılık modu.",
      detail: "Gece modu farklı pozlama süreleriyle birçok fotoğraf çeker, bunları hizalar ve gürültüyü azaltır. Bu sırada hareketli nesnelerde hayalet görüntü veya fazla yumuşatılmış detaylar oluşabilir. Yeni modellerde yapay zekâ destekli netleştirme daha agresif olabilir; metin ve dokularda yapay görünüm görebilirsin.",
      tip: "Gece modunda telefonu sabit tut; hareketli sahnelerde daha kısa pozlama tercih et.",
      example: "Örnek: “Gece modu / Night mode” → düşük ışıkta çok kareli çekim.",
      tags: ["gece modu", "night mode", "kamera", "düşük ışık", "hesaplamalı"],
    },
    {
      id: "video-cozunurluk", category: "kamera", term: "4K60 / 8K video",
      short: "Videonun çözünürlüğü ve saniyedeki kare sayısı (fps). 4K60 akıcı ve nettir; 8K çok yüksek detay sunar.",
      detail: "4K (2160p) video 1080p'den dört kat daha fazla piksel içerir. 60fps akıcı hareket ve yavaşlatma avantajı sağlar. 8K ise çok büyük dosya, yüksek ısı ve genelde 24/30fps sınırı demektir; sosyal medyada sıkıştırıldığı için fark çoğu zaman kaybolur. OIS/EIS ve mikrofon kalitesi de video deneyimini etkiler.",
      tip: "Pratikte iyi 4K60 + optik sabitleme, 8K'dan daha kullanışlıdır.",
      example: "Örnek: “4K@60fps, 1080p@240fps” → akıcı video ve ağır çekim.",
      tags: ["4k", "8k", "video", "fps", "kamera"],
    },

    /* ------------------------------ Batarya & Şarj ------------------------------ */
    {
      id: "mah", category: "pil", term: "mAh (batarya kapasitesi)",
      short: "Bataryanın depoladığı elektrik yükünü gösteren kapasite birimi; yüksek değer genelde daha uzun ömür demek.",
      detail: "5000 mAh, 6000 mAh gibi değerler pilin enerji kapasitesini gösterir. Ancak gerçek kullanım süresi yalnızca mAh'a bağlı değildir; ekran boyutu/parlaklığı, çipset verimliliği, yazılım ve şebeke koşulları da belirleyicidir. Aynı mAh değerine sahip iki telefondan verimli olan daha uzun dayanabilir.",
      tip: "mAh'ı ekran, çipset ve bağımsız aktif kullanım testleriyle birlikte değerlendir.",
      example: "Örnek: “6000 mAh” → büyük batarya; ama ağırlık ve kalınlık da artabilir.",
      tags: ["mah", "batarya", "pil", "kapasite"],
    },
    {
      id: "batarya-kimyasi", category: "pil", term: "Li-ion / Li-Po / Si/C batarya",
      short: "Telefonlarda kullanılan lityum tabanlı batarya türleri. Si/C, daha yüksek kapasite için silikon-karbon katot kullanır.",
      detail: "Li-ion ve Li-Po (lityum polimer) yaygın lityum bataryalardır; enerji yoğunluğu ve hafiflikleri avantajdır. Yeni nesil Si/C (silikon-karbon) bataryalar aynı hacimde daha yüksek kapasite sunar; son yıllarda 6000–8000 mAh telefonlarda görülür. Pil kimyası ömrü, şarj hızı ve sıcaklık davranışını etkiler.",
      tip: "Yeni model alırken batarya kimyası ve şarj yönetimi hakkında üretici açıklamalarına bak.",
      example: "Örnek: “Si/C Li-Ion 7000 mAh” → yeni nesil yüksek kapasiteli batarya.",
      tags: ["li-ion", "li-po", "si/c", "batarya", "pil"],
    },
    {
      id: "sarj-watt", category: "pil", term: "Şarj gücü (W)",
      short: "Şarj adaptörünün ve telefonun desteklediği en yüksek şarj gücüdür; yüksek watt daha hızlı şarj demektir.",
      detail: "Watt değeri yüksek olsa da telefon her zaman bu güçte şarj olmaz; pil boşken en yüksek hıza çıkar, %80 sonrası yavaşlar. Yüksek güç genelde daha fazla ısı üretir. 25W–45W günlük kullanım için yeterliyken 65W–120W çok daha kısa sürede şarj sağlar. Adaptör ve kablonun da uyumlu olması gerekir.",
      tip: "Sadece W değerine değil, kaç dakikada %50'ye ulaştığına ve şarj sırasındaki sıcaklığa bak.",
      example: "Örnek: “80W kablolu” → destekleyen adaptörle hızlı şarj.",
      tags: ["watt", "şarj", "hızlı şarj", "pil"],
    },
    {
      id: "usb-pd-pps", category: "pil", term: "USB PD / PPS",
      short: "Telefon ve adaptörün şarj gücünü güvenli şekilde müzakere etmesini sağlayan standartlardır.",
      detail: "USB Power Delivery (PD) yaygın evrensel şarj standardıdır; PPS ise programlanabilir güç kaynağı ile gerilim/akımı ince ayar yaparak daha verimli şarj sağlar. Bu standartları destekleyen telefonlar üçüncü taraf uyumlu adaptörlerle de iyi çalışabilir. Aksi halde yalnızca düşük güçte şarj olabilir.",
      tip: "Yeni telefon alırken USB PD/PPS desteğine bak; farklı marka adaptörlerle uyumluluğu artırır.",
      example: "Örnek: “USB PD 3.1, PPS” → geniş adaptör uyumluluğu.",
      tags: ["usb pd", "pps", "şarj", "standart", "adaptör"],
    },
    {
      id: "kablosuz-sarj", category: "pil", term: "Kablosuz şarj",
      short: "Qi/MagSafe standartlarıyla kablo olmadan şarj etme özelliği; genelde kablolu şarjdan yavaştır.",
      detail: "Kablosuz şarj bobinle enerji aktarır; verim daha düşük olduğu için ısı artabilir. 15W–50W arası hızlar görülebilir. Manyetik hizalama (MagSafe/Qi2) kaybı azaltır. Kablosuz şarj amiral gemisi telefonlarda yaygın, bütçe modellerde genelde yoktur.",
      tip: "Kablosuz şarj istiyorsan standart (Qi/Qi2) ve watt değerine bak; kaliteli stand kullan.",
      example: "Örnek: “25W kablosuz şarj” → destekleyen standla hızlı kablosuz şarj.",
      tags: ["kablosuz şarj", "qi", "magsafe", "pil"],
    },
    {
      id: "ters-sarj", category: "pil", term: "Ters kablosuz şarj",
      short: "Telefonun kendi bataryasını kullanarak kulaklık, saat veya başka telefonu kablosuz şarj etmesi.",
      detail: "Ters kablosuz şarj genelde 4.5W–10W gibi düşük güçte çalışır; acil durumlarda küçük cihazları şarj etmek için kullanışlıdır. Telefonun pilini hızla tüketebilir ve ısı üretebilir. Bazı modellerde kablolu ters şarj da bulunur.",
      tip: "Bu özellik bir bonus say; pil sağlığı için sürekli kullanmaktan kaçın.",
      example: "Örnek: “4.5W ters kablosuz şarj” → kulaklık/saat şarjı için pratik.",
      tags: ["ters şarj", "reverse", "kablosuz", "pil"],
    },
    {
      id: "dongu", category: "pil", term: "Şarj döngüsü ve pil sağlığı",
      short: "Bir şarj döngüsü bataryanın toplam kapasitesinin %100'ünü kullanmaktır; pil sağlığı zamanla düşer.",
      detail: "Pil sağlığı, bataryanın başlangıç kapasitesine göre kalan kapasitesini gösterir. Lityum iyon piller her döngüde biraz yaşlanır; ısı, sürekli %100'de kalmak ve derin deşarj bu süreci hızlandırır. Genelde %80 altına düşen pil sağlığı daha sık şarj ihtiyacı doğurur.",
      tip: "Ayarlarda pil sağlığına bak; %80'in altına düşünce batarya değişimini düşünebilirsin.",
      example: "Örnek: “500 şarj döngüsü sonrası %80 kapasite” → üretici beklentisi.",
      tags: ["pil sağlığı", "döngü", "batarya", "yaşlanma"],
    },
    {
      id: "aktif-kullanim", category: "pil", term: "Aktif kullanım skoru",
      short: "GSMArena'nın web taraması, video ve oyun gibi senaryolarla ölçtüğü tahmini günlük pil ömrü puanıdır.",
      detail: "Bu skor, telefonun ekran açıkken farklı iş yüklerinde ne kadar dayandığını saat cinsinden ifade eder. Gerçek kullanım ağ, parlaklık, uygulama ve ısıya göre değişir; yine de modeller arası karşılaştırma için mAh'tan daha anlamlı olabilir. En İyi Tel puanlamasında da kullanılır.",
      tip: "Pil ömrü öncelikliyse mAh yerine aktif kullanım testi ve bağımsız incelemelerdeki ekran süresine bak.",
      example: "Örnek: “Active use score 16:30h” → yaklaşık 16,5 saat karma kullanım.",
      tags: ["aktif kullanım", "pil", "gsmarena", "test", "batarya"],
    },

    /* -------------------------------- Bağlantı -------------------------------- */
    {
      id: "5g", category: "baglanti", term: "5G",
      short: "Dördüncü nesil sonrası mobil ağ standardı; yüksek hız ve düşük gecikme sunar, kapsama bölgeye göre değişir.",
      detail: "5G, 4G'ye göre daha yüksek veri hızı ve daha düşük gecikme sağlar. Ancak gerçek deneyim operatörün kapsamasına, bantlara ve baz istasyonu yoğunluğuna bağlıdır. Bazı ülkelerde 5G hâlâ sınırlıdır; telefon 5G desteklese bile 4G'de çalışabilir. 5G bazen pil tüketimini bir miktar artırabilir.",
      tip: "Yaşadığın bölgede operatörün 5G kapsamasını kontrol et; uzun vadeli kullanım için 5G'li model daha geleceğe dönük.",
      example: "Örnek: “5G (sub-6 GHz)” → yaygın 5G bandı desteği.",
      tags: ["5g", "şebeke", "internet", "bağlantı"],
    },
    {
      id: "4g-lte", category: "baglanti", term: "4G / LTE",
      short: "Günümüzde en yaygın mobil internet standardı; çoğu günlük iş için yeterli hız sunar.",
      detail: "4G LTE, video izleme, sosyal medya, harita ve görüntülü görüşme gibi işlerin büyük kısmını rahatça karşılar. Kapsama alanı 5G'den çok daha geniştir ve pil tüketimi genelde daha düşüktür. 4G destekli bir telefon, 5G olmayan bölgelerde sorunsuz çalışır.",
      tip: "Bütçe telefonlarında 4G genelde yeterlidir; 5G şart değilse fiyattan tasarruf edebilirsin.",
      example: "Örnek: “4G LTE, VoLTE” → geniş kapsamalı mobil internet ve sesli görüşme.",
      tags: ["4g", "lte", "volte", "bağlantı", "internet"],
    },
    {
      id: "wifi", category: "baglanti", term: "Wi-Fi 6 / 6E / 7",
      short: "Yeni nesil kablosuz internet standartları; daha yüksek hız, daha az gecikme ve kalabalık ağlarda daha iyi bağlantı sağlar.",
      detail: "Wi-Fi 6 (802.11ax) özellikle çok sayıda cihazın bağlı olduğu evlerde verimliliği artırır. Wi-Fi 6E 6 GHz bandını ekler; Wi-Fi 7 ise daha yüksek hız ve çoklu bağlantı (MLO) getirir. Faydadan yararlanmak için router'ın da aynı standardı desteklemesi gerekir.",
      tip: "Router'ın eskiyse telefonun Wi-Fi 7 desteği tek başına fark yaratmaz; ikisini birlikte değerlendir.",
      example: "Örnek: “Wi-Fi 7, dual-band” → yeni nesil kablosuz standart.",
      tags: ["wifi", "wi-fi", "6e", "7", "router", "bağlantı"],
    },
    {
      id: "bluetooth", category: "baglanti", term: "Bluetooth 5.x",
      short: "Kulaklık, saat ve aksesuarlarla kısa mesafeli kablosuz bağlantı standardı; yeni sürümler daha verimli ve stabil.",
      detail: "Bluetooth 5.3/5.4 daha düşük güç tüketimi, daha iyi bağlantı ve LE Audio gibi yeni ses özellikleri sunar. Bazı telefonlar aptX, LDAC gibi yüksek kaliteli ses codec'lerini de destekler. Sürüm kadar anten tasarımı ve codec uyumu da deneyimi etkiler.",
      tip: "Kablosuz kulaklık kullanıyorsan telefonun desteklediği Bluetooth codec'lerine (LDAC, aptX, AAC) bak.",
      example: "Örnek: “Bluetooth 5.4, aptX HD, LDAC”.",
      tags: ["bluetooth", "5.4", "ldac", "aptx", "bağlantı"],
    },
    {
      id: "nfc", category: "baglanti", term: "NFC",
      short: "Kısa mesafeli kablosuz iletişim; temassız ödeme, kart okuma ve hızlı eşleştirme için kullanılır.",
      detail: "NFC (Near Field Communication) birkaç santimetre mesafede veri alışverişi yapar. Türkiye'de temassız ödeme (Google Pay vb.), toplu taşıma kartı okuma ve hızlı eşleştirme için kullanılır. Her bütçe telefonunda bulunmayabilir; özellikle giriş segmentte kontrol etmek gerekir.",
      tip: "Temassız ödeme kullanacaksan ürün özelliklerinde NFC olduğundan emin ol.",
      example: "Örnek: “NFC (market bağımlı)” → bölgeye göre ödeme desteği değişebilir.",
      tags: ["nfc", "temassız", "ödeme", "bağlantı"],
    },
    {
      id: "gnss", category: "baglanti", term: "GPS / GNSS ve çift bant (L1+L5)",
      short: "Uydu tabanlı konumlandırma sistemidir; çift bant L1+L5 daha hassas ve şehirde daha stabil konum sağlar.",
      detail: "GNSS; GPS (ABD), GLONASS (Rusya), Galileo (AB) ve BeiDou (Çin) gibi sistemlerin ortak adıdır. Çift bant (L1+L5) alıcılar binalar arasında ve yüksek yapılarda daha az sapma gösterir. Navigasyon ve harita kullanıyorsan önemli bir özelliktir.",
      tip: "Sık navigasyon kullanıyorsan çift bant (dual-band) GPS desteğine bak.",
      example: "Örnek: “GPS (L1+L5), GLONASS, Galileo, BeiDou”.",
      tags: ["gps", "gnss", "l1", "l5", "navigasyon", "konum"],
    },
    {
      id: "usb-c", category: "baglanti", term: "USB-C (USB 2.0 / 3.x)",
      short: "Günümüz telefonlarının evrensel şarj ve veri kablosu girişi; veri hızı sürüme göre değişir.",
      detail: "USB-C simetrik ve dayanıklı bir konektördür; şarj, veri transferi ve görüntü çıkışı için kullanılabilir. Ancak her USB-C aynı değildir: USB 2.0 yavaş veri aktarımı sunarken USB 3.2/4 çok daha hızlıdır. Video çıkışı (DisplayPort) ve yüksek watt şarj da her modelde olmayabilir.",
      tip: "Dosya transferi veya harici ekran kullanacaksan USB sürümünü ve görüntü çıkışı desteğini kontrol et.",
      example: "Örnek: “USB-C 3.2, OTG, DisplayPort” → hızlı veri + görüntü çıkışı.",
      tags: ["usb-c", "type-c", "veri", "şarj", "bağlantı"],
    },
    {
      id: "esim", category: "baglanti", term: "eSIM",
      short: "Fiziksel SIM kart olmadan operatör profilini cihaza dijital olarak indirmeyi sağlayan SIM türü.",
      detail: "eSIM telefonun içine gömülü bir çiptir; operatör QR kod veya uygulama üzerinden profil yükler. Seyahatte yerel eSIM paketleri pratik olabilir ve iki hattı (biri fiziksel, biri eSIM) aynı anda kullanmak mümkündür. Bazı operatörlerde destek, cihaz değiştirme veya aktivasyon süreçleri sınırlı olabilir.",
      tip: "Sık seyahat ediyorsan eSIM avantajlı; satın almadan önce operatörünün eSIM desteğini doğrula.",
      example: "Örnek: “Dual SIM (nano + eSIM)”.",
      tags: ["esim", "sim", "operatör", "seyahat", "bağlantı"],
    },
    {
      id: "uwb", category: "baglanti", term: "UWB",
      short: "Ultra geniş bant teknolojisi; santimetre hassasiyetinde konum ve yön bulma sağlar.",
      detail: "UWB (Ultra-Wideband) kısa mesafede çok hassas mesafe ölçümü yapar. Akıllı anahtar (dijital araç anahtarı), kayıp cihaz bulma ve yakındaki cihazlarla hızlı paylaşım için kullanılır. Genelde amiral gemisi modellerde bulunur ve ekosistem desteği gerektirir.",
      tip: "UWB bir zorunluluk değil; akıllı ev/araç ekosistemi kullanıyorsan avantaj sağlar.",
      example: "Örnek: “UWB desteği” → hassas konum ve dijital anahtar.",
      tags: ["uwb", "ultra wideband", "konum", "bağlantı"],
    },
    {
      id: "jack", category: "baglanti", term: "3.5 mm kulaklık girişi",
      short: "Kablolu kulaklık takılabilen fiziksel ses çıkışıdır; birçok amiral gemisinde artık bulunmaz.",
      detail: "3.5 mm giriş kablolu kulaklıkları şarj etmeden ve gecikmesiz kullanmayı sağlar. Birçok amiral gemisi telefon bu girişi kaldırıp Bluetooth veya USB-C'ye yöneldi; bütçe ve orta segment modellerde hâlâ yaygındır. Ses kalitesi telefonun DAC'ına ve kulaklığa bağlıdır.",
      tip: "Kablolu kulaklık kullanıyorsan bu girişi olan modelleri tercih et veya USB-C adaptörünü hesaba kat.",
      example: "Örnek: “3.5 mm jack + stereo hoparlör”.",
      tags: ["3.5mm", "kulaklık", "jack", "ses", "bağlantı"],
    },

    /* ------------------------------ Dayanıklılık ------------------------------ */
    {
      id: "ip", category: "dayaniklilik", term: "IP67 / IP68 / IP69",
      short: "Toz ve suya dayanıklılık derecesidir. İlk hane toz, ikinci hane su korumasını gösterir.",
      detail: "IP68 genelde belirli derinlikte (ör. 1.5 m) ve sürede (ör. 30 dk) tatlı suya dayanıklılık anlamına gelir. IP69 yüksek basınçlı sıcak su püskürtmeye karşı dayanıklılığı ifade eder. Bu testler tatlı su ve laboratuvar koşullarındadır; deniz suyu, klor, sabun, sıcak duş buharı ve hasarlı contalar korumayı bozabilir. Sıvı teması çoğu üreticide garanti dışıdır.",
      tip: "IP68'i sigorta gibi görme; suya düşen telefonu kapat, kurut ve şarj portu kuru değilse şarja takma.",
      example: "Örnek: “IP68 + MIL-STD-810H” → su/toz ve askeri dayanıklılık testleri.",
      tags: ["ip68", "ip67", "ip69", "su", "toz", "dayanıklılık"],
    },
    {
      id: "mil-std", category: "dayaniklilik", term: "MIL-STD-810H",
      short: "ABD askeri standartlarına dayanan dayanıklılık testlerine (düşme, sıcaklık, titreşim) uyumluluk göstergesidir.",
      detail: "MIL-STD-810H; sıcaklık, nem, toz, titreşim ve düşme gibi koşullarda cihazın dayanıklılığını test eden bir standarttır. Üreticiler genelde standardın tamamını değil belirli testleri uygular; bu yüzden etiket tek başına kırılmazlık garantisi değildir. Dayanıklı telefonlarda sık görülür.",
      tip: "MIL-STD etiketi ekstra güven verir ama darbeye karşı tam koruma değildir; kılıf kullanmak yine önemli.",
      example: "Örnek: “MIL-STD-810H sertifikalı” → dayanıklılık testleri.",
      tags: ["mil-std", "dayanıklılık", "askeri", "düşme", "sağlam"],
    },
    {
      id: "gorilla", category: "dayaniklilik", term: "Gorilla Glass / Victus",
      short: "Corning'in telefon ekranları için ürettiği temperli cam ailesi; çizilmeye ve darbeye karşı dayanıklıdır.",
      detail: "Gorilla Glass, Victus ve Victus 2 gibi sürümler darbeye dayanıklılık ve çizilme direncini artırır. Ancak hiçbir cam tamamen çizilmez veya kırılmaz değildir; kum, kuvars ve sert yüzeyler çizebilir, yüksek düşüşler kırabilir. Ekran koruyucu ve kılıf hâlâ en etkili korumadır.",
      tip: "Cihazın cam sürümüne bak ama güvenlik için ekran koruyucu kullanmaktan vazgeçme.",
      example: "Örnek: “Gorilla Glass Victus 2” → güncel dayanıklı cam.",
      tags: ["gorilla glass", "victus", "cam", "ekran", "dayanıklılık"],
    },
    {
      id: "govde", category: "dayaniklilik", term: "Titanyum / alüminyum / plastik gövde",
      short: "Telefon kasasının malzemesi; ağırlık, hissiyat, ısı dağılımı ve dayanıklılığı etkiler.",
      detail: "Titanyum hafif ve sağlamdır; genelde üst segmentlerde kullanılır. Alüminyum hafif, hafif çizilebilir ve iyi ısı iletir. Plastik daha ekonomik ve darbeye toleranslıdır ama premium hissi daha düşüktür. Cam arka yüzeyler kablosuz şarjı destekler ancak daha kırılgandır. Malzeme kadar conta, menteşe ve iç yapı da dayanıklılığı belirler.",
      tip: "Malzeme önemli ama kılıf ve düşürme alışkanlığı daha belirleyici; ağırlık hissini de mağazada dene.",
      example: "Örnek: “Titanyum çerçeve + mat cam arka”.",
      tags: ["titanyum", "alüminyum", "plastik", "gövde", "malzeme"],
    },
    {
      id: "agirlik", category: "dayaniklilik", term: "Ağırlık ve kalınlık",
      short: "Telefonun gram ve milimetre cinsinden fiziksel boyutları; tek elle kullanım ve konforu etkiler.",
      detail: "180 g altı telefonlar hafif, 200–220 g üzeri ağır kabul edilir. Katlanabilir ve büyük bataryalı modeller genelde daha ağır ve kalındır. Kalınlık yalnızca görünüm değil, el ergonomisi ve kamera çıkıntısı için de önemlidir. Ağırlık dağılımı da hissedilen ağırlığı değiştirebilir.",
      tip: "Uzun süre tek elle kullanıyorsan 190 g altı ve 8 mm civarı modelleri tercih et.",
      example: "Örnek: “192 g, 8.2 mm” → orta-ağır, ince sayılabilecek gövde.",
      tags: ["ağırlık", "kalınlık", "gram", "ergonomi", "boyut"],
    },

    /* --------------------------------- Yazılım --------------------------------- */
    {
      id: "android", category: "yazilim", term: "Android sürümü",
      short: "Google'ın mobil işletim sistemi; sürüm numarası yeni özellikler ve güvenlik güncellemelerini gösterir.",
      detail: "Android açık kaynaklıdır ve birçok üretici kendi arayüzüyle (One UI, HyperOS, ColorOS vb.) kullanır. Sürüm numarası (Android 15, 16 gibi) yeni API'ler ve özellikler getirir; ama asıl güvenlik güncellemelerinin düzenli gelmesi daha kritiktir. Bazı üreticiler 7 yıla kadar güncelleme taahhüdü verir.",
      tip: "Ürün sayfasındaki Android sürümüne ve kaç yıl güncelleme sözü verildiğine birlikte bak.",
      example: "Örnek: “Android 16, 7 yıl güncelleme”.",
      tags: ["android", "işletim sistemi", "yazılım", "güncelleme"],
    },
    {
      id: "ios", category: "yazilim", term: "iOS",
      short: "Apple'ın yalnızca iPhone ve iPad'lerde çalışan mobil işletim sistemi; güncellemeler genelde uzun yıllar sürer.",
      detail: "iOS kapalı ekosistem yapısıyla güvenlik ve tutarlılık sunar; iPhone, iPad, Mac ve Apple Watch arasında yakın entegrasyon sağlar. Apple genelde eski modellere 5–7 yıl güncelleme verir. Özelleştirme ve üçüncü taraf uygulama yükleme konusunda Android'e göre daha kısıtlıdır.",
      tip: "Ekosistem uyumu ve uzun güncelleme öncelikliyse iOS güçlü bir tercih; özelleştirme önemliyse Android'e bak.",
      example: "Örnek: “iOS 27” → güncel iPhone işletim sistemi.",
      tags: ["ios", "iphone", "apple", "işletim sistemi", "yazılım"],
    },
    {
      id: "guncelleme-taahhudu", category: "yazilim", term: "Güncelleme taahhüdü (OS / güvenlik)",
      short: "Üreticinin kaç yıl boyunca yeni işletim sistemi ve güvenlik yaması vereceğini belirtir.",
      detail: "İki ayrı süre olabilir: ana OS sürüm güncellemesi (ör. Android 16'dan 17'ye) ve güvenlik yaması. Uzun güvenlik desteği cihazın güvenli kalmasını sağlar; bankacılık uygulamaları ve yeni API'ler için de önemlidir. Amiral gemilerinde 5–7 yıl yaygınlaşırken bütçe modellerinde genelde 2–4 yıldır.",
      tip: "Uzun süre kullanacaksan “kaç yıl OS + kaç yıl güvenlik yaması” yazdığına bak; sadece “güncelleme alır” ifadesine güvenme.",
      example: "Örnek: “4 yıl OS + 5 yıl güvenlik güncellemesi”.",
      tags: ["güncelleme", "destek", "güvenlik", "yazılım", "taahhüt"],
    },
    {
      id: "arayuz", category: "yazilim", term: "One UI / HyperOS / ColorOS gibi arayüzler",
      short: "Üreticilerin Android üzerine eklediği görünüm, özellik ve optimizasyon katmanıdır.",
      detail: "Samsung One UI, Xiaomi HyperOS (eski MIUI), Oppo ColorOS, OnePlus OxygenOS, Honor MagicOS ve Google Pixel deneyimi farklı arayüz örnekleridir. Kimi arayüzler özelleştirme ve ek özellikler sunar, kimileri sade ve akıcıdır. Arayüz kalitesi güncelleme hızını, pil optimizasyonunu ve reklam/gereksiz uygulama miktarını etkiler.",
      tip: "Arayüz zevk meselesi; inceleme videolarında akıcılık, bildirimler ve gereksiz uygulamaları kontrol et.",
      example: "Örnek: “Android 16 + One UI 8”.",
      tags: ["arayüz", "one ui", "hyperos", "coloros", "oxygenos", "magicos"],
    },
    {
      id: "microsd", category: "yazilim", term: "microSD kart yuvası",
      short: "Hafıza kartı takılarak depolama alanını artırmayı sağlayan yuvadır; günümüzde amiral gemilerinde nadirdir.",
      detail: "microSD kart fotoğraf, video ve müzik arşivi için ucuz depolama sağlar. Ancak kartlar dahili UFS depolamadan çok daha yavaştır; uygulama ve oyun kurulumu çoğu cihazda desteklenmez. Bazı yuvalar SIM kartla paylaşımlıdır (hibrit SIM/microSD).",
      tip: "Depolama ihtiyacın varsa 128/256 GB dahili modeli tercih et; microSD'yi arşiv için ek olarak gör.",
      example: "Örnek: “Dual SIM + microSD (hibrit)” → SIM veya kart için ortak yuva.",
      tags: ["microsd", "hafıza kartı", "depolama", "sim", "yuva"],
    },
    {
      id: "bloatware", category: "yazilim", term: "Bloatware",
      short: "Kullanıcının ihtiyaç duymadığı, silinmesi zor önceden yüklenmiş uygulamalar ve servislerdir.",
      detail: "Bloatware bazen pil ve depolama tüketir, bazen reklam gösterir. Üretici ve operatör uygulamaları bu kapsamda olabilir. Bazı markalar temiz Android deneyimi sunarken bazıları kendi uygulama mağazası, tarayıcı ve reklam platformlarını yükler. Çoğu devre dışı bırakılabilir veya kaldırılabilir.",
      tip: "İncelemelerde yazılım temizliğine ve reklam içerip içermediğine bak; kullanmadığın uygulamaları devre dışı bırak.",
      example: "Örnek: “Reklamsız, temiz Android 16”.",
      tags: ["bloatware", "gereksiz uygulama", "reklam", "yazılım"],
    },
    {
      id: "bootloader", category: "yazilim", term: "Bootloader / Root",
      short: "Bootloader cihazın açılış yazılımını yükleyen sistemdir; root ise kullanıcıya en yüksek sistem yetkisini verir.",
      detail: "Bootloader kilidi açık olan cihazlara farklı ROM'lar yüklenebilir; root ile sistem dosyalarına erişim elde edilir. Ancak bu işlemler garanti kapsamını geçersiz kılabilir, bankacılık uygulamaları ve bazı oyunlar root'lu cihazları engelleyebilir, güvenlik riskini artırır. Çoğu kullanıcı için gerekli değildir.",
      tip: "Günlük kullanıcıysan root'a ihtiyacın yok; bootloader kilidini açmak güvenlik ve garanti riski taşır.",
      example: "Örnek: “Bootloader kilidi açılabilir” → özelleştirme meraklılarına yönelik.",
      tags: ["bootloader", "root", "rom", "yazılım", "güvenlik"],
    },

    /* ----------------------------------- Ses ----------------------------------- */
    {
      id: "stereo", category: "ses", term: "Stereo hoparlör",
      short: "Sağ ve sol olmak üzere iki ayrı hoparlörden ses veren kurulum; mono tek hoparlörden belirgin olarak daha iyidir.",
      detail: "Stereo hoparlörler video ve oyunlarda yön hissi ve daha dolgun ses sağlar. Genelde biri alt kenarda, biri ekran üstü kulaklık bölgesinde olur. Hoparlörün ses seviyesi (dB) ve bas kalitesi modelden modele değişir; stereo yazması tek başına mükemmel ses demek değildir.",
      tip: "Video izliyorsan stereo hoparlör ara; ses seviyesi için bağımsız hoparlör testlerine bak.",
      example: "Örnek: “Stereo hoparlör, Dolby Atmos”.",
      tags: ["stereo", "hoparlör", "ses", "müzik", "video"],
    },
    {
      id: "dolby-atmos", category: "ses", term: "Dolby Atmos",
      short: "Sesi üç boyutlu olarak konumlandırmaya çalışan surround ses formatıdır.",
      detail: "Dolby Atmos, destekleyen içeriklerde ve hoparlörlerde sesi yalnızca sağ/sol değil yükseklik dahil farklı yönlerden duyurmayı hedefler. Telefon hoparlörlerinde etkisi sınırlıdır ama kulaklıkla daha belirgin olabilir. İçerik, uygulama ve cihaz desteği gerekir.",
      tip: "Kulaklıkla film izliyorsan Dolby Atmos desteği bonus; asıl kalite iyi sürücüler ve hoparlörden gelir.",
      example: "Örnek: “Stereo + Dolby Atmos”.",
      tags: ["dolby", "atmos", "ses", "surround"],
    },
    {
      id: "hires", category: "ses", term: "Hi-Res Audio / LDAC",
      short: "Yüksek çözünürlüklü ses ve kayıpsıza yakın kablosuz ses aktarımı için desteklenen ses teknolojileridir.",
      detail: "Hi-Res Audio, CD kalitesinin üzerindeki ses dosyalarını işleyebilmeyi ifade eder. LDAC (Sony) ve aptX Adaptive gibi Bluetooth codec'leri kablosuz kulaklığa daha yüksek bit hızıyla ses gönderir. Faydadan yararlanmak için hem telefonun hem kulaklığın aynı codec'i desteklemesi gerekir.",
      tip: "Kablosuz ses kalitesine önem veriyorsan hem telefonun hem kulaklığın LDAC/aptX uyumuna bak.",
      example: "Örnek: “24-bit/192kHz Hi-Res, LDAC, aptX HD”.",
      tags: ["hi-res", "ldac", "aptx", "ses", "kulaklık"],
    },
    {
      id: "lufs", category: "ses", term: "LUFS (hoparlör ses seviyesi)",
      short: "GSMArena'nın hoparlörü sabit bir ses seviyesinde ölçtüğü ortalama ses yüksekliği birimidir; yüksek (daha az negatif) daha gürültülü demektir.",
      detail: "LUFS (Loudness Units Full Scale) insan kulağının algıladığı ses yüksekliğini ölçer. Testlerde örneğin -24 LUFS, -18 LUFS'tan daha sessizdir. Hoparlörün sadece yüksek ses vermesi değil, bozulmadan ve dengeli ses vermesi de önemlidir. Bazı modellerde ses seviyesi yüksek olsa da bas zayıf olabilir.",
      tip: "Hoparlör karşılaştırırken LUFS/dB ölçümüne ve bozulma yorumlarına birlikte bak.",
      example: "Örnek: “Hoparlör: -24.5 LUFS” → ortalama bir ses seviyesi.",
      tags: ["lufs", "hoparlör", "ses", "gsmarena", "test"],
    },
    {
      id: "titreşim", category: "ses", term: "X eksenli lineer titreşim motoru",
      short: "Telefonun daha hassas, sessiz ve kontrollü titreşim üretmesini sağlayan gelişmiş titreşim motoru türüdür.",
      detail: "Eski döner (ERM) motorlara göre X eksenli lineer motorlar daha hızlı tepki verir ve farklı dokunsal geri bildirimler üretebilir. Klavye yazarken veya bildirimlerde daha “premium” his verir. Genelde amiral gemisi telefonlarda bulunur; bütçe modellerde daha basit motorlar kullanılır.",
      tip: "Dokunsal geri bildirim önemsiyorsan incelemelerde titreşim motoru türüne ve klavye hissine bak.",
      example: "Örnek: “X eksenli lineer titreşim motoru”.",
      tags: ["titreşim", "haptic", "motor", "ses", "geri bildirim"],
    },
  ];

  const TR_MAP = { "İ": "i", "I": "i", "ı": "i", "Ğ": "g", "ğ": "g", "Ü": "u", "ü": "u", "Ş": "s", "ş": "s", "Ö": "o", "ö": "o", "Ç": "c", "ç": "c" };
  function normalize(text) {
    return String(text || "")
      .replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_MAP[c] || c)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function filterTerms(list, { query = "", category = "all" } = {}) {
    const source = Array.isArray(list) ? list : TERMS;
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return source.filter((t) => {
      if (category && category !== "all" && t.category !== category) return false;
      if (!words.length) return true;
      const hay = normalize([t.term, t.short, t.detail, t.tip, t.example, ...(t.tags || [])].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }

  const Data = { CATEGORIES, TERMS, normalize, filterTerms };
  root.SozlukData = Data;
  if (typeof document === "undefined") return;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const catByKey = new Map(CATEGORIES.map((c) => [c.key, c]));
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function init() {
    const grid = $("#term-grid");
    if (!grid) return;

    const state = { query: "", category: "all" };
    const search = $("#term-search");
    const clearBtn = $("#term-clear");
    const catsWrap = $("#term-cats");
    const countEl = $("#term-count");
    const empty = $("#term-empty");

    const totalEl = $("#term-stat-total");
    const catEl = $("#term-stat-cats");
    if (totalEl) totalEl.textContent = String(TERMS.length);
    if (catEl) catEl.textContent = String(CATEGORIES.length - 1);
    const pill = $("#nav-term-count");
    if (pill) pill.textContent = `${TERMS.length} terim`;

    const countByCat = {};
    for (const c of CATEGORIES) countByCat[c.key] = c.key === "all" ? TERMS.length : TERMS.filter((t) => t.category === c.key).length;
    if (catsWrap) {
      catsWrap.innerHTML = CATEGORIES.map((c) => `<button type="button" class="chip myth-cat-chip ${c.key === "all" ? "active" : ""}" data-cat="${esc(c.key)}" aria-pressed="${c.key === "all"}">
        ${icon(c.icon)}<span>${esc(c.name)}</span><span class="chip-count">${countByCat[c.key]}</span>
      </button>`).join("");
    }

    grid.innerHTML = TERMS.map((t) => {
      const cat = catByKey.get(t.category) || { name: t.category, icon: "info" };
      return `<details class="info-card" id="term-${esc(t.id)}" data-cat="${esc(t.category)}">
        <summary class="info-summary">
          <span class="info-meta">
            <span class="info-cat">${icon(cat.icon)}${esc(cat.name)}</span>
            <span class="info-kind">Terim</span>
          </span>
          <h2 class="info-title">${esc(t.term)}</h2>
          <p class="info-short">${esc(t.short)}</p>
          <span class="info-open-hint">Ayrıntılı oku ${icon("chevron")}</span>
        </summary>
        <div class="info-body">
          <p>${esc(t.detail)}</p>
          <div class="info-tip">${icon("check")}<span><b>Neye bakmalısın?</b> ${esc(t.tip)}</span></div>
          ${t.example ? `<p class="info-basis">${icon("info")}<span><b>Örnek:</b> ${esc(t.example)}</span></p>` : ""}
        </div>
      </details>`;
    }).join("");

    function applyFilters() {
      const filtered = filterTerms(TERMS, state);
      const ids = new Set(filtered.map((t) => "term-" + t.id));
      $$(".info-card", grid).forEach((c) => { c.hidden = !ids.has(c.id); });
      if (countEl) {
        countEl.textContent = filtered.length === TERMS.length
          ? `${TERMS.length} terim gösteriliyor`
          : `${filtered.length} / ${TERMS.length} terim gösteriliyor`;
      }
      if (empty) empty.classList.toggle("hidden", filtered.length > 0);
      grid.classList.toggle("hidden", filtered.length === 0);
      if (clearBtn) clearBtn.classList.toggle("hidden", !state.query);
      if (catsWrap) {
        $$(".myth-cat-chip", catsWrap).forEach((btn) => {
          const on = btn.dataset.cat === state.category;
          btn.classList.toggle("active", on);
          btn.setAttribute("aria-pressed", String(on));
        });
      }
    }

    if (search) {
      search.addEventListener("input", () => { state.query = search.value; applyFilters(); });
      search.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && search.value) { search.value = ""; state.query = ""; applyFilters(); }
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => { if (search) { search.value = ""; search.focus(); } state.query = ""; applyFilters(); });
    }
    if (catsWrap) {
      catsWrap.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cat]");
        if (btn) { state.category = btn.dataset.cat; applyFilters(); }
      });
    }
    const resetBtn = $("#term-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = ""; state.category = "all";
        if (search) search.value = "";
        applyFilters();
      });
    }

    applyFilters();

    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target && target.classList.contains("info-card")) {
        target.open = true;
        const scroll = () => target.scrollIntoView({ block: "start" });
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(scroll);
        else scroll();
      }
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window !== "undefined" ? window : globalThis);
