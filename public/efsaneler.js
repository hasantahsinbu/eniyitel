/* ==========================================================================
   En İyi Tel — Efsaneler, kavgalar ve tartışmalar veri + arayüz mantığı
   Veri kısmı ağ gerektirmez; Node testlerinde vm ile yüklenebilir.
   ========================================================================== */
(function (root) {
  'use strict';

  const CATEGORIES = [
    { key: "all", name: "Tümü", icon: "spark" },
    { key: "pil", name: "Pil & Şarj", icon: "battery" },
    { key: "kamera", name: "Kamera", icon: "camera" },
    { key: "performans", name: "Performans & RAM", icon: "chip" },
    { key: "marka", name: "Marka Kavgaları", icon: "balance" },
    { key: "saglik", name: "Sağlık & Güvenlik", icon: "shield" },
    { key: "dayaniklilik", name: "Dayanıklılık", icon: "water" },
    { key: "yazilim", name: "Yazılım & Güncelleme", icon: "refresh" },
    { key: "satin", name: "Satın Alma", icon: "tag" },
  ];

  const VERDICTS = {
    efsane: { label: "Efsane", desc: "Yaygın ama yanlış" },
    dogru: { label: "Doğru", desc: "Büyük ölçüde doğru" },
    kismen: { label: "Kısmen doğru", desc: "Koşula bağlı" },
    tartisma: { label: "Tartışmalı", desc: "Tek doğru cevap yok" },
  };

  const MYTHS = [
    /* ------------------------------ Pil & Şarj ------------------------------ */
    {
      id: "gece-sarj",
      category: "pil",
      verdict: "efsane",
      question: "Telefonu gece boyunca şarjda bırakmak pili bozar mı?",
      short: "Hayır. Modern telefonlar şarj dolunca akımı keser; ancak sürekli %100'de ve sıcak ortamda durmak pilin yaşlanmasını hızlandırabilir.",
      detail: "Telefonlardaki şarj yönetimi çipi (BMS) bataryayı aşırı şarjdan korur. Yine de lityum iyon piller uzun süre %100 şarjda ve yüksek sıcaklıkta kalmaktan hoşlanmaz. Bu yüzden asıl risk \"gece takılı kalması\" değil, ısı ve sürekli tepe şarjda beklemektir. iPhone ve birçok Android cihazda \"optimize edilmiş şarj\" özelliğini açman yeterli.",
      tip: "Telefonu yatak altı, yastık üstü gibi ısıyı hapseden yerlerde şarj etme; optimize şarjı aç.",
      basis: "Lityum iyon batarya kimyası ve üretici şarj yönetimi dokümantasyonu",
      tags: ["gece", "şarj", "batarya", "pil", "aşırı şarj"],
    },
    {
      id: "pil-sifirlama",
      category: "pil",
      verdict: "efsane",
      question: "Pili her seferinde %0'a kadar bitirmek gerekir mi?",
      short: "Hayır. Lityum iyon pillerde derin deşarj (0'a inmek) pile zarar verir; %20–%80 arasında tutmak daha sağlıklıdır.",
      detail: "Eski nikel bazlı pillerde \"hafıza etkisi\" nedeniyle tam boşaltma önerilirdi. Günümüzdeki Li-ion ve Li-Po pillerde ise hücre gerilimi çok düştüğünde kimyasal yapı zorlanır. Telefonun kendini kapatmasına kadar kullanmak uzun vadede kapasiteyi düşürebilir. Arada bir %100'e şarj etmek sorun değildir; mesele bunu alışkanlık hâline getirmemektir.",
      tip: "Günlük kullanımda %20'nin altına düşmemeye çalış; uzun süre kullanmayacağın cihazı yarı şarjlı sakla.",
      basis: "Batarya üreticilerinin önerilen şarj aralıkları",
      tags: ["pil", "deşarj", "yüzde", "kapasite", "batarya sağlığı"],
    },
    {
      id: "batarya-kalibrasyon",
      category: "pil",
      verdict: "kismen",
      question: "Bataryayı kalibre etmek için tam şarj + tam deşarj şart mı?",
      short: "Kısmen. Eskiden yaygın olan bu yöntem Li-ion'da pil ömrünü uzatmaz; yalnızca yüzde göstergesi şaşmışsa bir kez işe yarayabilir.",
      detail: "Batarya göstergesi yanlış seviye gösteriyorsa, bir kez %100'e şarj edip birkaç saat takılı bırakmak ve ardından telefon kapanana kadar kullanmak göstergeyi yeniden hizalayabilir. Ancak bunu sık tekrarlamak pil sağlığını korumaz, aksine zorlar. Kalıcı düşük pil sağlığı varsa çözüm kalibrasyon değil, batarya değişimidir.",
      tip: "Gösterge sıçrıyorsa yılda bir kez tam döngü yap; rutin olarak 0'a indirme.",
      basis: "BMS gösterge kalibrasyonu ile pil kimyası farkı",
      tags: ["kalibrasyon", "pil", "döngü", "gösterge"],
    },
    {
      id: "hizli-sarj",
      category: "pil",
      verdict: "kismen",
      question: "Hızlı şarj pili öldürür mü?",
      short: "Kısmen. Yüksek akım ve bunun getirdiği ısı pili daha hızlı yaşlandırır; ama modern cihazlar bunu sınırlar ve etkisi genelde yıllara yayılır.",
      detail: "Üreticiler hızlı şarjı sabit yüksek güçle değil, önce hızlı sonra yavaşlayan bir eğriyle uygular. Telefon soğukken ve pil boşken en yüksek hızı görürsün; %80'den sonra akım düşer. Yine de 120W gibi çok yüksek güçlerde oluşan ısı, aynı kapasitedeki 25–45W şarja göre yaşlanmayı hızlandırabilir. Günlük hayatta fark çoğunlukla birkaç yüz şarj döngüsü sonra hissedilir.",
      tip: "Acil değilse daha düşük güçlü adaptör veya gece yavaş şarj kullan; asıl kural telefonun ısınmaması.",
      basis: "Şarj eğrileri ve lityum iyon yaşlanma çalışmaları",
      tags: ["hızlı şarj", "watt", "batarya", "ısı", "pil"],
    },
    {
      id: "kablosuz-sarj",
      category: "pil",
      verdict: "kismen",
      question: "Kablosuz şarj pili kabloludan daha çok yorar mı?",
      short: "Kısmen. Enerji kaybı daha fazla olduğu için ısı artar; kaliteli ve doğru hizalanmış bir stand kullanılırsa fark sınırlı kalır.",
      detail: "Kablosuz şarjda enerjinin bir kısmı bobinden ısıya dönüşür; bu da kablolu şarja göre daha yüksek sıcaklık demektir. Kalın kılıflar, metal cisimler veya yanlış hizalama ısıyı daha da artırır. Yine de üretici onaylı Qi/MagSafe uyumlu bir stand, telefonu sıcak ortamda bırakmadıkça güvenlidir.",
      tip: "Kablosuz şarjda kılıfı incelt, standı serin ve havalandırılan bir yere koy.",
      basis: "Kablosuz güç aktarımı verimliliği ve termal etkiler",
      tags: ["kablosuz şarj", "magsafe", "qi", "ısı", "pil"],
    },
    {
      id: "sarj-aleti",
      category: "pil",
      verdict: "efsane",
      question: "Yüksek watt'lı şarj aleti telefonu bozar mı?",
      short: "Hayır. USB-C PD gibi protokollerde telefon ne kadar güç isterse adaptör onu verir; kaliteli ve sertifikalı olması yeterlidir.",
      detail: "Şarj gücü adaptörün tek başına \"pompaladığı\" bir değer değildir; telefon ve adaptör arasında pazarlık edilir. 100W adaptör, 18W isteyen bir telefonu zorla 100W ile şarj etmez. Sorun daha çok düşük kaliteli, sertifikasız veya hasarlı adaptör ve kablolarda görülür: aşırı ısı, voltaj dalgalanması ya da güvenlik standartlarına uymayan bileşenler.",
      tip: "Telefonun desteklediği protokole uygun, markalı veya bilinen bir üreticinin adaptörünü kullan.",
      basis: "USB PD / şarj protokolü uzlaşması",
      tags: ["adaptör", "şarj aleti", "watt", "usb-c", "pd", "güvenlik"],
    },
    {
      id: "ucak-modu",
      category: "pil",
      verdict: "kismen",
      question: "Uçak modu şarjı hızlandırır mı?",
      short: "Kısmen. Radyolar kapandığı için tüketim azalır, bu da şarjı bir miktar hızlandırır; ancak fark genelde küçüktür.",
      detail: "Hücresel sinyal, Wi‑Fi ve Bluetooth kapanınca arka planda harcanan enerji düşer. Zayıf çekim olan bir bölgede bu fark daha belirgin olabilir. Yine de en büyük etki ekranı kapatmak, ağır uygulamaları durdurmak ve iyi bir adaptör kullanmaktır. Uçak modu bir \"turbo şarj\" değildir.",
      tip: "Acil şarj gerekiyorsa ekranı kapat ve uçak modunu aç; büyük fark bekleme.",
      basis: "Radyo modüllerinin güç tüketimi",
      tags: ["uçak modu", "şarj", "hız", "pil"],
    },
    {
      id: "powerbank",
      category: "pil",
      verdict: "efsane",
      question: "Powerbank kullanmak pil sağlığını bozar mı?",
      short: "Hayır. Kaliteli ve uygun çıkış gücüne sahip bir powerbank, telefonu normal adaptörden şarj etmekten farklı bir zarar vermez.",
      detail: "Powerbank da sonuçta bir lityum iyon batarya ve dönüştürücü devredir. Telefonun istediği akımı veren, sertifikalı bir model güvenlidir. Ucuz ve düşük kaliteli ürünlerde gerilim dalgalanması, aşırı ısınma veya kapasite yalanı olabilir. Ayrıca powerbank'i sıcak ortamda, yastık altında veya yanmış kabloyla kullanmamak gerekir.",
      tip: "Kapasitesi ve çıkışı dürüstçe belirtilen, USB PD destekli kaliteli bir powerbank seç.",
      basis: "Taşınabilir şarj cihazı güvenlik standartları",
      tags: ["powerbank", "taşınabilir şarj", "pil", "güvenlik"],
    },
    {
      id: "mah-yaris",
      category: "pil",
      verdict: "efsane",
      question: "mAh değeri yüksek telefon her zaman daha uzun dayanır mı?",
      short: "Hayır. Kapasite önemlidir ama ekran, çipset verimliliği, yazılım ve şebeke koşulları da en az onun kadar belirleyicidir.",
      detail: "7000 mAh bataryalı bir telefon, verimsiz bir ekran ve çiple 5000 mAh'lık verimli bir telefondan daha kısa süre dayanabilir. Ayrıca üreticilerin mAh değerini farklı koşullarda ölçmesi ve \"tipik\" ile \"minimum\" değerler arasındaki fark da yanıltıcı olabilir. Bakılması gereken şey bağımsız aktif kullanım testleri ve gerçek kullanıcı deneyimidir.",
      tip: "Sadece mAh'a değil, ekran tipi/Hz, çipset ve GSMArena gibi test ölçümlerine bak.",
      basis: "Cihaz enerji tüketimi bileşenleri",
      tags: ["mah", "batarya", "pil ömrü", "ekran", "çipset"],
    },
    {
      id: "sarjda-oyun",
      category: "pil",
      verdict: "kismen",
      question: "Şarjdayken telefonla oynamak pili bozar mı?",
      short: "Kısmen. Doğrudan \"patlatma\" riski abartılıdır; asıl sorun hem şarj hem oyunun ürettiği ısının pili zorlamasıdır.",
      detail: "Şarj sırasında oyun oynamak cihazın ısısını belirgin şekilde artırır. Bu ısı hem batarya yaşlanmasını hızlandırır hem de performansın düşmesine (termal throttle) yol açar. Oyun sırasında şarj yavaşlar veya bazı cihazlarda duraklayabilir. Sağlam adaptör ve serin bir ortamda kısa süreli kullanım güvenlidir.",
      tip: "Uzun oyun seanslarında şarjı ayrı yap; şarjdayken telefonu kılıfsız ve serin tut.",
      basis: "Termal yönetim ve batarya yaşlanması",
      tags: ["oyun", "şarj", "ısı", "pil", "performans"],
    },

    /* ------------------------------ Kamera ------------------------------ */
    {
      id: "megapiksel",
      category: "kamera",
      verdict: "efsane",
      question: "Megapiksel yüksekse kamera daha iyidir mi?",
      short: "Hayır. Sensör boyutu, lens kalitesi, diyafram, optik sabitleme ve görüntü işleme megapikselden daha belirleyicidir.",
      detail: "Megapiksel yalnızca çözünürlük sayısıdır. Küçük sensörde sıkıştırılmış 200 MP, genellikle büyük sensörlü iyi bir 50 MP kameradan daha kötü sonuç verir. Gece çekimlerinde sensörün ışık toplama alanı, gündüzde ise lens netliği ve işleme öne çıkar. Bu yüzden kamera karşılaştırırken sensör boyutu (ör. 1/1.3\"), diyafram, OIS ve gerçek örnek fotoğraflara bak.",
      tip: "MP sayısı yerine sensör boyutu, OIS, telefoto lens ve inceleme fotoğraflarına bak.",
      basis: "Kamera sensörü fiziği ve görüntüleme işleme",
      tags: ["megapiksel", "mp", "kamera", "sensör", "ois"],
    },
    {
      id: "200mp",
      category: "kamera",
      verdict: "kismen",
      question: "108 MP / 200 MP modu her fotoğrafta en iyisini verir mi?",
      short: "Kısmen. Yüksek çözünürlük yalnızca çok ışıklı ortamda ve büyük baskı/zoom için avantaj sağlar; normalde pixel-binning ile daha düşük çözünürlük daha iyidir.",
      detail: "Yüksek MP'li sensörler genellikle 4 veya 9 pikseli birleştirerek (pixel-binning) 12–25 MP'lik daha temiz fotoğraf üretir. Tam çözünürlük modu daha fazla detay verebilir ama dosya boyutu büyür, gürültü artar ve işleme süresi uzar. Gece çekimlerinde tam çözünürlük çoğu zaman dezavantajdır.",
      tip: "Gündüz manzara ve kırpma için yüksek MP'yi dene; gece ve sosyal medya için varsayılan modda kal.",
      basis: "Pixel-binning ve sensör çözünürlüğü",
      tags: ["200mp", "108mp", "pixel binning", "kamera", "çözünürlük"],
    },
    {
      id: "kamera-sayisi",
      category: "kamera",
      verdict: "efsane",
      question: "Kamera sayısı ne kadar çoksa telefon o kadar iyi fotoğraf çeker mi?",
      short: "Hayır. Dörtlü/beşli kamera kurulumlarının bir kısmı 2 MP makro veya derinlik sensörü gibi neredeyse işe yaramayan yardımcı modüller olabilir.",
      detail: "Önemli olan ana kamera, gerçek bir telefoto ve kaliteli bir ultra geniş lensin performansıdır. Üreticiler pazarlama için düşük çözünürlüklü makro veya derinlik kameraları ekleyebilir. Hatta bazı modellerde yardımcı kameralar yalnızca \"kamera sayısı\" için vardır; asıl işi ana kamera ve yazılım yapar.",
      tip: "Kamera sayısına değil, ana + ultra geniş + telefoto lenslerin gerçek özelliklerine bak.",
      basis: "Çoklu kamera kurulumlarının bileşenleri",
      tags: ["kamera", "lens", "makro", "derinlik", "ultra geniş", "telefoto"],
    },
    {
      id: "selfie-mp",
      category: "kamera",
      verdict: "efsane",
      question: "Selfie kamerasında yüksek MP daha güzel fotoğraf demek mi?",
      short: "Hayır. Selfie kalitesini sensör, diyafram, otomatik odak ve işleme belirler; yüksek MP tek başına yüzü güzelleştirmez.",
      detail: "Ön kamerada önemli olan düşük ışıkta yeterli ışık toplayabilmek ve doğru odak yapabilmektir. 32 MP'lik bir ön kamera, iyi sensörlü 12 MP'den daha kötü olabilir. Ayrıca agresif güzellik filtreleri yüzeyi pürüzsüzleştirirken detayı da yok eder.",
      tip: "Ön kamerada sensör ve AF özelliklerine bak; filtreleri kapatıp örnek fotoğraf iste.",
      basis: "Ön kamera donanımı ve görüntü işleme",
      tags: ["selfie", "ön kamera", "mp", "kamera"],
    },
    {
      id: "gece-modu",
      category: "kamera",
      verdict: "kismen",
      question: "Gece modu fotoğrafı yapay zekâ ile 'uydurur' mu?",
      short: "Kısmen. Birçok kareyi birleştirip hareketli nesneleri düzeltebilir; ancak tamamen hayal ürünü değildir, ışığı ve detayı gerçekten toplar.",
      detail: "Gece modu farklı pozlama süreleriyle birden fazla fotoğraf çeker, bunları hizalar ve gürültüyü azaltır. Bu sırada hareketli insanlarda hayalet görüntü veya yumuşatılmış detaylar oluşabilir. Yeni modellerde yapay zekâ destekli netleştirme daha agresif olabilir; bu yüzden özellikle metin ve dokularda \"fazla pürüzsüz\" sonuç görülebilir.",
      tip: "Gece modunda telefonu sabit tut; hareketli sahnelerde daha kısa pozlama veya normal mod daha doğal olabilir.",
      basis: "Hesaplamalı fotoğrafçılık (multi-frame) yöntemleri",
      tags: ["gece modu", "night mode", "yapay zeka", "kamera", "hesaplamalı"],
    },
    {
      id: "optik-zoom",
      category: "kamera",
      verdict: "efsane",
      question: "Optik zoom ile dijital zoom aynı şey mi?",
      short: "Hayır. Optik zoom lensin fiziksel büyütmesidir ve kalite kaybı yaşatmaz; dijital zoom görüntüyü kırparak büyütür.",
      detail: "Telefoto lens, optik yakınlaştırmayı gerçek görüntüyle yapar. Dijital zoom ise ana kameranın sensöründeki pikselleri kırpıp büyütür; zoom arttıkça detay azalır. Günümüzde birçok telefon 2x–5x aralığında lens + sensör kırpma + yapay zekâ birleştirir; bu hibrit çözümler iyi sonuç verebilir ama fiziksel telefotonun sınırını değiştirmez.",
      tip: "Sık zoom yapacaksan gerçek telefoto lensi olan modele bak; \"100x\" yazısına değil.",
      basis: "Optik büyütme ile dijital kırpma farkı",
      tags: ["zoom", "optik", "dijital", "telefoto", "kamera"],
    },
    {
      id: "8k-video",
      category: "kamera",
      verdict: "tartisma",
      question: "8K video çekmek herkes için gerekli mi?",
      short: "Tartışmalı. Kırpma ve gelecekteki arşiv için avantajlı olabilir; ama dosya boyutu, ısınma ve sosyal medya sıkıştırması yüzünden çoğu kişi için gereksizdir.",
      detail: "8K video dakikada gigabaytlarca yer kaplar, cihazı daha çok ısıtır ve genellikle 24/30 fps ile sınırlıdır. YouTube ve sosyal medya 4K/1080p'ye sıkıştırdığı için izleyiciye ulaşan fark çoğu zaman görünmez. İyi ışıkta iyi 4K 60fps, düşük ışıkta iyi 1080p çoğu kullanıcı için daha kullanışlıdır.",
      tip: "Video önceliğin ise 4K 60fps ve optik sabitlemeyi kontrol et; 8K bir bonus olsun.",
      basis: "Video çözünürlüğü, bit hızı ve termal sınırlar",
      tags: ["8k", "4k", "video", "kamera"],
    },
    {
      id: "dxomark",
      category: "kamera",
      verdict: "tartisma",
      question: "DxOMark puanı kameranın gerçek kalitesini tek başına söyler mi?",
      short: "Tartışmalı. Laboratuvar puanı fikir verir ama gerçek kullanımda renk tercihi, yazılım güncellemeleri ve test yöntemi büyük fark yaratır.",
      detail: "Puanlar tek bir sayıya indirgendiği için video, zoom, gece ve portre gibi farklı ihtiyaçları aynı ağırlıkla yansıtmayabilir. Ayrıca markaların yazılım güncellemeleriyle kamera davranışı sonradan değişebilir. Kendi önceliklerin için örnek fotoğraf ve karşılaştırmalı incelemelere bakmak daha sağlıklıdır.",
      tip: "Puan yerine gündüz, gece, portre ve zoom örneklerine kendi kullanımına göre bak.",
      basis: "Kamera değerlendirme metodolojileri",
      tags: ["dxomark", "puan", "kamera", "inceleme"],
    },

    /* ---------------------------- Performans & RAM ---------------------------- */
    {
      id: "ram-fazla",
      category: "performans",
      verdict: "efsane",
      question: "RAM ne kadar fazlaysa telefon o kadar hızlıdır mı?",
      short: "Hayır. RAM aynı anda açık uygulama sayısını ve arka planda tutmayı etkiler; hızı asıl belirleyen çipset ve depolama birimidir.",
      detail: "8 GB RAM günlük kullanım için fazlasıyla yeterlidir; 12–16 GB daha çok oyun, video düzenleme ve çoklu görev için avantaj sağlar. Yavaş bir depolama birimi veya zayıf çipset, 24 GB RAM ile bile takılmalara yol açabilir. RAM tipi (LPDDR5X gibi) ve depolama tipi (UFS) de önemlidir.",
      tip: "Bütçe sınırlıysa 8–12 GB RAM + iyi çipset, 16 GB RAM + zayıf çipsetten daha akıcıdır.",
      basis: "Bellek, depolama ve SoC mimarisi",
      tags: ["ram", "hız", "performans", "depolama", "ufs"],
    },
    {
      id: "arka-plan-kapat",
      category: "performans",
      verdict: "efsane",
      question: "Arka plan uygulamalarını sürekli kapatmak pili ve hızı korur mu?",
      short: "Hayır. Uygulamayı kapatıp yeniden açmak çoğu zaman daha fazla enerji ve işlemci gücü harcatır; sistem uygulamaları zaten yönetir.",
      detail: "Android ve iOS arka plan uygulamalarını uykuya alır, gerektiğinde kısıtlar. Her seferinde elle kapatmak, özellikle mesajlaşma ve harita gibi uygulamalarda soğuk açılış maliyetini artırır. Sorun yaratan uygulama varsa ayarlardan arka plan verisini/konum iznini kısıtlamak daha etkilidir.",
      tip: "Şarjı sömüren uygulamayı ayarlardan kısıtla; her akşam tüm uygulamaları kapatma.",
      basis: "Mobil işletim sistemi arka plan yaşam döngüsü",
      tags: ["arka plan", "uygulama kapatma", "pil", "ram", "performans"],
    },
    {
      id: "cekirdek",
      category: "performans",
      verdict: "efsane",
      question: "Çekirdek sayısı fazla olan işlemci daha güçlüdür mü?",
      short: "Hayır. Aynı anda çalışan çekirdeklerin mimarisi, saat hızı ve üretim teknolojisi çekirdek sayısından daha önemlidir.",
      detail: "Birçok mobil çipsette 8 çekirdek vardır ama büyük çekirdekler (prime/performance) yükü taşır, küçük çekirdekler arka plan işlerini yapar. 8 zayıf çekirdek, 6 güçlü çekirdekten yavaş olabilir. Ayrıca tek çekirdek performansı, grafik birimi ve ısı yönetimi oyun ve günlük akıcılıkta belirleyicidir.",
      tip: "Çekirdek sayısı yerine çipsetin gerçek test sonuçlarına ve sürdürülebilir performansına bak.",
      basis: "Heterojen CPU mimarisi (big.LITTLE benzeri)",
      tags: ["çekirdek", "işlemci", "cpu", "çipset", "performans"],
    },
    {
      id: "benchmark",
      category: "performans",
      verdict: "kismen",
      question: "Antutu / Geekbench puanı telefonun gerçek performansını söyler mi?",
      short: "Kısmen. Sentetik testler kaba bir karşılaştırma sağlar; ama ısınma, sürdürülebilir performans ve günlük akıcılık farklı şeylerdir.",
      detail: "Benchmark puanları kısa süreli zirve performansını ölçer. Oysa oyun oynarken telefon ısınır ve frekans düşürebilir; bazı cihazlar ilk 10 dakikada yüksek puan alıp sonra yavaşlar. Ayrıca yazılım optimizasyonu ve depolama hızı günlük deneyimi etkiler. Puanı bir başlangıç noktası olarak kullan, gerçek kullanım testlerine de bak.",
      tip: "Oyun için \"sürdürülebilir performans\" ve throttling testlerini araştır.",
      basis: "Sentetik benchmarkların kapsamı ve termal throttling",
      tags: ["antutu", "geekbench", "benchmark", "performans", "oyun"],
    },
    {
      id: "isinma",
      category: "performans",
      verdict: "dogru",
      question: "Telefon ısınınca oyun performansı düşer mi?",
      short: "Evet. Çipler ısıyı sınırlamak için frekans düşürür (termal throttling); bu da FPS'in ve akıcılığın azalmasına yol açar.",
      detail: "Modern telefonlar belirli bir sıcaklık eşiğine ulaşınca işlemci ve grafik birimini yavaşlatır. Bu, cihazı korumak için tasarlanmış bir güvenlik önlemidir. Oyun performansını sürdürmek için buhar odası, grafit katman gibi soğutma çözümleri ve iyi bir kılıf/ortam havası önemlidir. Şarjdayken oyun oynamak ısıyı daha da artırır.",
      tip: "Uzun oyun seanslarında kılıfı çıkar, şarjda oynamaktan kaçın ve serin ortam seç.",
      basis: "Termal yönetim ve throttling davranışı",
      tags: ["ısınma", "throttling", "oyun", "performans", "fps"],
    },
    {
      id: "android-kasar",
      category: "performans",
      verdict: "efsane",
      question: "Android telefonlar zamanla kaçınılmaz olarak kasar mı?",
      short: "Hayır. Yıllar içinde yavaşlama görülebilir ama bu Android'e mahsus değildir; dolu depolama, arka plan yükü ve güncellemeler etkiler.",
      detail: "Düşük depolama alanı, çok sayıda arka plan servisi, ağırlaşan uygulamalar ve eski donanım her platformda yavaşlamaya yol açabilir. İyi optimize edilmiş bir orta-üst segment Android 3–4 yıl akıcı kalabilir; güncelleme desteği ve depolama yönetimi burada belirleyicidir. Gereksiz önbellek temizleme uygulamaları ise durumu iyileştirmez.",
      tip: "Depolamada en az %15–20 boş alan bırak; uygulamaları güncel tut ve ağır arka plan servislerini kısıtla.",
      basis: "İşletim sistemi bakımı ve donanım yorgunluğu",
      tags: ["android", "kasıyor", "yavaşlama", "performans", "depolama"],
    },
    {
      id: "guncelleme-yavaslatir",
      category: "performans",
      verdict: "tartisma",
      question: "Güncellemeler eski telefonu yavaşlatır mı?",
      short: "Tartışmalı. Büyük sürümler eski donanımda yavaşlatabilir; ancak güvenlik yamaları ve hata düzeltmeleri çoğu zaman faydalıdır.",
      detail: "Yeni Android/iOS sürümleri daha ağır özellikler ve daha büyük sistem dosyaları getirebilir; özellikle 2–3 nesil eski veya düşük RAM'li cihazlarda akıcılık düşebilir. Buna karşılık güvenlik açıkları ve pil optimizasyonları güncellemelerle gelir. Bazı üreticiler eski modellerde yeni özellikleri kısıtlayarak denge kurar.",
      tip: "Büyük sürüm güncellemesini yayınlandıktan sonra birkaç hafta bekleyip kullanıcı yorumlarına bak.",
      basis: "Sürüm yükseltmeleri ve donanım gereksinimleri",
      tags: ["güncelleme", "yavaşlama", "android", "ios", "performans"],
    },
    {
      id: "iphone-uzun-omur",
      category: "performans",
      verdict: "kismen",
      question: "iPhone'lar her zaman Android'den daha uzun güncelleme alır mı?",
      short: "Kısmen. iPhone'lar genelde 5–7 yıl güncelleme alır; ancak Samsung ve Google gibi markalar da artık 7 yıla kadar destek sunuyor.",
      detail: "Apple uzun süre güncelleme konusunda referans oldu; bugün hâlâ eski modellere destek vermesi güçlü bir avantaj. Ancak amiral gemisi Android modellerinde 7 yıl güncelleme taahhüdü yaygınlaştı. Orta segment Android'lerde ise süre 2–4 yıl olabilir. Yani karşılaştırma marka değil, model ve segment üzerinden yapılmalı.",
      tip: "Güncelleme önceliğinse ürün sayfasındaki \"kaç yıl OS/güvenlik yaması\" taahhüdüne bak.",
      basis: "Üretici güncelleme taahhütleri",
      tags: ["güncelleme", "iphone", "android", "samsung", "pixel", "uzun ömür"],
    },

    /* --------------------------- Marka Kavgaları --------------------------- */
    {
      id: "iphone-android",
      category: "marka",
      verdict: "tartisma",
      question: "iPhone mu Android mi daha iyi?",
      short: "Tartışmalı; tek doğru yok. Ekosistem ve uzun güncelleme istiyorsan iPhone, özelleştirme ve fiyat/performans istiyorsan Android öne çıkar.",
      detail: "iPhone'un güçlü yanları uzun yazılım desteği, tutarlı kamera/video ve Apple ekosistemiyle uyum. Android tarafında ise geniş model yelpazesi, daha esnek özelleştirme, microSD/3.5 mm gibi seçenekler ve bütçeye göre çok daha fazla alternatif var. Karar verirken hangi uygulamaları kullandığın, çevrendeki cihazlar ve bütçen belirleyici olmalı.",
      tip: "Tartışmaya girmeden önce kendi önceliklerini (kamera, pil, güncelleme, bütçe) puanla; bütçene göre telefon bul aracını kullan.",
      basis: "Kullanıcı senaryosu ve ekosistem farkları",
      tags: ["iphone", "android", "kavga", "tartışma", "marka"],
    },
    {
      id: "cin-casusluk",
      category: "marka",
      verdict: "tartisma",
      question: "Xiaomi ve diğer Çinli markalar verilerimi Çin'e mi gönderiyor?",
      short: "Tartışmalı. Tüm büyük platformlar farklı ölçülerde veri toplar; belirli bir markayı kanıtsız suçlamak yanıltıcı olur, ancak gizlilik ayarlarını bilinçli yönetmek gerekir.",
      detail: "Veri toplama yalnızca Çinli markalara özgü değildir; reklam ve hizmetler için Google, Apple, Meta ve diğerleri de telemetri toplar. Bazı güvenlik araştırmaları belirli Xiaomi/Realme uygulamalarında geçmişte şüpheli izinler veya telemetri bulguları raporladı; markalar bunları yamaladığını açıkladı. ABD, AB ve Türkiye'deki regülasyonlar ve markanın şeffaflık raporları önemlidir. Genel bir \"hepsi casus\" iddiası kanıtlanmış bir gerçek değildir.",
      tip: "Reklam kimliği, kişiselleştirilmiş reklam ve gereksiz izinleri kapat; kurumsal cihazlarda MDM ve güncel yazılım kullan.",
      basis: "Gizlilik politikaları, güvenlik araştırmaları ve regülasyonlar",
      tags: ["xiaomi", "çin", "casusluk", "gizlilik", "veri", "kavga"],
    },
    {
      id: "cin-mali",
      category: "marka",
      verdict: "efsane",
      question: "Çin malı telefonlar kalitesizdir mi?",
      short: "Hayır. Dünyadaki birçok amiral gemisi Çin'de üretilir; kalite markanın mühendisliği, denetimi ve modeline bağlıdır.",
      detail: "\"Çin malı\" ifadesi üretim yeriyle kaliteyi karıştırır. Apple dahil birçok markanın telefonları Çin'deki fabrikalarda üretilir. Xiaomi, Huawei, OnePlus gibi Çin merkezli markalar da üst segmentte güçlü donanım ve yazılım sunar. Aynı şekilde düşük kaliteli ürünler de her ülkede bulunabilir; önemli olan modelin testleri, güncelleme politikası ve servis ağıdır.",
      tip: "Üretim yerine markaya, modele, güncelleme taahhüdüne ve servis desteğine bak.",
      basis: "Küresel tedarik zinciri ve ürün testleri",
      tags: ["çin malı", "kalite", "xiaomi", "huawei", "üretim"],
    },
    {
      id: "huawei-google",
      category: "marka",
      verdict: "kismen",
      question: "Huawei'de Google yoksa telefon kullanılamaz mı?",
      short: "Kısmen. Telefon çalışır; ancak Google Play, Gmail, YouTube ve bazı bankacılık uygulamaları resmi olarak yoktur, alternatif çözümler gerekir.",
      detail: "Yeni Huawei modellerinde Google Mobil Hizmetleri (GMS) bulunmaz; uygulamalar AppGallery veya APK yoluyla yüklenebilir. Bazı uygulamalar Google servislerine bağımlı olduğu için çalışmayabilir veya güncelleme alamayabilir. Günlük kullanımda tarayıcı, mesajlaşma ve birçok yerel uygulama çalışsa da Google ekosistemiyle derin entegrasyon bekleyenler için uygun değildir.",
      tip: "Huawei almayı düşünüyorsan kullandığın kritik uygulamaların AppGallery'de olup olmadığını önceden kontrol et.",
      basis: "Huawei AppGallery ve GMS kısıtları",
      tags: ["huawei", "google", "play store", "appgallery", "kavga"],
    },
    {
      id: "exynos-snapdragon",
      category: "marka",
      verdict: "tartisma",
      question: "Samsung Exynos her zaman Snapdragon'dan kötü müdür?",
      short: "Tartışmalı. Yıl, model ve soğutma tasarımına göre değişir; bazı nesillerde fark belirginken bazılarında neredeyse yoktur.",
      detail: "Geçmişte bazı Exynos nesilleri ısınma ve pil verimliliğinde Snapdragon'un gerisinde kaldı. Ancak son yıllarda Exynos 2400/2500 gibi çipler performans ve verimlilikte ciddi ilerleme kaydetti. Ayrıca aynı çipset farklı soğutma sistemleriyle farklı davranabilir. Bu yüzden \"Exynos = kötü\" genellemesi yerine o modelin inceleme testlerine ve bölgesel sürüme bakmak gerekir.",
      tip: "Aynı modelin Exynos ve Snapdragon sürümü varsa sürdürülebilir performans ve pil testlerini karşılaştır.",
      basis: "Bölgesel çipset farkları ve termal tasarım",
      tags: ["samsung", "exynos", "snapdragon", "kavga", "tartışma"],
    },
    {
      id: "en-pahali",
      category: "marka",
      verdict: "efsane",
      question: "En pahalı telefon her zaman en iyisi midir?",
      short: "Hayır. Pahalı modeller daha iyi kamera/ekran sunabilir; ama bütçene ve ihtiyacına göre en iyi denge çok daha ucuz bir modelde olabilir.",
      detail: "Amiral gemileri en güçlü donanımı ve en yeni özellikleri sunar, ancak fiyat/performans oranları düşer. Orta segment telefonlar bugün günlük kullanım, uzun pil ömrü ve hatta iyi kameralar sunabiliyor. İhtiyacın oyun değilse pahalı bir modelin ekstra gücünü hiç kullanmayabilirsin. Doğru soru \"en iyi telefon hangisi?\" değil, \"benim için en iyi telefon hangisi?\" olmalı.",
      tip: "Önceliklerini seçip bütçene göre puanlama yaptır; en pahalı değil en yüksek uyum puanına bak.",
      basis: "Fiyat/performans dengesi",
      tags: ["pahalı", "amiral gemisi", "bütçe", "fiyat performans"],
    },
    {
      id: "ithalatci-garanti",
      category: "marka",
      verdict: "efsane",
      question: "İthalatçı garantili ile resmi garanti aynı şey mi?",
      short: "Hayır. İkisi de yasal garanti kapsamı sunar ama servis ağı, süre, kapsam ve ürünün bölgesel uyumu farklı olabilir.",
      detail: "Resmi distribütör garantili ürünler genellikle üreticinin Türkiye yetkili servis ağı ve güncelleme süreçleriyle uyumludur. İthalatçı garantide garanti belgesini düzenleyen firma sorumludur; servis kalitesi ve süreleri farklılık gösterebilir. Ayrıca bazı modellerde bölgesel yazılım, şarj adaptörü veya 5G bant uyumu değişebilir. Fiyat farkı bu koşullardan kaynaklanır.",
      tip: "Satın almadan önce garanti kapsamını, yetkili servis listesini ve IMEI kaydını yazılı olarak sor.",
      basis: "Tüketici garantisi ve distribütörlük uygulamaları",
      tags: ["garanti", "ithalatçı", "distribütör", "satın alma", "servis"],
    },
    {
      id: "imei-kayit",
      category: "marka",
      verdict: "efsane",
      question: "Yurt dışından alınan telefon Türkiye'de kayıt yapılmadan kullanılabilir mi?",
      short: "Hayır. Türkiye'de şebekeye kayıtlı olmayan IMEI'li yurt dışı telefonlar bir süre sonra sinyal alamaz; IMEI kaydı gerekir.",
      detail: "Yurt dışından getirilen cep telefonları belirli bir kullanım süresinden sonra kapanır ve kullanılmaya devam etmesi için IMEI kaydı ve harç ödenmesi gerekir. Uygulanan süre, harç tutarı ve kişi başı cihaz sayısı mevzuatla değişebilir. Ayrıca kayıt yapılsa bile modelin Türkiye'deki 5G bantları ve operatör uyumu farklı olabilir.",
      tip: "Yurt dışı cihaz almadan önce güncel IMEI kayıt kurallarını ve harç tutarını resmi kaynaklardan kontrol et.",
      basis: "IMEI kayıt ve cep telefonu mevzuatı",
      tags: ["imei", "yurt dışı", "kayıt", "pasaport", "türkiye"],
    },
    {
      id: "fiyat-performans-amiral",
      category: "marka",
      verdict: "tartisma",
      question: "Fiyat/performans telefonu amiral gemisiyle aynı deneyimi verir mi?",
      short: "Tartışmalı. Günlük akıcılık ve pil ömründe çok yaklaşır; kamera, video, suya dayanıklılık ve uzun güncelleme gibi alanlarda hâlâ farklar vardır.",
      detail: "Orta segment modeller artık yüksek Hz ekran, büyük batarya ve hızlı şarj sunuyor. Ancak amiral gemileri genellikle daha iyi kamera sensörleri, gelişmiş video, kablosuz şarj, IP68 ve 5–7 yıl güncelleme gibi ayrıcalıkları korur. \"Aynı\" demek zor; ama günlük kullanımda fark etmeyeceğin özellikler için 2–3 kat ödeme yapmak da gereksiz olabilir.",
      tip: "Kamera/video ve uzun güncelleme kritik değilse üst-orta segment çoğu ihtiyacı karşılar.",
      basis: "Segment farkları ve özellik ödünleri",
      tags: ["fiyat performans", "amiral gemisi", "orta segment", "tartışma"],
    },

    /* --------------------------- Sağlık & Güvenlik --------------------------- */
    {
      id: "5g-saglik",
      category: "saglik",
      verdict: "efsane",
      question: "5G sağlığa zararlı mı, kanser yapar mı?",
      short: "Bilimsel fikir birliği, 5G'nin kullanılan frekanslarda iyonlaştırıcı radyasyon olmadığı ve DNA'ya doğrudan zarar vermediği yönünde. Uzun vadeli izleme sürüyor.",
      detail: "5G, radyo dalgalarının daha yüksek frekans bantlarını kullanır; ancak bu frekanslar iyonlaştırıcı değildir (X-ışını veya gama ışını gibi değil). Uluslararası kuruluşlar (ICNIRP, WHO) belirli ısınma sınırlarına dayalı güvenlik limitleri belirler ve bu limitlerin altında kalındığında bilinen bir sağlık zararı gösterilmemiştir. Yine de uzun vadeli etkiler bilimsel olarak izlenmeye devam ediyor; \"5G kesin kanser yapar\" demek mevcut kanıtlarla desteklenmiyor.",
      tip: "Telefonu kafana yapıştırmak yerine kulaklık/hoparlör kullanmak maruziyeti azaltır; korku içeriklerine değil resmi sağlık kurumlarına bak.",
      basis: "WHO, ICNIRP ve RF maruziyet çalışmaları",
      tags: ["5g", "sağlık", "kanser", "radyasyon", "efsane"],
    },
    {
      id: "radyasyon",
      category: "saglik",
      verdict: "efsane",
      question: "Telefon radyasyonu kanser yapar mı?",
      short: "Hayır; cep telefonları iyonlaştırıcı olmayan düşük enerjili RF radyasyonu yayar ve yasal limitlerin altında çalışır. Kanıtlar nedensel bir bağ göstermiyor.",
      detail: "Telefonların yaydığı radyo frekansı enerjisi, hücre DNA'sını doğrudan kırabilecek kadar yüksek değildir. Büyük saha çalışmalarında uzun süreli kullanım ile beyin tümörü arasında tutarlı bir nedensel ilişki bulunamadı; bazı çalışmalardaki küçük ilişkiler yanlılık ve tutarsızlıkla açıklanıyor. Bu, \"hiçbir risk yok\" demek değil; bilinen risk düzeyi düşük ve sınırlar bunu temel alıyor. SAR değeri yasal sınırın altında olan sertifikalı cihazlar kullan.",
      tip: "Uçuş modu ve hoparlör gibi basit önlemler maruziyeti azaltır; endişen varsa SAR değerine ve resmi sağlık kaynaklarına bak.",
      basis: "WHO/ISGlobal RF-EMF değerlendirmeleri",
      tags: ["radyasyon", "sar", "kanser", "sağlık", "telefon"],
    },
    {
      id: "mavi-isik",
      category: "saglik",
      verdict: "kismen",
      question: "Ekranın mavi ışığı gözü kalıcı olarak bozar mı?",
      short: "Kısmen. Mavi ışık uyku düzenini ve göz yorgunluğunu etkiler; kalıcı retina hasarına yol açtığına dair insanlarda kanıt yoktur.",
      detail: "Ekranlardan gelen mavi ışık, akşam saatlerinde melatonin salgısını geciktirebilir ve uykuya dalmayı zorlaştırabilir. Uzun süre ekrana bakmak ise göz kuruluğu, baş ağrısı ve odak yorgunluğuna neden olabilir; bu genellikle geçicidir. Yüksek enerjili mavi ışığın laboratuvar koşullarında retina hücrelerine etkisi gösterilse de normal ekran parlaklığında böyle bir sonuç beklenmez. Asıl sorun ekran süresi ve yakın mesafedir.",
      tip: "20-20-20 kuralını uygula: her 20 dakikada 20 saniye boyunca 6 metre uzağa bak; akşam gece ışığını aç.",
      basis: "Göz yorgunluğu ve sirkadiyen ritim araştırmaları",
      tags: ["mavi ışık", "göz", "ekran", "uyku", "sağlık"],
    },
    {
      id: "gece-telefon",
      category: "saglik",
      verdict: "dogru",
      question: "Gece yatmadan telefonla uğraşmak uykuyu bozar mı?",
      short: "Evet. Hem ekran ışığı hem de sosyal medya/içerik uyarımı uykuya dalmayı geciktirebilir ve uyku kalitesini düşürebilir.",
      detail: "Yatmadan hemen önce ekrana bakmak zihni uyanık tutar; kısa videolar ve bildirimler dopamin döngüsünü tetikleyip \"bir tane daha\" hissi yaratır. Mavi ışık melatonin salgısını baskılayarak sirkadiyen ritmi kaydırabilir. Etki kişiden kişiye değişse de uyku hijyeni için yatmadan 30–60 dakika önce ekranı bırakmak en sağlıklısıdır.",
      tip: "Şarjı yatak odasının dışında tut, gece modu/rahatsız etmeyin açık olsa bile ekran süresini sınırla.",
      basis: "Uyku hijyeni ve ekran süresi çalışmaları",
      tags: ["uyku", "gece", "ekran", "sağlık", "mavi ışık"],
    },
    {
      id: "sarjda-konusma",
      category: "saglik",
      verdict: "efsane",
      question: "Şarjdayken telefonla konuşmak elektrik çarpmasına yol açar mı?",
      short: "Hayır; kaliteli ve hasarsız bir adaptör/kabloyla bu risk çok düşüktür. Tehlike daha çok hasarlı kablo, kırık adaptör veya uygunsuz şarj koşullarında ortaya çıkar.",
      detail: "Telefonlar düşük voltajlı doğru akımla çalışır ve adaptörler elektrikten izole edilmiş güvenlik standartlarına göre üretilir. Piyasadaki sertifikasız, ezik, yalıtımı soyulmuş kablolar veya suyla temas eden adaptörler risk oluşturur. Banyoda/ıslak zeminde şarj etmek ve aşırı ısınan adaptörü kullanmaya devam etmek gerçek tehlikelerdir.",
      tip: "Sertifikalı adaptör ve sağlam kablo kullan; kablo/adaptör ısınıyorsa, ezilmişse hemen değiştir.",
      basis: "Elektrik güvenliği ve şarj donanımı yalıtımı",
      tags: ["şarj", "elektrik", "güvenlik", "adaptör", "kablo"],
    },
    {
      id: "sisan-batarya",
      category: "saglik",
      verdict: "dogru",
      question: "Şişen batarya kullanmaya devam edilebilir mi?",
      short: "Hayır, kullanılmamalıdır. Şişme kimyasal bozulmanın işaretidir; delinme veya aşırı ısınmayla yangın riski oluşturur.",
      detail: "Batarya şiştiğinde içindeki gaz basıncı artmıştır ve hücre yapısı bozulmuştur. Ekranı kaldırabilir, kasa arka kapağını açabilir. Şarj etmek veya baskı uygulamak yangın/patlama riskini artırır. Cihazı kapatıp yetkili servise başvurmak ve bataryayı delmeden, sıkıştırmadan güvenli şekilde bertaraf etmek gerekir.",
      tip: "Şişmiş cihazı şarja takma, kullanma ve cebinde taşıma; kısa sürede yetkili servise götür.",
      basis: "Lityum iyon batarya güvenliği",
      tags: ["şişme", "batarya", "pil", "yangın", "güvenlik"],
    },
    {
      id: "yuksek-ses",
      category: "saglik",
      verdict: "dogru",
      question: "Kulaklıkla yüksek sesle müzik dinlemek işitmeyi kalıcı bozar mı?",
      short: "Evet. Uzun süre yüksek sesle maruz kalmak iç kulaktaki tüy hücrelerine zarar verir ve bu hasar geri dönüşsüzdür.",
      detail: "Ses seviyesi ve süresi birlikte riski belirler. Kulak içi kulaklıklarla yüksek seste uzun süre müzik dinlemek, ilerleyen yaşta görülen işitme kaybını hızlandırabilir. Dünya Sağlık Örgütü \"60/60\" kuralını önerir: ses seviyesinin en fazla %60'ı ve günde en fazla 60 dakika. Gürültülü ortamda sesi sonuna kadar açmak yerine gürültü engellemeli kulaklık kullanmak daha güvenlidir.",
      tip: "Kulaklıkta sesi %60'ın altında tut; kulak çınlaması veya geçici duyma kaybı yaşıyorsan sesi hemen kıs.",
      basis: "WHO işitme sağlığı önerileri",
      tags: ["kulaklık", "ses", "işitme", "sağlık"],
    },
    {
      id: "ucak",
      category: "saglik",
      verdict: "kismen",
      question: "Uçakta telefon kullanmak uçağın sistemlerini bozar mı?",
      short: "Kısmen. Modern uçaklarda risk çok düşük olsa da kurallar potansiyel girişim ve kabin düzeni için konur; uçuş moduna geçmek en doğrusu.",
      detail: "Eski uçaklarda mobil sinyallerin navigasyon sistemlerini etkileyebileceğine dair endişeler vardı. Modern uçaklar sinyal bağışıklığı test edilmiş sistemler kullanır ve birçok havayolu uçuş modunda Wi‑Fi interneti sunar. Yine de kalkış-iniş sırasında kurallara uymak hem emniyet hem de yolcuların iletişimini düzenlemek açısından önemlidir.",
      tip: "Kalkıştan önce uçuş modunu aç; havayolu izin veriyorsa uçak içi Wi‑Fi kullan.",
      basis: "Havacılık emniyet düzenlemeleri",
      tags: ["uçak", "uçuş modu", "sinyal", "güvenlik"],
    },
    {
      id: "antivirus",
      category: "saglik",
      verdict: "kismen",
      question: "Antivirüs uygulamaları Android'i güvende tutar mı?",
      short: "Kısmen. Bilinmeyen kaynaklardan uygulama yüklemeyen ve güncel kalan biri için genelde gereksizdir; bazı antivirüsler reklam ve veri toplama riski taşır.",
      detail: "Android'in kendi güvenlik katmanı (Google Play Protect), Play Store dışından kurulum uyarıları ve izole çalışma alanı birçok tehdidi azaltır. APK dosyalarını rastgele sitelerden indirmek, güncelleme almayan eski bir sürüm kullanmak veya aşırı izin isteyen uygulamalar kurmak asıl risk kaynağıdır. Üçüncü taraf antivirüsler tüm zararlıları yakalamaz; ücretsiz olanlarda reklam/veri toplama sık görülür.",
      tip: "Uygulamaları yalnızca resmi mağazadan yükle, izinleri kontrol et ve işletim sistemini güncel tut.",
      basis: "Android güvenlik modeli ve Play Protect",
      tags: ["antivirüs", "güvenlik", "android", "virüs", "izin"],
    },

    /* ----------------------------- Dayanıklılık ----------------------------- */
    {
      id: "ip68",
      category: "dayaniklilik",
      verdict: "kismen",
      question: "IP68 telefon suya batırılabilir demek mi?",
      short: "Kısmen. IP68 belirli derinlik ve süre için tatlı suya dayanıklılığı gösterir; deniz suyu, klorlu havuz, sabunlu su ve sıcak su için garanti değildir.",
      detail: "IP68 testleri genellikle laboratuvarda temiz tatlı suyla, üreticinin belirttiği derinlikte (ör. 1–6 metre) ve süre boyunca yapılır. Deniz suyundaki tuz, havuzdaki klor, sıcak su/duş buharı contaları etkileyebilir. Ayrıca sıvı teması üretici garantisi kapsamı dışında olabilir. Suya düşen telefonu şarj etmeden önce kurutmak çok önemlidir.",
      tip: "IP68'i sigorta gibi görme; suya düşen telefonu kapatıp kurut, şarj portu tamamen kuruyana kadar şarj etme.",
      basis: "IEC 60529 IP sınıflandırması ve üretici test koşulları",
      tags: ["ip68", "su", "toz", "dayanıklılık", "garanti"],
    },
    {
      id: "pirinc",
      category: "dayaniklilik",
      verdict: "efsane",
      question: "Islanan telefonu pirince koymak kurtarır mı?",
      short: "Hayır. Pirinç nemi yeterince çekmez, toz ve nişasta bırakabilir; asıl yapılması gereken telefonu kapatıp kurutmak ve gerekirse servise götürmektir.",
      detail: "Pirinç havadaki nemi bir miktar emebilir ama telefonun içindeki suyu kılcal yolla dışarı çekmez. Tam tersine pirinç tozu şarj portuna ve hoparlör ızgarasına dolabilir. Doğru yaklaşım: telefonu hemen kapat, kılıfını ve SIM kartını çıkar, dışarıdan kuru bir bezle sil, havalandırmalı serin bir yerde kurumaya bırak. Şarj etmeyi ve saç kurutma makinesiyle ısıtmayı denemeyin; sıvı teması sonrası en sağlıklısı teknik servistir.",
      tip: "Pirinç yerine kuru havada beklet; şarj portu kuru değilse kesinlikle şarja takma.",
      basis: "Sıvı hasarı kurtarma uygulamaları ve malzeme bilimi",
      tags: ["pirinç", "su", "ıslak telefon", "kurtarma", "efsane"],
    },
    {
      id: "kilif",
      category: "dayaniklilik",
      verdict: "kismen",
      question: "Kılıf ve ekran koruyucu düşmeye karşı tam koruma sağlar mı?",
      short: "Kısmen. Darbeyi emerek riski ciddi azaltırlar; ancak %100 koruma vermezler, yüksekten düşüş veya köşe darbesi hâlâ ekranı kırabilir.",
      detail: "Kılıf köşe darbelerini emer, ekran koruyucu çizilmeyi ve küçük darbeleri azaltır. Ancak koruma seviyesi malzemeye, kalınlığa ve düşüş açısına bağlıdır. Bazı sert kılıflar ekran kenarını yeterince yükseltmez; ince koruyucular ise doğrudan ekran taşına gelen darbede işe yaramayabilir. Asıl önemli olan cihazın kendi yapısı ve düşüş şansını azaltmaktır.",
      tip: "Kenarları yükseltilmiş, sertifikalı bir kılıf + kaliteli koruyucu seç; yine de düşürmemeye çalış.",
      basis: "Darbe emilimi ve kırılma mekaniği",
      tags: ["kılıf", "ekran koruyucu", "düşme", "dayanıklılık", "ekran"],
    },
    {
      id: "gorilla",
      category: "dayaniklilik",
      verdict: "efsane",
      question: "Gorilla Glass çizilmez mi?",
      short: "Hayır. Gorilla Glass gibi temperli camlar çizilmeye ve darbeye karşı dayanıklıdır ama tamamen çizilmez değildir; kum ve kuvars tozu camı çizebilir.",
      detail: "Cam sertliği arttıkça çizilmeye direnç artar; ancak kumdaki kuvars gibi sert parçacıklar hâlâ yüzeyde ince çizikler bırakabilir. Ayrıca darbeye dayanıklılık için yapılan kimyasal işlemler bazı camların yüzeyini daha yumuşak hâle getirebilir. Ekran koruyucu bu tür mikro çizikleri ve çizilme kaynaklı değer kaybını azaltır.",
      tip: "Telefonu anahtar, bozuk para ve kumla aynı cepte taşımamaya çalış; ekran koruyucu kullan.",
      basis: "Temperli cam sertliği ve aşınma testleri",
      tags: ["gorilla glass", "çizik", "cam", "ekran", "dayanıklılık"],
    },
    {
      id: "dondurucu",
      category: "dayaniklilik",
      verdict: "efsane",
      question: "Isınan telefonu buzdolabına veya dondurucuya koymak iyi fikir mi?",
      short: "Hayır. Ani soğutma yoğuşma ve iç nem oluşturur, batarya kimyasına ve contalara zarar verir. Telefonu kapatıp serin havada bekletmek daha güvenlidir.",
      detail: "Sıcak telefonu buzdolabına koymak sıcaklık şokuna ve cam iç yüzeylerinde yoğuşmaya yol açar. Oluşan nem şarj portu ve devre kartına zarar verebilir. Dondurucu ise lityum bataryayı fiziksel olarak zorlar. Doğru yöntem: telefonu kapatmak veya ekranı kapatmak, kılıfı çıkarmak ve serin, kuru, havalandırılan bir yerde kendi kendine soğumasını beklemek.",
      tip: "Aşırı ısınmada cihazı kapat, kılıfı çıkar ve doğrudan güneş almayan serin bir yüzeye bırak.",
      basis: "Termal şok ve yoğuşma fiziği",
      tags: ["ısınma", "buzdolabı", "dondurucu", "soğutma", "batarya"],
    },
    {
      id: "su-direnci-kalici",
      category: "dayaniklilik",
      verdict: "efsane",
      question: "Suya dayanıklılık ömür boyu sürer mi?",
      short: "Hayır. Contalar yaşlanır, darbeler ve sıcaklık değişimleriyle zayıflar; IP sertifikası cihazın ömrü boyunca kesin garanti vermez.",
      detail: "IP derecesi fabrikadan çıkış koşullarında yapılan testlere dayanır. Telefonun açılması, ekran değişimi, düşmesi veya uzun süre sıcak/soğuk ortamlarda kullanılması contaların performansını düşürebilir. Bu nedenle birkaç yıllık bir telefonu \"hâlâ IP68\" diye suya sokmak risklidir. Sıvı teması çoğu üreticide garanti kapsamı dışındadır.",
      tip: "Eski telefonunu suya sokma; suya yakın kullanacaksan kılıf ve dikkatli davranış en iyi korumadır.",
      basis: "Conta yaşlanması ve IP test koşulları",
      tags: ["suya dayanıklılık", "ip68", "conta", "dayanıklılık"],
    },

    /* -------------------------- Yazılım & Güncelleme -------------------------- */
    {
      id: "ram-temizleyici",
      category: "yazilim",
      verdict: "efsane",
      question: "RAM temizleyici / hızlandırıcı uygulamalar telefonu hızlandırır mı?",
      short: "Hayır. Çoğu zaman gereksiz uygulamaları kapatıp yeniden açmaya zorlar, pil tüketimini artırır ve reklam/veri toplama riski taşır.",
      detail: "Android ve iOS bellek yönetimini kendisi yapar; boş RAM \"daha hızlı telefon\" demek değildir, aksine sık kullanılan uygulamaların önbellekten yeniden açılmasına yol açar. Temizleyici uygulamalar genellikle sürekli arka planda çalışarak pil tüketir. Telefon yavaşladıysa depolama alanını boşaltmak, gereksiz uygulamaları kaldırmak ve sistemi güncellemek daha etkilidir.",
      tip: "RAM temizleyici kurma; bunun yerine depolama alanını ve arka plan izinlerini kontrol et.",
      basis: "Mobil işletim sistemi bellek yönetimi",
      tags: ["ram temizleyici", "hızlandırıcı", "uygulama", "performans", "pil"],
    },
    {
      id: "yeniden-baslat",
      category: "yazilim",
      verdict: "efsane",
      question: "Telefonu arada bir kapatıp açmak zararlı mı?",
      short: "Hayır, aksine faydalı olabilir. Yeniden başlatmak takılan servisleri ve biriken önbelleği temizler; donanıma zarar vermez.",
      detail: "Haftada bir kez veya sorun yaşadığında yeniden başlatmak, arka planda takılmış işlemleri sonlandırır ve bazı geçici yazılım hatalarını giderir. Modern telefonlar için bu işlem güvenlidir; sık sık yeniden başlatmak da zarar vermez, sadece gereksiz zaman alır. Önemli olan güncelleme sırasında cihazı kapatmamaktır.",
      tip: "Ayda bir veya arayüz takılmaya başladığında telefonu normal yoldan yeniden başlat.",
      basis: "İşletim sistemi yeniden başlatma davranışı",
      tags: ["yeniden başlat", "kapatma", "yazılım", "performans"],
    },
    {
      id: "widget-pil",
      category: "yazilim",
      verdict: "kismen",
      question: "Widget ve hava durumu uygulamaları pili sömürür mü?",
      short: "Kısmen. Sürekli konum kullanan, sık yenilenen ve canlı animasyonlu widget'lar pili etkileyebilir; statik/sade widget'ların etkisi sınırlıdır.",
      detail: "Konum izni \"her zaman\" açık olan hava durumu, sürekli arka plan verisi çeken sosyal medya widget'ları ve yüksek yenileme sıklığı pil tüketimini artırabilir. Ancak iyi tasarlanmış widget'lar sistem tarafından optimize edilir ve tek başına büyük fark yaratmaz. Pil sorunu yaşıyorsan ayarlardaki pil kullanım listesinde hangi uygulamanın öne çıktığına bak.",
      tip: "Konum iznini \"uygulamayı kullanırken\" yap; ana ekranda gereksiz canlı widget tutma.",
      basis: "Arka plan konum ve widget yenileme davranışı",
      tags: ["widget", "hava durumu", "pil", "konum", "arka plan"],
    },
    {
      id: "guncelleme-gelmez",
      category: "yazilim",
      verdict: "kismen",
      question: "Android güncellemesi almayan telefon çöp olur mu?",
      short: "Kısmen. Güncelleme almayan cihaz güvenlik riski ve uygulama uyumluluğu sorunları yaşayabilir; ama hemen kullanılmaz hâle gelmez.",
      detail: "Güvenlik yamaları aylardır gelmiyorsa cihaz yeni açıklara karşı savunmasız kalır ve bankacılık gibi hassas uygulamalar zamanla destek vermeyi bırakabilir. Buna karşılık temel kullanım, arama, mesajlaşma ve birçok yerel uygulama bir süre daha çalışır. Güncelleme önceliği olan bir kullanıcı için uzun destek taahhüdü önemli bir kriter, ama \"güncelleme yok = çöp\" demek abartıdır.",
      tip: "En az güvenlik yaması alıp almadığını kontrol et; kritik işlemler için eski sürümde bankacılık uygulaması kullanma.",
      basis: "Güvenlik yaması yaşam döngüsü ve uygulama uyumluluğu",
      tags: ["güncelleme", "android", "güvenlik", "yazılım", "destek"],
    },
    {
      id: "ios-arka-plan",
      category: "yazilim",
      verdict: "kismen",
      question: "iPhone'da arka plan uygulamalarını kapatmak şarjı uzatır mı?",
      short: "Kısmen. iOS zaten arka plan uygulamalarını yönetir; çoğu uygulamayı kapatmak şarjı uzatmaz, hatta yeniden açılışta daha fazla tüketebilir.",
      detail: "iOS uygulamaları askıya alır ve arka planda yalnızca sınırlı işlem yapmalarına izin verir. Konum veya arka plan yenileme gibi izinler pil tüketimini artırabilir; bunları Ayarlar > Pil bölümünden kısıtlamak daha etkilidir. Sürekli uygulama kapatan kullanıcılar farkı genelde hissetmez; yalnızca takılan bir uygulama varsa kapatmak işe yarayabilir.",
      tip: "Pil tüketimini azaltmak için arka plan yenileme ve konumu kısıtla; her uygulamayı elle kapatma.",
      basis: "iOS arka plan yaşam döngüsü",
      tags: ["iphone", "ios", "arka plan", "pil", "uygulama"],
    },

    /* ------------------------------ Satın Alma ------------------------------ */
    {
      id: "64gb",
      category: "satin",
      verdict: "tartisma",
      question: "64 GB depolama herkese yeter mi?",
      short: "Tartışmalı. Sadece mesajlaşma ve hafif uygulamalar için yeter; fotoğraf/video çeken, oyun oynayan ve çevrimdışı içerik indiren biri için hızla dolar.",
      detail: "Sistem dosyaları zaten 20–30 GB yer kaplar; kalan alan uygulamalar, güncellemeler, fotoğraflar ve önbellekle azalır. Depolama dolduğunda telefon yavaşlar, güncellemeler yüklenemez. Bulut depolama yardımcı olsa da internet olmadan erişim ve yükleme süresi dezavantajdır. Uzun süre kullanmayı planlıyorsan en az 128 GB, tercihen 256 GB daha rahattır.",
      tip: "Fotoğraf/video ve oyun varsa 128 GB altını önerme; microSD yuvası varsa yine de dahili depolamayı önceliklendir.",
      basis: "Sistem dosyası boyutu ve uygulama depolama ihtiyacı",
      tags: ["depolama", "64gb", "128gb", "satın alma"],
    },
    {
      id: "microsd",
      category: "satin",
      verdict: "efsane",
      question: "microSD kart dahili depolama kadar hızlıdır mı?",
      short: "Hayır. microSD kartlar genellikle dahili UFS depolamadan çok daha yavaştır; uygulama ve oyun kurulumunu da çoğu cihaz desteklemez.",
      detail: "Dahili depolama UFS standardıyla yüksek okuma-yazma hızları sunar; microSD kart ise özellikle rastgele okuma/yazmada geride kalır. Bu yüzden kartta saklanan fotoğraf, video ve müzik sorunsuz çalışsa da ağır uygulamalar veya güncellemeler yavaşlayabilir. Kartın bozulma riski ve düşük kaliteli kartlarda veri kaybı ihtimali de vardır.",
      tip: "microSD'yi ana depolama değil, medya arşivi olarak kullan; U3/V30 gibi hızlı bir kart seç.",
      basis: "UFS ile microSD arayüz hızları",
      tags: ["microsd", "hafıza kartı", "depolama", "satın alma"],
    },
    {
      id: "esim",
      category: "satin",
      verdict: "tartisma",
      question: "eSIM fiziksel SIM'den daha kötüdür mü?",
      short: "Tartışmalı. eSIM seyahat ve çift hat kullanımını kolaylaştırır; bazı operatörlerde destek, cihaz değiştirme ve aktivasyon süreçleri hâlâ sorunlu olabilir.",
      detail: "eSIM cihaza gömülü olduğu için SIM yuvasına yer açır ve profil indirmeyi kolaylaştırır. Yurt dışında yerel eSIM paketleri pratik olabilir. Ancak operatörün eSIM desteği, QR kod/aktivasyon süreci, cihaz değiştirirken transfer ve fiziksel SIM'e dönüş gibi işlemler her ülkede pürüzsüz değildir. Bazı ucuz modellerde eSIM hiç yoktur.",
      tip: "Sık seyahat ediyorsan eSIM avantajlı; kritik hatta operatörünün eSIM desteğini ve aktivasyon sürecini önceden sor.",
      basis: "GSMA eSIM spesifikasyonu ve operatör uygulamaları",
      tags: ["esim", "sim", "operatör", "yurt dışı", "satın alma"],
    },
    {
      id: "yenilenmis",
      category: "satin",
      verdict: "kismen",
      question: "Yenilenmiş / teşhir ürün sıfır üründen farksızdır mı?",
      short: "Kısmen. Yenilenmiş ürünler test edilip yeni parçalarla onarılabilir; ama pil sağlığı, garanti kapsamı ve kozmetik durum değişebilir.",
      detail: "Yenilenmiş telefonlar genellikle dış kasası ve bataryası değiştirilerek satılır; yasal garanti sunulur. Ancak \"yenilenmiş\" her ürün aynı kalitede değildir; ekran, kamera veya sensörler orijinal olmayabilir. Teşhir ürünler ise mağazada sergilenmiş, kozmetik çizikleri olabilen cihazlardır. Fiyat avantajı cazip olsa da garanti şartlarını ve iade politikasını okumak gerekir.",
      tip: "Yenilenmiş alırken pil sağlığı, değişen parçalar, garanti süresi ve iade hakkını yazılı iste.",
      basis: "Yenilenmiş ürün mevzuatı ve teşhir ürün uygulamaları",
      tags: ["yenilenmiş", "teşhir", "ikinci el", "garanti", "satın alma"],
    },
    {
      id: "yeni-model",
      category: "satin",
      verdict: "tartisma",
      question: "Yeni modeli beklemek her zaman değer mi?",
      short: "Tartışmalı. Yeni model genelde küçük iyileştirmeler getirir ve çıkış fiyatı yüksek olur; ihtiyacın varsa mevcut modeli almak daha mantıklı olabilir.",
      detail: "Her yıl çıkan yeni model bazen kamera, çipset veya bataryada anlamlı sıçrama yapar; bazen sadece ufak bir yenileme olur. Yeni model çıkınca eski modelin fiyatı düşer, bu da beklemeyi avantaja çevirebilir. Ancak telefonun bozuk veya artık yetmiyorsa aylarca beklemek de gereksizdir. Duyuruları takip edip beklentinin gerçekten ihtiyacını karşılayıp karşılamadığına bak.",
      tip: "Yeni model duyurusunu bekleme süresini ve fiyat farkını değerlendir; acil ihtiyaç varsa bütçeye uygun mevcut modeli al.",
      basis: "Ürün lansman döngüleri ve fiyat eğilimleri",
      tags: ["yeni model", "beklemek", "lansman", "satın alma"],
    },
    {
      id: "5g-sart",
      category: "satin",
      verdict: "tartisma",
      question: "Bugün telefon alırken 5G şart mı?",
      short: "Tartışmalı. Türkiye'de 5G kapsaması ve hızları bölgeye göre değişiyor; 4G çoğu iş için yeterli, ancak uzun vadeli kullanım için 5G'li model daha geleceğe dönük.",
      detail: "5G yüksek hız ve düşük gecikme sunar ancak bunu her yerde göremezsin; bina içi kapsama ve operatör altyapısı belirleyicidir. Ayrıca 5G, pil tüketimini bir miktar artırabilir ve bazı bölgelerde hâlâ sınırlıdır. Telefonu 3–4 yıl kullanmayı planlıyorsan 5G destekli model almak ömür açar; çok bütçe kısıtlıysa 4G model de günlük ihtiyaçları karşılar.",
      tip: "Yaşadığın bölgedeki operatör kapsamasına bak; uzun süre kullanacaksan 5G'li modeli tercih et.",
      basis: "Operatör kapsama ve 5G bant uyumu",
      tags: ["5g", "4g", "şebeke", "satın alma", "türkiye"],
    },
    {
      id: "120hz",
      category: "satin",
      verdict: "efsane",
      question: "120Hz ekran sadece oyunlarda fark eder mi?",
      short: "Hayır. Kaydırma, animasyon ve dokunma tepkisinde günlük kullanımda da fark edilir; ancak pil tüketimini artırabilir.",
      detail: "120Hz ekran saniyede daha fazla kare gösterdiği için kaydırma ve geçişler daha akıcı hissettirir. Bu fark oyun oynamasan bile menülerde ve sosyal medyada belirgindir. Bazı cihazlar 1–120Hz arası uyarlanabilir (LTPO) yenileme hızıyla pil tüketimini dengeler. Sabit 120Hz ise pil ömrünü azaltabilir; ayarlardan 60Hz'e düşürmek mümkündür.",
      tip: "Akıcılık önemliyse 120Hz tercih et; pil ömrü öncelikliyse uyarlanabilir Hz veya 60Hz modu kullan.",
      basis: "Ekran yenileme hızı ve kullanıcı algısı",
      tags: ["120hz", "ekran", "akıcılık", "pil", "satın alma"],
    },
    {
      id: "oled-yanma",
      category: "satin",
      verdict: "kismen",
      question: "OLED ekranlar kaçınılmaz olarak yanar mı?",
      short: "Kısmen. Statik görüntü, yüksek parlaklık ve uzun süreli sabit kullanımda \"burn-in\" riski vardır; modern paneller bunu azaltan önlemler içerir.",
      detail: "OLED piksel yaşlanması zamanla parlaklık düşüşüne ve sabit simgelerin (klavye, oyun arayüzü, durum çubuğu) hayalet görüntüsüne yol açabilir. Bu genellikle aylarca aynı yüksek parlaklıkta statik içerik gösterildiğinde belirginleşir. Üreticiler piksel kaydırma, otomatik parlaklık, düşük frekanslı yenileme ve koruma katmanlarıyla riski azaltır. Normal kullanımda 2–4 yıl içinde ciddi yanma nadirdir.",
      tip: "Parlaklığı otomatikte tut, statik widget'ları ve sürekli açık navigasyon çubuklarını sınırla; uyku süresini kısa tut.",
      basis: "OLED piksel yaşlanması ve üretici koruma önlemleri",
      tags: ["oled", "amoled", "yanma", "burn in", "ekran", "satın alma"],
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

  /** Saf filtre fonksiyonu: sorgu (çok kelimeli, aksan duyarsız), kategori ve sonuç etiketi. */
  function filterMyths(list, { query = "", category = "all", verdict = "all" } = {}) {
    const source = Array.isArray(list) ? list : MYTHS;
    const q = normalize(query);
    const words = q ? q.split(/\s+/).filter(Boolean) : [];
    return source.filter((m) => {
      if (category && category !== "all" && m.category !== category) return false;
      if (verdict && verdict !== "all" && m.verdict !== verdict) return false;
      if (!words.length) return true;
      const hay = normalize([
        m.question, m.short, m.detail, m.tip, m.basis,
        ...(m.tags || []),
      ].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }

  const Data = { CATEGORIES, VERDICTS, MYTHS, normalize, filterMyths };
  root.EfsanelerData = Data;
  if (typeof document === "undefined") return;

  /* ------------------------------ Arayüz ------------------------------ */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const catByKey = new Map(CATEGORIES.map((c) => [c.key, c]));
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function init() {
    const grid = $("#myth-grid");
    if (!grid) return;

    const state = { query: "", category: "all", verdict: "all" };
    const search = $("#myth-search");
    const clearBtn = $("#myth-clear");
    const catsWrap = $("#myth-cats");
    const verdictSel = $("#myth-verdict");
    const countEl = $("#myth-count");
    const empty = $("#myth-empty");
    const cards = new Map();

    // İstatistikler
    const catCount = CATEGORIES.length - 1;
    const totalEl = $("#myth-stat-total");
    const catEl = $("#myth-stat-cats");
    const verdictEl = $("#myth-stat-verdicts");
    if (totalEl) totalEl.textContent = String(MYTHS.length);
    if (catEl) catEl.textContent = String(catCount);
    if (verdictEl) verdictEl.textContent = String(Object.keys(VERDICTS).length);
    const pill = $("#nav-myth-count");
    if (pill) pill.textContent = `${MYTHS.length} efsane`;

    // Kategori çipleri
    const countByCat = {};
    for (const c of CATEGORIES) countByCat[c.key] = c.key === "all" ? MYTHS.length : MYTHS.filter((m) => m.category === c.key).length;
    if (catsWrap) {
      catsWrap.innerHTML = CATEGORIES.map((c) => `<button type="button" class="chip myth-cat-chip ${c.key === "all" ? "active" : ""}" data-cat="${esc(c.key)}" aria-pressed="${c.key === "all"}">
        ${icon(c.icon)}<span>${esc(c.name)}</span><span class="chip-count">${countByCat[c.key]}</span>
      </button>`).join("");
    }

    // Sonuç filtresi
    if (verdictSel) {
      verdictSel.innerHTML = `<option value="all">Tüm sonuçlar</option>` +
        Object.entries(VERDICTS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("");
    }

    // Kartlar
    grid.innerHTML = MYTHS.map((m) => {
      const cat = catByKey.get(m.category) || { name: m.category, icon: "info" };
      const verdict = VERDICTS[m.verdict] || { label: m.verdict };
      return `<details class="myth-card" id="myth-${esc(m.id)}" data-cat="${esc(m.category)}" data-verdict="${esc(m.verdict)}">
        <summary class="myth-summary">
          <span class="myth-meta">
            <span class="myth-cat">${icon(cat.icon)}${esc(cat.name)}</span>
            <span class="verdict verdict-${esc(m.verdict)}">${esc(verdict.label)}</span>
          </span>
          <h2 class="myth-q">${esc(m.question)}</h2>
          <p class="myth-short">${esc(m.short)}</p>
          <span class="myth-open-hint">Detayı oku ${icon("chevron")}</span>
        </summary>
        <div class="myth-body">
          <p>${esc(m.detail)}</p>
          ${m.tip ? `<div class="myth-tip">${icon("check")}<span><b>Pratik tavsiye:</b> ${esc(m.tip)}</span></div>` : ""}
          ${m.basis ? `<p class="myth-basis">${icon("info")}<span><b>Dayanak:</b> ${esc(m.basis)}</span></p>` : ""}
        </div>
      </details>`;
    }).join("");
    $$(".myth-card", grid).forEach((el) => cards.set(el.dataset.cat + "|" + el.dataset.verdict + "|" + el.id, el));

    function applyFilters() {
      const filtered = filterMyths(MYTHS, state);
      const ids = new Set(filtered.map((m) => "myth-" + m.id));
      for (const el of cards.values()) el.hidden = !ids.has(el.id);
      if (countEl) {
        const total = MYTHS.length;
        countEl.textContent = filtered.length === total
          ? `${total} efsane gösteriliyor`
          : `${filtered.length} / ${total} efsane gösteriliyor`;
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

    function setCategory(key) {
      state.category = key;
      applyFilters();
    }

    if (search) {
      search.addEventListener("input", () => {
        state.query = search.value;
        applyFilters();
      });
      search.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && search.value) {
          search.value = "";
          state.query = "";
          applyFilters();
        }
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (search) {
          search.value = "";
          search.focus();
        }
        state.query = "";
        applyFilters();
      });
    }
    if (catsWrap) {
      catsWrap.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cat]");
        if (btn) setCategory(btn.dataset.cat);
      });
    }
    if (verdictSel) {
      verdictSel.addEventListener("change", () => {
        state.verdict = verdictSel.value;
        applyFilters();
      });
    }
    const resetBtn = $("#myth-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = "";
        state.category = "all";
        state.verdict = "all";
        if (search) search.value = "";
        if (verdictSel) verdictSel.value = "all";
        applyFilters();
      });
    }

    applyFilters();

    // Doğrudan bir efsaneye bağlantı (#myth-id) gelindiyse aç ve kaydır
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target && target.classList.contains("myth-card")) {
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
