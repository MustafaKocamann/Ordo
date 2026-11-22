# Kod standartları

Ordo'da kod yazan herkes, insan ya da agent, bu kurallara uyar. Ürünün kuralları `docs/spec.md`'de ve `docs/specs/` altındaki alan dosyalarında, kodun nasıl düzenlendiği `docs/specs/architecture.md` dosyasının "How the code is organised" bölümünde, inceleme listesi `docs/REVIEW.md`'dedir. Burası kodun nasıl yazılacağını anlatır.

## İlkeler

- **Önce doğruluk, sonra sadelik.** İsteneni en anlaşılır yoldan yap. Zekice çözüm yerine düz kod yaz.
- **Yalnızca istenen iş.** İstenmeyen özellik, refactor, yeni dosya, format değişikliği veya bağımlılık ekleme. Yolda başka bir sorun görürsen düzeltme, raporla.
- **Soyutlama ihtiyaçla gelir.** İkinci gerçek kullanım yoksa ortak fonksiyon, base class, factory, katman veya config sistemi kurma. Biraz tekrar, yanlış bir soyutlamadan iyidir.
- **Gereken soyutlama net olur.** Her fonksiyonun ve modülün tek bir işi vardır, adı da o işi söyler. İş kuralı, veri erişimi ve ekran kodu aynı fonksiyonda birbirine karışmaz.
- **Davranışı sessizce değiştirme.** API'ler, mesajlar ve ekrandaki metinler, görev gerektirmedikçe aynı kalır.
- **Kanıt göster.** "Çalışıyor" demeden önce testi çalıştır.

## Kod

- **Kullanılmayan kodu sil, yoruma alma.** Eskisi git geçmişinde durur. Bu kural ölü importlar, kullanılmayan değişkenler ve artık gerekmeyen fallback'ler için de geçerli.
- Az yorum yaz. Yorum kodun ne yaptığını değil, neden öyle yapıldığını anlatır ve yalnızca açık olmayan kararlar için yazılır. Kodu tekrar eden yorum silinir.
- İsimleri özenle seç: okuyan, bir değişkenin ne tuttuğunu ve bir fonksiyonun ne yaptığını isminden anlamalı. İş alanından isimler kullan (`deal`, `contact`, `follow_up`). `data`, `item`, `handler` gibi belirsiz isimlerden kaçın.
- Akışı düz tut: derin iç içe koşullar yerine erken return kullan.
- Sınıf yerine fonksiyon, kalıtım yerine kompozisyon tercih et. Sınıf yalnızca gerçek bir durum taşıyorsa kullanılır.
- Mevcut kalıplara uy: isimlendirme, iş alanına göre klasörler ve `docs/TECH_STACK.md`'deki kütüphaneler.

## Tipler ve doğrulama

- Python'da public fonksiyonlara tip yaz (`list[str]` gibi yerleşik tiplerle). TypeScript'te `any` kullanma.
- Dışarıdan gelen veriyi sınırda doğrula: backend'de Pydantic, formda Zod. İçeride aynı kontrolü tekrarlama.
- Belirsizliği gizlemek için `Any`, kontrolsüz cast, `# type: ignore` veya `@ts-ignore` kullanma.

## Hata yönetimi

- Her fonksiyonu `try/except` ile sarma. Bir hatayı yalnızca ondan kurtulabiliyorsan, onu anlamlı bir hataya çevirebiliyorsan ya da temizlik yapman gerekiyorsa yakala.
- Hatayı yutma, sahte bir başarı döndürme. Bir hatayı başka bir hataya çevirirken `raise ... from exc` kullan.
- Çıplak `except:` kullanma. İş mantığında `except Exception` da kullanma; tek yeri API'nin en dıştaki hata işleyicisidir.

## Bağımlılık ve güvenlik

- Önce standart kütüphaneyi ve kurulu paketleri kullan. Yeni bir paket onay ister ve TECH_STACK'e uymalıdır.
- Secret'ları, `.env` dosyalarını ve `data/ordo.db`'yi commit etme.

## Testler

- Davranışı test et, uygulama ayrıntısını değil. İç fonksiyon çağrılarına, CSS sınıflarına veya iç durum yapısına bağlı kırılgan testler yazma: kod doğru kaldığı sürece test de geçmeli.
- Bir hata düzeltmesi, önce başarısız olan bir testle gelir.
- Önce en küçük ilgili testi, iş bitince `npm run check`'i çalıştır.
- Birim test kapsamı backend'de ve frontend'de en az %80'dir. Kapsamı artırmak için ekranı kullanıcının gözünden test et; kapsam dışı bırakarak ya da anlamsız testle sayıyı şişirme.
- Çalıştırmadığın bir testin geçtiğini söyleme. Atladığın kontrolü ve nedenini yaz.

## Otomatik kontroller

`npm run check` hepsini çalıştırır; ayrıntısı AGENTS.md'de.

- Frontend: Prettier ve ESLint (önerilen TypeScript, React Hooks ve erişilebilirlik kuralları), `tsc`.
- Backend: `ruff format`, `ruff check`, `ty`.
- Fonksiyon başına döngüsel karmaşıklık en fazla 15'tir (ESLint `complexity`, ruff C901). Aşan fonksiyonu tek işi olan parçalara böl.
- gitleaks tüm repoda secret arar.
- Kontrolü geçmek için kuralı kapatma, kodu düzelt. Kural tek bir satır için gerçekten yanlışsa, o satırda gerekçesiyle kapat.

## Değişiklik disiplini

1. **Önce:** spec'i, değişikliğin klasörünü ve dokunacağın kodu oku. İşi görecek en küçük tasarımı seç.
2. **Sırasında:** diff'i odaklı tut. Projede olmayan bir API, alan veya test uydurma. Yarım özellik, TODO ya da placeholder bırakma.
3. **Sonra:** diff'i gözden geçir: yanlışlıkla değişen satırlar, gereksiz karmaşıklık, yoruma alınmış kod. Testleri çalıştır. Ne değiştiğini, neyin doğrulandığını ve neyin doğrulanmadığını raporla.

İş bitti sayılır: istenen davranış var, `npm run check` geçiyor, ilgisiz hiçbir şey değişmemiş, spec ve STATUS gerektiği yerde güncel.
