/* ==========================================================================
   En İyi Tel — Telefon markalarının hikayeleri (veri + arayüz)
   Katalogdaki güncel markalar + tarihe karışmış / sektörden çekilmiş markalar.
   Veri kısmı ağ gerektirmez; Node testlerinde vm ile yüklenebilir.
   ========================================================================== */
(function (root) {
  "use strict";

  const STATUSES = [
    { key: "all", name: "Tümü" },
    { key: "active", name: "Aktif", desc: "Hâlâ telefon üretiyor" },
    { key: "limited", name: "Sınırlı / Niş", desc: "Bölgesel, lisanslı veya niş" },
    { key: "withdrawn", name: "Sektörden çekildi", desc: "Telefon üretimini durdurdu" },
  ];

  const BRANDS = [
    /* ----------------------------- Büyük oyuncular ----------------------------- */
    {
      id: "samsung", name: "Samsung", country: "Güney Kore", founded: "1938", status: "active",
      short: "Ticaret şirketi olarak doğdu; bugün dünyanın en büyük telefon üreticilerinden biri ve katlanabilir ekranların öncüsü.",
      story: "Samsung 1938'de balık, sebze ve meyve ticaretiyle başladı; zamanla elektronik, kimya, inşaat ve finans alanlarına yayıldı. İlk mobil telefonu 1988'deki SH-100'dü. 2009'da Android'e geçiş yaptı; 2010'da Galaxy S, 2011'de Galaxy Note ile akıllı telefon pazarında zirveye oynadı. Bugün Galaxy S, Z Fold/Flip ve A serileriyle hem amiral gemisi hem bütçe segmentinde güçlü; ayrıca ekran ve bellek üretiminde sektörü besliyor.",
      models: ["Galaxy S", "Galaxy Note", "Galaxy Z Fold", "Galaxy Z Flip", "Galaxy A"],
      legacy: "Yıllarca dünyanın en çok telefon satan markası; katlanabilir telefonları ana akıma taşıyan şirket.",
    },
    {
      id: "apple", name: "Apple", country: "ABD", founded: "1976", status: "active",
      short: "2007'de iPhone ile cep telefonu algısını değiştirdi; kapalı ekosistem, uzun güncelleme ve güçlü kamera/video ile tanınıyor.",
      story: "Apple, Steve Jobs ve Steve Wozniak tarafından 1976'da kuruldu; önce kişisel bilgisayarlarla, ardından iPod ve iTunes müzik ekosistemiyle büyüdü. 2007'de ilk iPhone'u tanıttı ve dokunmatik ekranlı akıllı telefon çağını başlattı. App Store (2008), Face ID, kendi A serisi çipleri ve iPhone-X ile ekran çentiği gibi adımlarla sektöre yön verdi. Bugün iPhone, iPad ve Mac'ten oluşan ekosistemin merkezinde.",
      models: ["iPhone (2007)", "iPhone 4", "iPhone X", "iPhone 15 Pro", "iPhone SE"],
      legacy: "Modern akıllı telefonu tanımladı; mobil uygulama ekonomisini ve kapalı ekosistem modelini yaygınlaştırdı.",
    },
    {
      id: "xiaomi", name: "Xiaomi", country: "Çin", founded: "2010", status: "active",
      short: "Fiyat/performans devrimiyle büyüdü; Redmi ve Poco alt markaları, geniş IoT ekosistemi ve 2024'te elektrikli araç hamlesi var.",
      story: "Lei Jun ve ekibi 2010'da Xiaomi'yi kurdu; ilk telefon Mi 1 (2011) çevrim içi satış ve agresif fiyatla büyük ilgi gördü. MIUI (şimdi HyperOS) yazılımı, Redmi ve Poco alt markalarıyla bütçeden amiral gemisine uzanan bir yelpaze oluşturdu. Akıllı ev cihazlarından elektrikli bisiklete, hatta 2024'te tanıtılan SU7 elektrikli otomobile kadar genişleyen bir ekosisteme sahip.",
      models: ["Mi 1", "Redmi Note", "Poco F", "Xiaomi 14 Ultra", "Mi Band"],
      legacy: "Çevrim içi satış ve fiyat/performans stratejisini küreselleştirdi; telefon şirketinden teknoloji ekosistemine dönüştü.",
    },
    {
      id: "google", name: "Google", country: "ABD", founded: "1998", status: "active",
      short: "Android işletim sisteminin sahibi; Nexus ve Pixel serileriyle yazılım, hesaplamalı fotoğrafçılık ve uzun güncellemede öne çıkıyor.",
      story: "Google 1998'de arama motoru olarak kuruldu. 2005'te Android'i satın alıp 2008'de ilk Android telefon HTC Dream'ı piyasaya sürdü. Nexus programıyla (2010-2016) üretici ortaklarına referans cihazlar yaptı; 2016'da Pixel markasını doğurdu. Pixel'in güçlü yanı hesaplamalı fotoğrafçılık, temiz Android ve 7 yıla kadar güncelleme taahhüdü oldu. 2021'de ilk Tensor çipine geçti.",
      models: ["Nexus One", "Pixel 2", "Pixel 8 Pro", "Pixel Fold", "Pixel 9 Pro"],
      legacy: "Android ekosisteminin mimarı; yazılım odaklı kamera ve güncelleme anlayışını popülerleştirdi.",
    },
    {
      id: "huawei", name: "Huawei", country: "Çin", founded: "1987", status: "active",
      short: "Telekomünikasyon ekipmanından telefon devine dönüştü; ABD yaptırımlarından sonra HarmonyOS ve kendi çiplerine yöneldi.",
      story: "Huawei'yi Ren Zhengfei 1987'de Shenzhen'de kurdu; önce telefon santralleri ve ağ ekipmanı üretti. 2000'lerde tüketici telefonlarına girdi; Ascend P/Mate ve P serisiyle amiral gemisi segmentine yükseldi. 2019'daki ABD yaptırımları Google Mobil Hizmetleri ve gelişmiş çip tedarikini kesti; Huawei HarmonyOS'u, kendi Kirin çiplerini ve AppGallery'yi geliştirdi. Mate X serisiyle katlanabilirlerde de iddialı.",
      models: ["Ascend P6", "Mate 20 Pro", "P30 Pro", "Mate X", "nova"],
      legacy: "Küresel telefon pazarının en hızlı yükselen isimlerindendi; yaptırımlar sonrası bağımsız işletim sistemi ve çip ekosistemi kurdu.",
    },
    {
      id: "honor", name: "Honor", country: "Çin", founded: "2013", status: "active",
      short: "Huawei'nin gençlere yönelik alt markasıyken 2020'de bağımsızlaştı; Magic serisi ve katlanabilirleriyle küresel pazarda büyüyor.",
      story: "Honor 2013'te Huawei'nin çevrim içi satışa odaklı alt markası olarak doğdu; genç kullanıcıları hedefleyen uygun fiyatlı modellerle tanındı. 2020'de ABD yaptırımları nedeniyle Huawei'den ayrılıp bağımsız bir şirket oldu ve Google hizmetlerine yeniden erişti. Magic amiral gemisi serisi ve Magic V katlanabilirleriyle yeniden güçlü bir oyuncu hâline geldi.",
      models: ["Honor 8", "Honor Magic", "Magic V", "Magic V Flip", "Honor X"],
      legacy: "Zorunlu bir ayrılıktan başarılı bir bağımsız markaya dönüşen nadir örneklerden biri.",
    },
    {
      id: "oppo", name: "Oppo", country: "Çin", founded: "2004", status: "active",
      short: "BBK grubundan doğdu; Find ve Reno serileri, kamera yenilikleri, ColorOS ve Find N katlanabilirleriyle tanınıyor.",
      story: "Oppo 2004'te BBK Electronics bünyesinde kuruldu; başta MP3 ve DVD oynatıcılar üretti, sonra telefonlara yöneldi. Düğün telefonu ve selfie kamerası odaklı modellerle Asya'da hızla büyüdü. Find serisi amiral gemileri, Reno orta-üst segmenti ve ColorOS arayüzüyle küresel pazara açıldı. OnePlus ve Realme kardeş markalarla aynı ekosistemden besleniyor; Find N serisiyle katlanabilir pazarında da var.",
      models: ["Oppo Find X", "Reno", "Find N", "Oppo A"],
      legacy: "BBK ekosisteminin küresel yüzü; kamera ve şarj teknolojilerini orta segmente taşıdı.",
    },
    {
      id: "vivo", name: "Vivo", country: "Çin", founded: "2009", status: "active",
      short: "Müzik ve selfie odaklı başladı; ZEISS işbirliğiyle kamera, X serisiyle amiral gemisi ve iQOO ile oyun pazarına yöneldi.",
      story: "Vivo 2009'da BBK bünyesinde kuruldu; ilk yıllarda ince gövde, iyi ses ve selfie kamerasıyla öne çıktı. X serisi amiral gemilerinde ZEISS ile optik işbirliği yaparak fotoğrafçılık iddiasını güçlendirdi. V serisi orta segmentte, iQOO alt markası ise performans/oyun odaklı modellerde konumlandı. X Fold serisiyle katlanabilir pazarına da girdi.",
      models: ["Vivo X", "Vivo V", "Vivo Y", "X Fold", "iQOO"],
      legacy: "Kamera ortaklıkları ve sahada güçlü perakende ağıyla küresel ölçekte büyüdü.",
    },
    {
      id: "oneplus", name: "OnePlus", country: "Çin", founded: "2013", status: "active",
      short: "“Amiral gemisi katili” sloganıyla doğdu; davetiye sistemi, akıcı OxygenOS'u ve OnePlus Open katlanabiliğiyle biliniyor.",
      story: "OnePlus, eski Oppo yöneticisi Pete Lau ve Carl Pei tarafından 2013'te kuruldu. OnePlus One (2014) yüksek donanımı düşük fiyatla sunup davetiye sistemiyle merak uyandırdı. OxygenOS'un akıcılığı ve hızlı güncellemeleri markanın kimliği oldu; Nord serisiyle orta segmente indi. 2021'de Oppo ile daha sıkı entegre oldu; OnePlus Open ile katlanabilir pazarına adım attı.",
      models: ["OnePlus One", "OnePlus 7 Pro", "Nord", "OnePlus Open", "OnePlus 13"],
      legacy: "Kullanıcı topluluğu ve fiyat/performans dengesiyle niş bir hayran kitlesi yarattı.",
    },
    {
      id: "realme", name: "Realme", country: "Çin", founded: "2018", status: "active",
      short: "Oppo'dan ayrılan genç bir marka; uygun fiyatlı performans ve hızlı şarjla özellikle genç kullanıcılara ulaştı.",
      story: "Realme 2018'de Oppo'nun eski yöneticisi Sky Li tarafından bağımsız bir marka olarak kuruldu. Kısa sürede Hindistan ve Güneydoğu Asya'da büyüdü; GT serisiyle performans, C serisiyle bütçe, Narzo ile çevrim içi satış odaklı modeller sundu. Yüksek watt'lı şarjı orta segmente taşıyan markalardan biri oldu. Bugün küresel genişlemesini sürdürüyor.",
      models: ["realme GT", "realme C", "Narzo", "realme Number"],
      legacy: "Sektörün en hızlı büyüyen genç markalarından biri; hızlı şarjı erişilebilir kıldı.",
    },
    {
      id: "motorola", name: "Motorola", country: "ABD", founded: "1928", status: "active",
      short: "Ticari cep telefonunu icat etti; RAZR efsanesi ve bugünkü katlanabilir Razr/Edge modelleriyle yeniden sahnede.",
      story: "Motorola 1928'de araba radyosu üreterek başladı; 1983'te ilk ticari elde taşınan cep telefonu DynaTAC 8000X'i sundu. StarTAC ve 2004'teki RAZR V3 tasarımıyla ikonikleşti. 2011'de Google'a satıldı, 2014'te Lenovo'ya geçti. Moto G ile bütçe segmentini, Edge serisiyle üst segmenti hedefledi; katlanabilir Razr modelleriyle efsanevi ismini geri getirdi.",
      models: ["DynaTAC 8000X", "StarTAC", "RAZR V3", "Moto G", "Razr 60"],
      legacy: "Cep telefonunu icat eden şirket; tasarım ve katlanabilir flip telefonların simgesi.",
    },
    {
      id: "nokia", name: "Nokia", country: "Finlandiya", founded: "1865", status: "limited",
      short: "Kâğıt fabrikasından dünyanın telefon liderliğine uzanan efsane; akıllı telefon çağını kaçırdı, bugün lisanslı marka olarak yaşıyor.",
      story: "Nokia 1865'te Finlandiya'da kâğıt fabrikası olarak kuruldu; kauçuk, kablo ve elektronik üretimiyle büyüdü. 1980'lerde telefonlara yöneldi; 1990'larda GSM telefonlarıyla dünyaya açıldı. 2110, 3310, N95 ve Symbian işletim sistemiyle 2000'lerin başında pazar lideriydi. iPhone ve Android dalgasına geç kalınca Microsoft'a satıldı (2014), Lumia serisi tutmadı. 2016'dan sonra HMD Global lisansıyla Android Nokia'lar ve bütçe telefonları üretildi.",
      models: ["Nokia 2110", "Nokia 3310", "N95", "Lumia 920", "Nokia 3310 (2017)"],
      legacy: "Sektörün en ikonik markası; dayanıklılık ve güvenilirlik denince akla ilk gelen isim.",
    },
    {
      id: "sony", name: "Sony", country: "Japonya", founded: "1946", status: "active",
      short: "Walkman ve PlayStation'ın sahibi; Xperia serisiyle kamera, ses ve premium tasarım odaklı niş akıllı telefonlar üretiyor.",
      story: "Sony 1946'da kuruldu; radyo, televizyon, Walkman ve PlayStation ile tüketici elektroniğinin devi oldu. 2001'de Ericsson'la Sony Ericsson ortaklığına girdi; 2012'de Ericsson hisselerini satın alıp markayı Sony'ye çevirdi. Xperia serisi, Alpha kamera ve CineAlta video tekniklerini telefonlara taşımasıyla bilinir. Pazar payı düşük olsa da kamera/ses tutkunlarına premium cihazlar sunmayı sürdürüyor.",
      models: ["Xperia Z", "Xperia 1", "Xperia 5", "Xperia Pro"],
      legacy: "Sony Ericsson mirasını devraldı; telefonlarda profesyonel kamera ve ses teknolojisini savunuyor.",
    },
    {
      id: "sony-ericsson", name: "Sony Ericsson", country: "İsveç / Japonya / İngiltere", founded: "2001", status: "withdrawn",
      short: "2000'lerin müzikli ve kameralı telefonlarının simgesi; Walkman ve Cyber-shot telefonlarla bir döneme damga vurdu.",
      story: "Sony Ericsson, 2001'de Sony ve Ericsson'un telefon birimlerini birleştirmesiyle doğdu. T68i, W800i Walkman telefonu ve K800i Cyber-shot kamera telefonu gibi modeller gençler arasında kült hâline geldi. Akıllı telefon yarışında iPhone ve Android karşısında gecikti; 2012'de Sony, Ericsson'un hisselerini satın alarak markayı sonlandırdı.",
      models: ["T68i", "W800i", "K800i", "Xperia X10", "Xperia Play"],
      legacy: "Müzik ve fotoğrafı telefona taşıyan tasarım efsanesi; bugünkü Sony Xperia'nın temeli.",
    },
    {
      id: "lg", name: "LG", country: "Güney Kore", founded: "1947", status: "withdrawn",
      short: "Kimya ve elektronik devi; Chocolate, G ve V serileriyle yenilikçi telefonlar yaptı, 2021'de mobil bölümünü kapattı.",
      story: "LG 1947'de Lucky-Goldstar adıyla kimya ve elektronik şirketi olarak kuruldu. 1990'larda telefon üretimine başladı; 2006'daki Chocolate tasarımı ve Prada işbirliği moda telefon akımını başlattı. G2, G4, V10, V60 ve döner ekranlı Wing gibi deneysel modellerle öne çıktı. Sürekli zarar eden mobil birimi 2021'de kapatıldı; LG bugün televizyon, beyaz eşya ve elektronikte devam ediyor.",
      models: ["Chocolate", "LG G2", "LG V10", "LG Wing", "LG Velvet"],
      legacy: "Cesur tasarım denemelerinin adresi; mobil pazarın zorlu rekabetinde çekilmek zorunda kalan dev.",
    },
    {
      id: "htc", name: "HTC", country: "Tayvan", founded: "1997", status: "limited",
      short: "İlk Android telefonu üretti; One M7/M8 ile tasarım ödülleri aldı, sonra VR'a yönelip telefon pazarında küçüldü.",
      story: "HTC (High Tech Computer) 1997'de Cher Wang tarafından kuruldu; başlarda Windows Mobile tabanlı cihazlar üreten bir ODM'ydi. 2008'de T-Mobile G1 ile ilk Android telefonu piyasaya sürdü. Sense arayüzü, Desire serisi ve metal gövdeli One M7/M8 ile zirveye çıktı. 2011'de ABD pazarında liderdi; ardından Samsung ve Apple karşısında geriledi. 2017'de Pixel ekibini Google'a sattı ve ağırlığını Vive VR'a verdi.",
      models: ["T-Mobile G1", "HTC Desire", "One M7", "One M8", "HTC U11"],
      legacy: "Android'in ilk günlerinin öncüsü; telefon tasarımında metal ve ses kalitesi standartlarını yükseltti.",
    },
    {
      id: "blackberry", name: "BlackBerry", country: "Kanada", founded: "1984", status: "withdrawn",
      short: "Fiziksel klavyeli telefonların ve mobil e-postanın kralıydı; dokunmatik ekran devrimine yenildi, yazılıma yöneldi.",
      story: "Şirket 1984'te Research In Motion (RIM) adıyla kuruldu; önce kablosuz veri sistemleri ve çağrı cihazları üretti. 2002'den itibaren BlackBerry adıyla push e-posta ve QWERTY klavyeli telefonlarla iş dünyasının standardı oldu. 2008'de pazarın zirvesindeyken iPhone ve Android'in dokunmatik ekran dalgası karşısında geriledi. BlackBerry 10 denemesi tutmadı; 2016'da donanım üretimini durdurdu ve bugün siber güvenlik yazılımlarına odaklanıyor.",
      models: ["BlackBerry 850", "BlackBerry Pearl", "Curve", "Bold 9000", "KeyOne"],
      legacy: "Mobil e-postayı ve klavyeli telefon kültürünü tanımladı; kurumsal mobil güvenliğin öncüsü oldu.",
    },
    {
      id: "microsoft", name: "Microsoft", country: "ABD", founded: "1975", status: "withdrawn",
      short: "Windows Phone ve Lumia ile üçüncü ekosistemi kurmaya çalıştı; Nokia'yı satın aldı ama telefon işinden çekildi.",
      story: "Microsoft 1975'te yazılım şirketi olarak kuruldu; 2000'lerde Windows Mobile ile kurumsal PDA pazarında yer aldı. 2010'da Windows Phone'u tanıttı; 2014'te Nokia'nın telefon birimini satın alarak Lumia serisini devraldı. Lumia 920/950 gibi modeller iyi kameralara sahipti ancak uygulama ekosistemi zayıf kaldı. 2016'da özellikli telefon işini sattı; 2020'de çift ekranlı Surface Duo'yu denedi ve 2023'te telefon donanımından tamamen çekildi.",
      models: ["Windows Mobile", "Lumia 920", "Lumia 950", "Surface Duo"],
      legacy: "Mobil yazılımda üçüncü ekosistem denemesi; Surface Duo ile katlanabilir/çift ekranlı form faktörünü erken denedi.",
    },
    {
      id: "palm", name: "Palm", country: "ABD", founded: "1992", status: "withdrawn",
      short: "PalmPilot ile cep bilgisayarını icat etti; Treo ve webOS'lu Pre ile akıllı telefon tarihine iz bıraktı.",
      story: "Palm 1992'de kuruldu ve 1996'da PalmPilot ile avuç içi bilgisayarı kitlelere tanıttı. 2000'lerde Treo serisiyle telefon + PDA birleşimini popülerleştirdi. 2009'da webOS işletim sistemli Palm Pre'yi tanıttı; çoklu görev ve kart tabanlı arayüzü çağının ötesindeydi. HP 2010'da Palm'ı satın aldı ancak webOS donanımı tutmadı; marka sonradan lisanslı aksesuar/yardımcı cihazlarda kullanıldı.",
      models: ["PalmPilot", "Treo 650", "Palm Pre", "Palm Pixi"],
      legacy: "Dokunmatik mobil arayüz ve çoklu görev fikirlerinin öncülerinden biri.",
    },
    {
      id: "sharp", name: "Sharp", country: "Japonya", founded: "1912", status: "limited",
      short: "Japon ekran ve elektronik devi; Aquos telefonlarıyla Japonya'da güçlü, Foxconn çatısı altında niş devam ediyor.",
      story: "Sharp 1912'de kuruldu; hesap makinesi, televizyon ve LCD ekran teknolojileriyle tanındı. Japonya'da uzun yıllar operatörlere özel Aquos telefonlar üretti; ekran ve kamera yeniliklerini bu modellerde gösterdi. 2016'da Tayvanlı Foxconn (Hon Hai) tarafından satın alındı. Bugün ağırlıklı olarak Japonya pazarına ve niş modellere odaklanıyor.",
      models: ["Aquos SH", "Aquos R", "Aquos Zero"],
      legacy: "Ekran teknolojilerini telefonlara taşıyan Japon mühendislik ekolünün temsilcisi.",
    },
    {
      id: "asus", name: "Asus", country: "Tayvan", founded: "1989", status: "active",
      short: "Anakart ve laptop devi; ZenFone serisi ve ROG Phone oyun telefonlarıyla niş ama sadık bir kitleye sahip.",
      story: "Asus 1989'da anakart üretimiyle başladı; 2000'lerde laptop ve netbook pazarında büyüdü. 2014'te ZenFone serisiyle akıllı telefonlara girdi; uygun fiyatlı modeller ve sonradan kompakt amiral gemileriyle dikkat çekti. 2018'de ROG Phone ile oyun telefonu kategorisini ciddiye alan ilk büyük markalardan biri oldu. Telefon pazarındaki payı sınırlı olsa da oyun ve kompaktlık odaklı modelleri sürüyor.",
      models: ["ZenFone", "ROG Phone", "Zenfone 9", "ROG Phone 8"],
      legacy: "Oyun telefonlarını ana akıma taşıyan ve kompakt amiral gemisi geleneğini koruyan marka.",
    },
    {
      id: "nothing", name: "Nothing", country: "Birleşik Krallık", founded: "2020", status: "active",
      short: "Şeffaf tasarım ve Glyph ışıklarıyla dikkat çeken genç marka; OnePlus'ın kurucularından Carl Pei'nin girişimi.",
      story: "Nothing, OnePlus'ı büyüten Carl Pei tarafından 2020'de Londra'da kuruldu. Amaç, kalabalık telefon pazarında tasarım ve yazılım sadeliğiyle fark yaratmaktı. 2022'de şeffaf arka kapaklı Phone (1) büyük yankı uyandırdı; Glyph LED ışıkları ve sade Nothing OS markanın imzası oldu. Phone (2), (2a) ve (3) ile orta-üst segmente yayıldı; CMF by Nothing alt markasıyla uygun fiyatlı ürünler çıkarıyor.",
      models: ["Phone (1)", "Phone (2)", "Phone (2a)", "Phone (3)", "CMF Phone"],
      legacy: "2020'lerin tasarım odaklı yeni nesil telefon girişimi; şeffaflık ve arayüz sadeliğini popülerleştirdi.",
    },

    /* --------------------------- Bütçe & niş markalar --------------------------- */
    {
      id: "tecno", name: "Tecno", country: "Çin / Hong Kong", founded: "2006", status: "active",
      short: "Transsion çatısı altında özellikle Afrika ve gelişen pazarlarda büyüyen marka; Phantom katlanabilirleri ve Camon serisi var.",
      story: "Tecno, Transsion Holdings bünyesinde 2006'da kuruldu; Afrika, Güney Asya ve Orta Doğu'da uygun fiyatlı telefonlarla güçlü bir ağ kurdu. Yerel kullanıcı ihtiyaçlarına göre geliştirilen kamera yazılımları ve uzun pil ömrüyle biliniyor. Camon ve Spark serileri kitlesel pazara, Phantom serisi ise amiral gemisi ve katlanabilir (Phantom V Fold/Flip) segmentine hitap ediyor.",
      models: ["Camon", "Phantom V Fold", "Phantom V Flip", "Spark"],
      legacy: "Gelişen pazarlarda yerelleştirilmiş ürün stratejisinin en başarılı örneklerinden biri.",
    },
    {
      id: "infinix", name: "Infinix", country: "Çin / Hong Kong", founded: "2013", status: "active",
      short: "Transsion'un çevrim içi satışa odaklı genç markası; uygun fiyatlı oyun ve uzun pil modelleriyle biliniyor.",
      story: "Infinix 2013'te Transsion bünyesinde kuruldu; özellikle çevrim içi kanallarda satılan bütçe dostu telefonlara odaklandı. Note, Hot ve Zero serileriyle genç kullanıcılara ulaştı; yüksek yenileme hızlı ekranlar ve büyük bataryaları uygun fiyata taşıdı. Zero Flip modeliyle katlanabilir segmente de girdi. Hızlı şarj ve şarj konseptleriyle dikkat çekiyor.",
      models: ["Infinix Note", "Infinix Hot", "Zero Flip", "Zero 30"],
      legacy: "Bütçe segmentinde yüksek özellikli donanımı çevrim içi satışla buluşturdu.",
    },
    {
      id: "itel", name: "Itel", country: "Çin / Nijerya", founded: "2007", status: "active",
      short: "Transsion'un giriş seviyesi markası; özellikle Afrika ve Güney Asya'da ilk telefonunu alanlara ulaşıyor.",
      story: "Itel, Transsion grubunun en erişilebilir markası olarak özellikli telefonlar ve giriş seviyesi Android modeller üretiyor. Afrika ve Güney Asya'da geniş bir bayi ağı ve düşük fiyat politikasıyla milyonlarca kullanıcıya ulaştı. Son yıllarda büyük bataryalı akıllı telefonlar ve akıllı saat/aksesuar ekosistemiyle ürün yelpazesini genişletiyor.",
      models: ["itel A serisi", "itel S serisi", "itel feature phone"],
      legacy: "Gelişen pazarlarda dijital kapsayıcılığın kapısını açan giriş seviyesi marka.",
    },
    {
      id: "micromax", name: "Micromax", country: "Hindistan", founded: "2000", status: "limited",
      short: "Bir dönem Hindistan'ın en büyük yerel telefon markasıydı; Canvas serisiyle kısa sürede zirveye çıktı, sonra Çinli rakiplere yenildi.",
      story: "Micromax 2000'de Hindistan'da kuruldu; başta bilgisayar ve elektronik ürünlerle uğraştı. 2010'larda Canvas akıllı telefon serisiyle patlama yaptı ve 2014 civarında Hindistan pazarında liderliğe kadar yükseldi. Çinli üreticilerin agresif fiyat ve yüksek özellik yarışı karşısında payı hızla eridi. Marka zaman zaman bütçe telefonları ve yeni girişimlerle dönmeyi deniyor.",
      models: ["Micromax Canvas", "Nitro", "Micromax In"],
      legacy: "Hindistan'ın yerli akıllı telefon dalgasının sembolü; küresel rekabetin hızını gösteren vaka.",
    },
    {
      id: "umidigi", name: "Umidigi", country: "Çin", founded: "2012", status: "active",
      short: "Shenzhen merkezli, çevrim içi satışa odaklı bütçe ve dayanıklı telefon üreticisi.",
      story: "Umidigi 2012'de Shenzhen'de kuruldu; küresel pazarda çoğunlukla çevrim içi kanallar ve ihracat üzerinden satılan uygun fiyatlı akıllı telefonlar üretiyor. A, G ve F serilerinde bütçe dostu modeller sunuyor; ayrıca sağlam gövdeli modeller ve aksesuarlarla ürün çeşitliliğini artırıyor. Marka tanınırlığı sınırlı olsa da fiyat/performans arayan kullanıcılara hitap ediyor.",
      models: ["Umidigi A serisi", "Umidigi G serisi", "Umidigi F serisi"],
      legacy: "Küresel çevrim içi niş pazarda ucuz donanım sağlayan tipik Shenzhen markası.",
    },
    {
      id: "doogee", name: "Doogee", country: "Çin", founded: "2013", status: "active",
      short: "Dayanıklı (rugged) telefon ve tabletleriyle tanınan Shenzhen merkezli marka; büyük batarya ve kalın gövde sevenlere.",
      story: "Doogee 2013'te Shenzhen'de kuruldu; başta bütçe telefonları üretirken zamanla sağlamlaştırılmış (rugged) telefon ve tabletlere odaklandı. S ve V serilerinde darbeye, toza ve suya dayanıklı, büyük bataryalı modeller sunuyor. Küresel pazarda çevrim içi satış ve ihracatla tanınıyor; niş ama sadık bir kullanıcı kitlesi var.",
      models: ["Doogee S serisi", "Doogee V serisi", "Doogee N serisi"],
      legacy: "Uygun fiyatlı dayanıklı telefon pazarının bilinen isimlerinden biri.",
    },
    {
      id: "blackview", name: "Blackview", country: "Çin", founded: "2013", status: "active",
      short: "Dayanıklı BV serisi telefonlar ve bütçe tabletlerle tanınan Shenzhen merkezli üretici.",
      story: "Blackview 2013'te Shenzhen'de kuruldu; başlangıçta bütçe telefonları ve tabletlerle pazara girdi. Zamanla suya, toza ve darbeye dayanıklı BV serisi telefonlarıyla kimlik kazandı. Büyük bataryalar, kalın koruma gövdeleri ve uygun fiyatlar markanın ana vaadi. Oscal alt markasıyla da farklı segmentlere uzanıyor.",
      models: ["Blackview BV serisi", "Blackview Tab", "Blackview A serisi"],
      legacy: "Dayanıklı bütçe telefonlarını küresel e-ticarette popülerleştiren markalardan biri.",
    },
    {
      id: "oscal", name: "Oscal", country: "Çin", founded: "2020'ler", status: "active",
      short: "Blackview'in kardeş/alt markası; uygun fiyatlı dayanıklı telefonlar ve tabletlere odaklanıyor.",
      story: "Oscal, Blackview ile aynı üretim ekosisteminden doğan genç bir marka. S serisi dayanıklı telefonlar ve Pad serisi tabletlerle bütçe dostu, sağlam cihazlar sunuyor. Küresel pazarda çevrim içi satış ve ihracat kanallarıyla büyüyor; amiral gemisi iddiası olmayan, işlev odaklı bir konumda.",
      models: ["Oscal S serisi", "Oscal Pad"],
      legacy: "Dayanıklı cihaz pazarında genç ve uygun fiyatlı bir alternatif.",
    },
    {
      id: "cubot", name: "Cubot", country: "Çin", founded: "2013", status: "active",
      short: "Bütçe segmentine odaklı Shenzhen markası; King Kong gibi dayanıklı modelleriyle biliniyor.",
      story: "Cubot 2013'te Shenzhen'de kuruldu; baştan itibaren uygun fiyatlı akıllı telefonlar üretti. Note ve X serilerinde bütçe dostu modeller sunarken King Kong serisiyle dayanıklı telefon pazarına da girdi. Küresel çapta çevrim içi satış ve ihracatla tanınıyor; sadeliği ve düşük fiyatı ön planda tutuyor.",
      models: ["Cubot Note", "Cubot X", "King Kong"],
      legacy: "Giriş seviyesi donanımı dayanıklı gövdeyle buluşturan niş marka.",
    },
    {
      id: "oukitel", name: "Oukitel", country: "Çin", founded: "2010'lar", status: "active",
      short: "Dev bataryalı ve dayanıklı telefonlarıyla bilinen Shenzhen markası; WP serisi öne çıkar.",
      story: "Oukitel 2010'larda Shenzhen'de kuruldu; uygun fiyatlı akıllı telefonların yanında özellikle dev bataryalı ve sağlamlaştırılmış modelleriyle tanındı. WP serisi dayanıklı telefonlar, U serisi ise bütçe modelleri temsil ediyor. Küresel pazarda çevrim içi satışla kullanıcıya ulaşıyor; pil ömrünü en öncelikli özellik olarak konumlandırıyor.",
      models: ["Oukitel WP", "Oukitel U", "Oukitel RT"],
      legacy: "Batarya odaklı dayanıklı telefon denince akla gelen bütçe markalarından biri.",
    },
    {
      id: "hotwav", name: "Hotwav", country: "Çin", founded: "2010'lar", status: "active",
      short: "Dayanıklı telefon ve tabletlere odaklanan, çevrim içi satışla büyüyen Shenzhen markası.",
      story: "Hotwav, Shenzhen merkezli, özellikle sağlamlaştırılmış telefonlar ve tabletler üreten bir marka. Cyber ve Tab serileriyle zorlu koşullarda çalışan kullanıcılara yöneliyor; geniş batarya ve korumalı gövdeyi uygun fiyatla sunuyor. Küresel pazarda ağırlıklı olarak e-ticaret ve ihracat kanallarında görünüyor.",
      models: ["Hotwav Cyber", "Hotwav Tab"],
      legacy: "Dayanıklı cihaz nişinde ihracat odaklı genç bir oyuncu.",
    },
    {
      id: "rugone", name: "RugOne", country: "Çin", founded: "2020'ler", status: "limited",
      short: "Dayanıklı (rugged) telefonlara odaklanan genç ve niş bir marka; çoğunlukla çevrim içi kanallarda satılıyor.",
      story: "RugOne, zorlu koşullar için tasarlanmış sağlam gövdeli telefonlar üreten genç bir niş marka. Ürün yelpazesi ve dağıtım ağı büyük üreticilere göre sınırlı; daha çok belirli çevrim içi pazarlarda ve ihracat kanallarında bulunuyor. Kullanıcı kitlesi dayanıklılığı ve uzun pil ömrünü önceliklendirenlerden oluşuyor.",
      models: ["RugOne dayanıklı seri"],
      legacy: "Rugged telefon pazarındaki küçük ölçekli niş markalardan biri.",
    },
    {
      id: "zeed", name: "Zeed", country: "Çin", founded: "2020'ler", status: "limited",
      short: "Küçük ölçekli, giriş seviyesi telefon üretimiyle sınırlı kalan niş bir marka.",
      story: "Zeed, telefon pazarında büyük markalarla yarışmak yerine sınırlı pazarlarda giriş seviyesi cihazlar sunan küçük ölçekli markalardan biri. Ürün ve servis ağı sınırlı olduğu için küresel görünürlüğü düşük. Bu tür markalar genellikle ihracat ve çevrim içi satış kanallarında bütçe dostu modellerle yer alır.",
      models: ["Zeed bütçe modelleri"],
      legacy: "Shenzhen merkezli çok sayıda küçük ihracat markasından biri.",
    },
    {
      id: "alcatel", name: "Alcatel", country: "Fransa", founded: "1898 (kökeni)", status: "limited",
      short: "Fransız telekomünikasyon mirası; One Touch serisiyle bütçe telefonlarına damga vurdu, bugün TCL lisansıyla sürüyor.",
      story: "Alcatel'in kökeni 19. yüzyıl sonlarındaki Fransız telekomünikasyon şirketlerine dayanır. 2000'lerde Alcatel One Touch markasıyla uygun fiyatlı telefonlar üretti. Mobil birim 2004'te TCL tarafından satın alındı; Alcatel markası uzun süre TCL çatısı altında bütçe telefonlarında kullanıldı. Bugün markanın telefon görünürlüğü büyük ölçüde lisanslı ve bölgesel modellerle sınırlı.",
      models: ["One Touch Easy", "One Touch Idol", "Alcatel 1"],
      legacy: "Avrupa'nın köklü telekom mirasının bütçe telefonlarındaki devamı.",
    },
    {
      id: "tcl", name: "TCL", country: "Çin", founded: "1981", status: "active",
      short: "Televizyon ve beyaz eşya devi; Alcatel mobilini satın aldı, kendi markasıyla ekran teknolojili bütçe telefonlar üretiyor.",
      story: "TCL 1981'de Huizhou'da kuruldu; televizyon ve ev elektroniğiyle dünyanın en büyük üreticilerinden biri oldu. 2004'te Alcatel'in mobil birimini satın aldı; bir dönem BlackBerry markalı Android telefonları da lisansla üretti. 2019'dan itibaren TCL markalı kendi telefonlarını çıkardı; Nxtpaper gibi kağıt benzeri ekran teknolojilerini uygun fiyata taşıyor.",
      models: ["TCL 20 Pro", "TCL Nxtpaper", "Alcatel One Touch"],
      legacy: "Ekran üretim gücünü telefonlara taşıyan ve eski markaları yaşatan büyük elektronik şirketi.",
    },
    {
      id: "zte", name: "ZTE", country: "Çin", founded: "1985", status: "active",
      short: "Telekom ekipmanı devi; Axon ve Blade serileri, Nubia alt markası ve ABD yaptırımlarıyla çalkantılı bir hikayesi var.",
      story: "ZTE 1985'te Shenzhen'de kuruldu; telefon santralleri ve telekomünikasyon ekipmanı üretti, sonra cep telefonlarına girdi. Blade ve Axon serileriyle global pazarda göründü; 2012'de Nubia alt markasını doğurdu. 2018'deki ABD yaptırımları şirketi ciddi şekilde sarstı. Bugün ağırlıklı olarak operatör ve kurumsal pazarda, ayrıca bütçe telefonlarında aktif.",
      models: ["ZTE Blade", "ZTE Axon", "Nubia Z", "RedMagic"],
      legacy: "Çin'in ilk telekom ekipmanı devlerinden biri; Nubia/RedMagic oyun telefonlarının da kaynağı.",
    },
    {
      id: "nubia", name: "Nubia", country: "Çin", founded: "2012", status: "active",
      short: "ZTE'den doğan marka; Z serisi kamera telefonları ve RedMagic oyun telefonlarıyla tanınıyor.",
      story: "Nubia 2012'de ZTE'nin alt markası olarak kuruldu; kamera odaklı Z serisi ve ekran kenarsız tasarımlarıyla dikkat çekti. 2015'ten sonra ayrı bir şirket yapısına geçti. RedMagic alt markası, fanlı soğutma ve oyun tetikleriyle oyun telefonu nişinin en bilinen isimlerinden biri oldu. Bugün küresel pazarda çevrim içi satışla oyun ve kamera odaklı modeller sunuyor.",
      models: ["Nubia Z", "RedMagic", "Nubia Flip"],
      legacy: "Oyun telefonu kategorisinin en tutarlı temsilcilerinden biri.",
    },
    {
      id: "lenovo", name: "Lenovo", country: "Çin", founded: "1984", status: "limited",
      short: "PC devi; IBM'in bilgisayar işini ve Motorola'yı satın aldı; telefonlarda ağırlıklı olarak Motorola markasını kullanıyor.",
      story: "Lenovo 1984'te Pekin'de kuruldu; kişisel bilgisayarlarda dünya lideri oldu ve 2005'te IBM'in PC birimini satın aldı. 2014'te Motorola Mobility'yi alarak telefon pazarına ciddi bir giriş yaptı. Kendi adıyla LePhone, Vibe ve Legion oyun telefonlarını denedi; bugün akıllı telefon stratejisi büyük ölçüde Motorola markası üzerinden yürüyor.",
      models: ["LePhone", "Lenovo Vibe", "Legion Phone", "ThinkPhone"],
      legacy: "PC gücünü mobil ve oyun telefonlarına taşımaya çalışan; Motorola'yı ayakta tutan şirket.",
    },
    {
      id: "meizu", name: "Meizu", country: "Çin", founded: "2003", status: "limited",
      short: "MP3 çalar üreticisi olarak doğdu; M8 ile Çin'in ilk akıllı telefon dalgasında öncü oldu, sonra odağını otomotiv yazılımına kaydırdı.",
      story: "Meizu 2003'te MP3 çalar üreterek başladı; 2008'de Windows CE tabanlı M8 ile büyük yankı uyandırdı ve Çin akıllı telefon pazarının erken öncülerinden biri oldu. Flyme arayüzü ve MX/Pro serileri sadık bir hayran kitlesi edindi. Alibaba yatırımı ve Geely satın alması sonrası şirket 2022-2023'te odağını Flyme Auto otomotiv yazılımı, AI ve AR cihazlarına kaydırdı; telefon çıkışları büyük ölçüde durdu.",
      models: ["Meizu M8", "MX4", "Meizu Pro", "Meizu 20"],
      legacy: "Çin'in ilk akıllı telefon girişimlerinden biri; Flyme arayüzü ve sadelik odaklı tasarımıyla iz bıraktı.",
    },
    {
      id: "fairphone", name: "Fairphone", country: "Hollanda", founded: "2013", status: "active",
      short: "Adil ticaret ve tamir edilebilirlik odaklı etik telefon girişimi; modüler tasarımıyla farklı bir yol izliyor.",
      story: "Fairphone 2013'te Amsterdam'da, telefon sektöründeki çalışma koşulları ve hammadde sorunlarına dikkat çekmek için kuruldu. Modüler parçaları kullanıcı tarafından kolayca değiştirilebilen telefonlar üretiyor; pil, kamera ve ekran gibi parçalar ayrı satılıyor. Satış hacmi büyük markalarla kıyaslanamaz ama tamir hakkı ve uzun ömürlü tasarım tartışmasında önemli bir referans.",
      models: ["Fairphone 1", "Fairphone 3", "Fairphone 4", "Fairphone 5"],
      legacy: "Tamir edilebilir ve etik üretim odaklı telefon tasarımının öncü örneği.",
    },

    /* ------------------------- Sektörden çekilen markalar ------------------------- */
    {
      id: "siemens", name: "Siemens", country: "Almanya", founded: "1847", status: "withdrawn",
      short: "Alman mühendislik devi; 1990'larda/2000'lerde sağlam telefonlar üretti, mobil birimini BenQ'ya satarak çekildi.",
      story: "Siemens 1847'de Werner von Siemens tarafından kuruldu; telgraf, demiryolu ve elektrik mühendisliğinde dev bir şirket oldu. 1990'larda cep telefonu pazarına girdi; S45, SL45 (MP3 çalabilen ilk telefonlardan) ve M55 gibi modellerle Avrupa'da güçlüydü. 2005'te zarar eden mobil birimini Tayvanlı BenQ'ya sattı ve telefon pazarından çekildi.",
      models: ["Siemens S45", "Siemens SL45", "Siemens M55", "Siemens S65"],
      legacy: "Alman mühendislik kalitesinin telefonlardaki temsili; endüstriyel ve kurumsal teknolojiye geri döndü.",
    },
    {
      id: "benq", name: "BenQ", country: "Tayvan", founded: "1984", status: "withdrawn",
      short: "Monitör ve projeksiyon üreticisi; Siemens'in mobil birimini alarak telefon pazarına girdi ama kısa sürede çekildi.",
      story: "BenQ 1984'te Tayvan'da kuruldu; ekran, projektör ve dijital kamera gibi tüketici elektroniği ürünleriyle tanındı. 2005'te Siemens'in cep telefonu birimini satın alıp BenQ Mobile adıyla markayı Avrupa'da sürdürmeye çalıştı. Ancak beklentiler karşılanmadı; BenQ Mobile 2006'da iflas başvurusunda bulundu ve 2007'de telefon faaliyetleri sona erdi. BenQ bugün ekran teknolojilerine odaklanıyor.",
      models: ["BenQ-Siemens EF81", "BenQ-Siemens S88"],
      legacy: "Siemens'in telefon mirasını devralan ama kısa ömürlü olan Tayvanlı deneme.",
    },
    {
      id: "ericsson", name: "Ericsson", country: "İsveç", founded: "1876", status: "withdrawn",
      short: "Telefonun ilk yıllarının İsveçli devi; mobil telefonları Sony ile ortaklığa devretti, bugün ağ ekipmanına odaklanıyor.",
      story: "Ericsson 1876'da kuruldu; telefon santralleri ve cep telefonlarında uzun yıllar Avrupa'nın önemli oyuncularından biriydi. 1990'larda ve 2000'lerin başında T serisi telefonlarıyla tanındı. 2001'de Sony ile Sony Ericsson ortaklığını kurdu; 2012'de hisselerini Sony'ye satarak tüketici telefon işinden çıktı. Bugün 5G ve telekomünikasyon altyapısında dünya liderlerinden biri.",
      models: ["Ericsson T28", "Ericsson T68", "Ericsson R310"],
      legacy: "Mobil iletişimin öncü şirketlerinden; telefon birimini ortaklıkla devredip ağ teknolojisine odaklandı.",
    },
    {
      id: "sagem", name: "Sagem", country: "Fransa", founded: "1925", status: "withdrawn",
      short: "Fransız savunma ve elektronik şirketi; 1990'lar ve 2000'lerde myX/myC modelleriyle uygun fiyatlı telefonlar üretti.",
      story: "Sagem 1925'te Fransa'da kuruldu; telekomünikasyon, savunma ve elektronik alanlarında çalıştı. 1990'lardan itibaren Sagem markasıyla cep telefonu üretti; myX ve myC serileri özellikle Fransa ve Avrupa'da bilindi. 2000'lerin ortasında rekabet artınca telefon işini sonlandırdı; şirket savunma/telekom alanında devam etti.",
      models: ["Sagem myX-5", "Sagem myC-3"],
      legacy: "Fransız tüketici telefon pazarının 2000'lerdeki sembol markalarından biri.",
    },
    {
      id: "panasonic", name: "Panasonic", country: "Japonya", founded: "1918", status: "withdrawn",
      short: "Japon elektronik devi; Japonya'da uzun süre telefon sattı, Eluga ile küresel akıllı telefon denemesi yaptı ve çekildi.",
      story: "Panasonic 1918'de Matsushita adıyla kuruldu; piller, televizyonlar ve ev aletleriyle dünyaya yayıldı. Japonya'da operatörlere özel telefonlar üretti; 2010'larda Eluga serisiyle Avrupa'da akıllı telefon pazarına girmeyi denedi. Küresel rekabet karşısında tutunamayınca 2013 civarında uluslararası akıllı telefon pazarından çekildi; kurumsal/endüstriyel çözümlere yöneldi.",
      models: ["Panasonic Eluga", "Panasonic P serisi"],
      legacy: "Japon elektronik devinin küresel akıllı telefon yarışındaki kısa ve zorlu denemesi.",
    },
    {
      id: "nec", name: "NEC", country: "Japonya", founded: "1899", status: "withdrawn",
      short: "Japonya'nın ilk büyük elektronik/telekom şirketlerinden; Medias akıllı telefonlarıyla bir dönem vardı, sonra çekildi.",
      story: "NEC 1899'da kuruldu; bilgisayar, yarı iletken ve telekomünikasyon alanlarında Japonya'nın öncü şirketlerinden biri oldu. Japonya'da operatörler için telefon üretti ve Medias serisiyle akıllı telefon pazarında yer aldı. 2010'ların ortasında telefon işini büyük ölçüde durdurdu; NEC bugün BT altyapısı ve kurumsal çözümlere odaklanıyor.",
      models: ["NEC Medias", "NEC N serisi"],
      legacy: "Japonya'nın kapalı operatör ekosistemindeki güçlü yerel üreticilerden biri.",
    },
    {
      id: "fujitsu", name: "Fujitsu", country: "Japonya", founded: "1935", status: "limited",
      short: "Japonya'da arrows markasıyla bilinen bilişim devi; telefon işini son yıllarda ayrı şirketlere devretti.",
      story: "Fujitsu 1935'te Fuji Tsushinki olarak kuruldu; bilişim, sunucu ve telekomünikasyon teknolojilerinde büyük bir Japon şirketi oldu. Japonya'da arrows markasıyla operatörlere akıllı telefonlar üretti; dayanıklılık ve yerel özelliklerle bilindi. 2010'ların sonunda telefon birimini ayrı bir şirkete (FCNT) devretti; marka bugün sınırlı ölçüde ve bölgesel olarak görünüyor.",
      models: ["Fujitsu arrows", "arrows NX", "arrows We"],
      legacy: "Japonya pazarına özgü arrows telefon geleneğinin arkasındaki şirket.",
    },
    {
      id: "kyocera", name: "Kyocera", country: "Japonya", founded: "1959", status: "limited",
      short: "Seramik ve elektronik devi; Japonya ve ABD'de dayanıklı/kurumsal telefonlarıyla niş bir yerde duruyor.",
      story: "Kyocera 1959'da Kyoto'da seramik teknolojileri şirketi olarak kuruldu; güneş enerjisi, ofis ekipmanı ve elektronik alanlarına yayıldı. Telefonlarda özellikle dayanıklı ve kurumsal modelleriyle tanındı; ABD'de Duraforce serisi saha çalışanlarına yönelik sağlam cihazlar sundu. Küresel tüketici pazarında büyük payı yok ama niş dayanıklılık segmentinde devam ediyor.",
      models: ["Kyocera Duraforce", "Kyocera Urbano"],
      legacy: "Dayanıklı kurumsal telefonların sessiz ama istikrarlı Japon üreticisi.",
    },
    {
      id: "essential", name: "Essential", country: "ABD", founded: "2015", status: "withdrawn",
      short: "Android'in kurucularından Andy Rubin'in girişimi; PH-1 ile modüler aksesuar denedi, kısa sürede kapandı.",
      story: "Essential, Android'in ilk yıllarındaki liderlerden Andy Rubin tarafından 2015'te kuruldu. 2017'de seramik ve titanyum gövdeli, manyetik aksesuar konektörlü Essential PH-1'i çıkardı. Telefon yazılım ve kamera tarafında beklentileri karşılayamadı; satışlar düşük kaldı. Şirket ikinci bir telefonu (Project Gem) tanıtmadan 2020'de kapandı.",
      models: ["Essential PH-1"],
      legacy: "Kısa ömürlü ama modüler telefon ve minimal tasarım tartışmalarında iz bırakan girişim.",
    },
    {
      id: "vertu", name: "Vertu", country: "Birleşik Krallık", founded: "1998", status: "limited",
      short: "Nokia'dan doğan lüks telefon markası; el işçiliği, değerli malzemeler ve concierge hizmetiyle ultra lüks nişte.",
      story: "Vertu 1998'de Nokia'nın lüks telefon markası olarak kuruldu; el yapımı kasalar, safir ekranlar, deri kaplamalar ve değerli taşlarla ünlendi. 2012'de özel bir yatırım şirketine satıldı; bir dönem teknoloji trendinin gerisinde kaldığı için eleştirildi. Bugün lisanslı ve sınırlı üretimle lüks segmentte varlığını sürdürüyor.",
      models: ["Vertu Signature", "Vertu Ascent", "Vertu Metavertu"],
      legacy: "Telefonu statü objesine dönüştüren en bilinen lüks marka.",
    },
    {
      id: "yota", name: "Yota", country: "Rusya", founded: "2011", status: "withdrawn",
      short: "Arka yüzünde e-mürekkep ekran bulunan YotaPhone ile tanındı; finansal sorunlarla telefon işinden çekildi.",
      story: "Yota Devices 2011'de Rusya'da kuruldu; 2013'te arka yüzünde e-mürekkep ekran taşıyan YotaPhone'u tanıttı. İkinci ekran, kitap okuma ve bildirimler için pil tasarrufu sağlıyordu; YotaPhone 2 ile fikir daha da görünür oldu. Satış ve finansman sorunları nedeniyle şirket 2010'ların sonunda telefon pazarından çekildi.",
      models: ["YotaPhone", "YotaPhone 2"],
      legacy: "Çift ekranlı, e-mürekkep destekli telefon fikrinin en bilinen denemesi.",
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

  function filterBrands(list, { query = "", status = "all" } = {}) {
    const source = Array.isArray(list) ? list : BRANDS;
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return source.filter((b) => {
      if (status && status !== "all" && b.status !== status) return false;
      if (!words.length) return true;
      const hay = normalize([b.name, b.country, b.founded, b.short, b.story, b.legacy, ...(b.models || [])].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }

  const Data = { STATUSES, BRANDS, normalize, filterBrands };
  root.MarkalarData = Data;
  if (typeof document === "undefined") return;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const statusByKey = new Map(STATUSES.map((s) => [s.key, s]));
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function init() {
    const grid = $("#brand-grid");
    if (!grid) return;

    const state = { query: "", status: "all" };
    const search = $("#brand-search");
    const clearBtn = $("#brand-clear");
    const catsWrap = $("#brand-cats");
    const countEl = $("#brand-count");
    const empty = $("#brand-empty");

    const totalEl = $("#brand-stat-total");
    const activeEl = $("#brand-stat-active");
    const withdrawnEl = $("#brand-stat-withdrawn");
    if (totalEl) totalEl.textContent = String(BRANDS.length);
    if (activeEl) activeEl.textContent = String(BRANDS.filter((b) => b.status === "active").length);
    if (withdrawnEl) withdrawnEl.textContent = String(BRANDS.filter((b) => b.status === "withdrawn").length);
    const pill = $("#nav-brand-count");
    if (pill) pill.textContent = `${BRANDS.length} marka hikayesi`;

    const countByStatus = {};
    for (const s of STATUSES) countByStatus[s.key] = s.key === "all" ? BRANDS.length : BRANDS.filter((b) => b.status === s.key).length;
    if (catsWrap) {
      catsWrap.innerHTML = STATUSES.map((s) => `<button type="button" class="chip myth-cat-chip ${s.key === "all" ? "active" : ""}" data-status="${esc(s.key)}" aria-pressed="${s.key === "all"}">
        <span>${esc(s.name)}</span><span class="chip-count">${countByStatus[s.key]}</span>
      </button>`).join("");
    }

    grid.innerHTML = BRANDS.map((b) => `<details class="info-card" id="brand-${esc(b.id)}" data-status="${esc(b.status)}">
      <summary class="info-summary">
        <span class="info-meta">
          <span class="info-cat">${icon("globe")}${esc(b.country)} · ${esc(b.founded)}</span>
          <span class="status-badge status-${esc(b.status)}">${esc(statusByKey.get(b.status)?.name || b.status)}</span>
        </span>
        <h2 class="info-title">${esc(b.name)}</h2>
        <p class="info-short">${esc(b.short)}</p>
        <span class="info-open-hint">Hikâyeyi oku ${icon("chevron")}</span>
      </summary>
      <div class="info-body">
        <p>${esc(b.story)}</p>
        <div class="info-models"><b>Öne çıkan modeller:</b> ${(b.models || []).map((m) => `<span class="mini-chip">${esc(m)}</span>`).join("")}</div>
        <div class="info-tip">${icon("star")}<span><b>Mirası:</b> ${esc(b.legacy)}</span></div>
      </div>
    </details>`).join("");

    function applyFilters() {
      const filtered = filterBrands(BRANDS, state);
      const ids = new Set(filtered.map((b) => "brand-" + b.id));
      $$(".info-card", grid).forEach((c) => { c.hidden = !ids.has(c.id); });
      if (countEl) {
        countEl.textContent = filtered.length === BRANDS.length
          ? `${BRANDS.length} marka gösteriliyor`
          : `${filtered.length} / ${BRANDS.length} marka gösteriliyor`;
      }
      if (empty) empty.classList.toggle("hidden", filtered.length > 0);
      grid.classList.toggle("hidden", filtered.length === 0);
      if (clearBtn) clearBtn.classList.toggle("hidden", !state.query);
      if (catsWrap) {
        $$(".myth-cat-chip", catsWrap).forEach((btn) => {
          const on = btn.dataset.status === state.status;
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
        const btn = e.target.closest("[data-status]");
        if (btn) { state.status = btn.dataset.status; applyFilters(); }
      });
    }
    const resetBtn = $("#brand-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = ""; state.status = "all";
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
