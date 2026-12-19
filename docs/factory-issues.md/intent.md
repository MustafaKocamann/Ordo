# Amaç: defterler

## Sorun

Ordo faturaları, ödemeleri ve gider pusulalarını/faturalarını (bills) kaydediyor ancak defter tutmuyor. Kimse işletmenin kâr edip etmediğini, belirli bir günde neye sahip olduğunu ve ne kadar borcu bulunduğunu göremiyor ya da rakamların bir muhasebecinin beklediği gibi tutup tutmadığını kontrol edemiyor.

## Hedeflenen sonuç

Ordo arka planda çift taraflı (çift kayıtlı) defter tutar. Parayı hareket ettiren her olay bir yevmiye kaydı oluşturur: faturayı kesme veya iptal etme (void), ödeme kaydetme veya silme, gider pusulası/fatura ekleme, değiştirme veya silme, ödenmiş ya da ödenmemiş olarak işaretleme ve Ayarlar'daki açılış nakit bakiyesi. Mevcut kayıtlar da kendi kayıtlarını alır; böylece defterler ilk günden itibaren eksiksiz olur.

Menüdeki yeni Muhasebe bölümünde ileride gelecek raporlar için dört sayfa bulunur: Kâr ve zarar, Bilanço, Yevmiye defteri ve Yaşlandırılmış bakiyeler. Şimdilik her biri raporun yakında geleceğini söyler. Arka uç bu raporların ihtiyaç duyacağı verileri sağlar: belirli bir tarihteki herhangi bir hesabın bakiyesi, her hesabın ay bazındaki toplamları ve herhangi bir rakamın arkasındaki kayıtlar (her biri geldiği faturaya, ödemeye veya gider pusulasına bağlanır).

## Kısıtlar

- Sabit hesap planı: Kasa (Cash), Alacaklar (Receivable), Borçlar (Payable), Ödenecek Vergi (Tax payable), Özsermaye (Owner's equity), Hasılat (Revenue) ve her gider kategorisi için birer gider hesabı (Yazılım, Yükleniciler, Seyahat, Ofis, Pazarlama ve Diğer).
- Fatura kesildiğinde, düzenleme tarihinde Alacaklar hesabına toplam tutar kadar borç; Hasılat hesabına ara toplam kadar ve Ödenecek Vergi hesabına vergi kadar alacak kaydedilir. Ödeme yapıldığında, ödeme tarihinde Kasa hesabına borç ve Alacaklar hesabına alacak kaydedilir.
- Gider pusulası/fatura eklendiğinde, belge tarihinde ilgili kategori gider hesabına vergi dâhil toplam tutar kadar borç ve Borçlar hesabına alacak kaydedilir. Ordo giderlerde vergiyi geri mahsup etmediği için vergi giderin parçası sayılır. Ödendi olarak işaretlendiğinde, ödenme tarihinde Borçlar hesabına borç ve Kasa hesabına alacak kaydedilir.
- Ayarlar'daki açılış bakiyesi, kendi tarihinde Kasa hesabına borç ve Özsermaye hesabına alacak kaydedilir.
- Her kayıt dengededir: borçları alacaklarına tam kuruşuna eşittir. Tutarlar tam kuruş cinsindendir.
- Kayıtlar asla değiştirilmez veya silinmez. Bir şey iptal edildiğinde, silindiğinde, değiştirildiğinde veya geri alındığında, ters kayıt eski kaydı iptal eder ve terslediği kayıtla aynı tarihi taşır; değişen bir gider pusulası veya açılış bakiyesi ise ardından yeni bir kayıt oluşturur. Böylece her ayın rakamları kayıtlarla uyuşmaya devam eder.
- Bir kayıt, ona yol açan değişiklikle aynı veritabanı işleminde (transaction) oluşturulur; böylece kaydı olmayan bir yevmiye kaydı veya yevmiye kaydı olmayan bir kayıt asla oluşmaz.
- Her kayıt hangi kayıttan geldiğini, ne tür bir olay olduğunu ve değişikliği kimin yaptığını kaydeder.
- Aşağıdaki dört kontrol kendi test dosyasında (`backend/tests/test_books_checks.py`) çalışır ve sonraki hiçbir değişiklik bu dosyayı düzenleyemez: her kayıt dengededir; defterler bütün olarak dengededir; Alacaklar, kesilen faturaların hâlâ borçlu gösterdiklerine eşittir; Borçlar, ödenmemiş gider pusulalarının toplamına eşittir.
- Muhasebe sayfaları uygulamanın tasarımına (açık ve koyu mod) uyar ve her yer tutucu (placeholder) sayfanın ne göstereceğini açıkça belirtir.
- Eski ve yeni tüm birim testler bu bilgisayarda bir saniyenin altında çalışır; çünkü CI çok daha yavaş bir makinede çalışır.
- Plan gerekçelendirmediği sürece yeni bağımlılık eklenmez.

## Bu değişikliğin kapsamı dışında kalanlar

- Raporların kendisi.
- Elle yevmiye kaydı girmek veya hesap planını değiştirmek.
- Yıl sonu kapanışı, vergi beyannameleri veya giderlerde vergi mahsubu.
- Banka hesapları veya banka ekstresiyle mutabakat.

## Başarı ölçütleri

- `npm run check` geçer.
- Kesilen her fatura, ödeme, iptal, gider pusulası, ödenmiş gider pusulası ve açılış bakiyesi yukarıdaki kayıtlara tam uyar; ters kayıt ise kendi kaydını tam olarak iptal eder.
- Örnek veride ve her tür değişiklikten sonra Alacaklar faturalarla, Borçlar gider pusulalarıyla eşleşir ve defterler dengededir.
- Örnek veriye sahip temiz bir kopyada, defterdeki bugünkü Kasa bakiyesi, panonun nakit akışı grafiğinin bugün için gösterdiği nakit bakiyesine eşittir.
- Muhasebe bölümü menüde dört sayfasıyla birlikte görünür ve her biri neyin geleceğini söyler.
