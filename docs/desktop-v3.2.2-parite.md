# Masaüstü 0.3.0 · Android V3.2.2 uyarlaması

Android referansı `51ae672c943085d991d11a577df1d3f624c309a1`. V4.0.1 ile bu commit arasındaki fark `frontend/app.json` sürüm bilgileridir. Masaüstü başlangıç noktası `001a152` ve ortak Electron, Chiaki ve Kotlin/JVM yapısıdır. [Android V3.2.2](https://github.com/enginkulakli/ps5ceviri/tree/51ae672c943085d991d11a577df1d3f624c309a1) · [Android V4.0.1 farkı](https://github.com/enginkulakli/ps5ceviri/compare/51ae672...7625a19)

## Normal altyazı modu

- V3.2.2 `SubtitleTracker` kodu ve özgün Kotlin test senaryoları kullanılır. Doğrulanabilir ilk okuma çeviri için değerlendirilir. Daha düşük güvenli makul bir okuma çevrilirken yayın onayı bekler. Sonradan gelen bir sonuç, yeni adayla eşleşmiyorsa TV’ye gönderilmez. Bilinen OCR karışıklıkları için V3.2.2’nin dar kapsamlı karşılaştırması ve aynı metni yeniden çizmeden süreyi uzatan TV mesajı kullanılır.
- 50 ms seçilebilir. İki okumalı V3.2.2 doğrulaması gerektiğinde 300 ms veya daha kısa kullanıcı aralıklarında ikinci okumayı öne çeker. FFmpeg her kareyi iletir. Tesseract tek okumayı sürdürür ve meşgulse yeni kareleri atlar. Gerçek hız, 30 fps Remote Play kaynağına, kare gelişine ve OCR süresine bağlıdır. Çeviri ayarlarında son OCR süresi, tamamlanan okuma ve meşgulken atlanan kare sayısı gösterilir.
- **Çeviri ayarları → OCR alanı ve maskeler** ekranında canlı PS5 oturumundan isteğe bağlı tek önizleme karesi alınabilir. Alanı veya HUD maskelerini sürükleyin, sağ alt tutamaçla boyutlandırın ve kaydedin. Düğmeler ok tuşlarını da destekler. Varsayılan alan karenin alt %28’idir. Sağ alt logo için bir maske eklenebilir. Tam ekran modu tam kareyi taramaya devam eder.

## Mevcut işlevler ve platform farkları

| İşlev | Masaüstü davranışı |
| --- | --- |
| PS5 ve Remote Play | UDP keşfi, MAC kimliğine göre tek kayıt ve IP güncelleme, manuel IP, eşleştirme ve ayrı giriş PIN’i. Yeni oturum açılırken PS5 yeniden keşfedilir. Kesilen PS5 oturumu kullanıcı tarafından yeniden başlatılır. |
| OCR | Android MediaCodec ve ML Kit yerine masaüstünün mevcut FFmpeg ve Tesseract altyapısı kullanılır. Oyun akışı arka plandadır. |
| Çeviri | EN→TR Google Cloud Basic v2 isteği V3 metin temizleme ve sözlük kurallarıyla devam eder. OpenAI isteğe bağlıdır. Yerel çeviride Android ML Kit yerine mevcut OPUS-MT kullanılır ve ilk model indirmesi gerekir. |
| Arşiv ve anahtarlar | SQLite arşivi, oyun sözlüğü, arşiv alışverişi ve motor başına önbellek korunur. Windows DPAPI ve macOS Keychain destekli Electron `safeStorage` kullanılır. |
| Samsung Tizen 4.0 | Mevcut WebSocket metin, TTL, yenileme, temizleme ve tam ekran mesajları korunur. Yeniden bağlanan TV geçerli altyazıyı tekrar alır. TV adresi elle yapılandırılır. İlk TV kurulumu için Tizen Studio ve Samsung sertifikası gerekir. |
| Diğer modlar | Masaüstünün mevcut Tam Ekran modu korunur. Telefon Çeviri modu Android referansında deneyseldir ve bu sürümün kapsamında değildir. |

## Ölçümler ve sınırlar

- Android deposunda çalıştırılabilir V3.2.2 takip senaryoları var. Karşılaştırmaya uygun kayıtlı oyun altyazısı kareleri bulunamadı. Aynı Kotlin senaryoları masaüstü JVM’de çalışır. Gerçek OCR ölçümü ayrı bir sentetik H.264 klibindedir.
- Linux geliştirme çalıştırmasında sentetik klipte 15/15 karakter doğru okundu. İlk OCR 287 ms, ısınmış ikinci okuma 64 ms ve arşivdeki ilk altyazının WebSocket istemcisine varışı 355 ms sürdü. Bunlar tek klip ölçümleridir. Platform çalıştırmaları kendi sürelerini Actions günlüğünde yazar.
- Yapay OCR okumaları ve motor yanıtlarıyla iki kısa konuşma da gösterildi. Yinelenen çeviri isteği, hatalı engellenen yeni konuşma ve sırası geçmiş yayın gözlenmedi. Döngü içi WebSocket testleri mesaj sırası, TTL yenilemesi ve yeniden bağlantıda oynatmayı doğrular.
- Google Cloud ve OpenAI istekleri yapay HTTP yanıtlarıyla doğrulanır. Paket açılış testi gerçek OPUS-MT çalıştırır. Gerçek PS5, fiziksel Samsung Tizen 4.0 TV, gerçek Google Cloud/OpenAI anahtarı ve kullanıcı Mac’inde yerel ağ izin ekranı bu doğrulama kapsamının dışındadır.

## Donanımda deneme

1. Actions artefaktındaki Windows x64 EXE’yi kurun veya Apple Silicon macOS 15+ üzerinde DMG’yi açıp uygulamayı Uygulamalar’a sürükleyin. Windows EXE imzasızdır. macOS uygulaması ad hoc imzalıdır ve Apple noter onayı yoktur. SmartScreen veya Gatekeeper uyarısı çıkabilir. [macOS izinleri](macos-arm64-durum.md)
2. Bilgisayarı, PS5’i ve TV’yi aynı ağa bağlayın. PS5’te Remote Play’i ve oyunda İngilizce altyazıları açın. TV istemcisini masaüstü WebSocket sunucusuna bilgisayarın IPv4 adresi ve varsayılan `8787` portuyla bağlayın. **Test altyazısı gönder** ile TV’de Türkçe metni kontrol edin. [Tizen kurulumu ve PS5 eşleştirme](windows-donanim-testi.md)
3. **Çeviri ayarları** ekranında motoru seçin. Google Cloud için Basic v2 anahtarınızı kaydedip çeviri testini yapın. Kayıtlı PS5’te Remote Play’i başlatın, gerekirse OCR alanını ve HUD maskesini ayarlayın. Hızlı iki konuşmada TV sırasını, tekrar eden satırda yenileme davranışını ve TV bağlantısı kesilip açıldığında son geçerli altyazının geldiğini kontrol edin.
