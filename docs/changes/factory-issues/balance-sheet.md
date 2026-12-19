# Amaç: bilanço

## Sorun

Kimse belirli bir günde işletmenin neye sahip olduğunu ve ne kadar borcu bulunduğunu göremiyor ya da defterlerin dengede olduğunu kendisi doğrulayamıyor.

## Hedeflenen sonuç

Muhasebe altındaki Bilanço sayfası iki sütunu yan yana gösterir. Solda işletmenin varlıkları: Kasa ve Alacaklar. Sağda borçları ve sahibine ait tutarlar: Borçlar, Ödenecek Vergi, Özsermaye ve bugüne kadarki kâr. Her sütunun toplamı en altta yer alır; ikisi eşit olduğunda net bir işaret bulunur. Sütunların üzerinde, her iki taraf için aynı yükseklikte iki yığılmış çubuk kendi renklerindeki hesaplardan oluşur. Bir kaydırıcı son 12 ay boyunca ilerler; her ayın sonunda ve bugünde durur. Hareket ettirildiğinde çubukları ve o tarihteki rakamları yeniden çizer; böylece işletmenin ay ay değişimini ve dengede kalmasını izleyebilirsiniz. Herhangi bir rakama tıklandığında o tarihe kadarki kayıtlar açılır.

## Kısıtlar

- Her rakam, seçilen tarihin sonundaki defter durumundan gelir.
- Bugüne kadarki kâr, defterler hiç kapatılmadığı için o tarihe kadarki tüm hasılattan tüm giderlerin çıkarılmasıdır.
- İki taraf herhangi bir zaman farklılaşırsa sayfa bunu gizlemek yerine farkıyla birlikte açıkça belirtir.
- Kaydırıcı fare kadar klavyeyle de çalışır.
- Çubuklar panodaki grafiklerle uyumludur: aynı grafik kütüphanesi, açık ve koyu modda markanın renkleri ve aynı ipuçları.
- Eski ve yeni tüm birim testler bu bilgisayarda bir saniyenin altında çalışır; çünkü CI çok daha yavaş bir makinede çalışır.
- Plan gerekçelendirmediği sürece yeni bağımlılık eklenmez.

## Bu değişikliğin kapsamı dışında kalanlar

- İki tarihi yan yana karşılaştırma.
- Finansal oranlar.
- Tabloyu dışa aktarma veya yazdırma.

## Başarı ölçütleri

1. `npm run check` geçer.
2. Kaydırıcıdaki her tarih için her hesabın rakamı o tarihteki defter bakiyesiyle eşleşir ve iki taraf eşittir.
3. Bir rakama tıklandığında o tarihe kadarki kayıtlar eksiksiz listelenir.
4. Örnek veriye sahip temiz bir kopyada çubuklar ve sütunlar her ay için doludur ve sayfa uygulamaya ait görünür.
