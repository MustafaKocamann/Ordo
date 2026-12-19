# Amaç: kâr ve zarar

## Sorun

Pano satışları ve nakdi gösteriyor ancak kimse işletmenin kâr edip etmediğini ya da paranın nereye gittiğini göremiyor.

## Hedeflenen sonuç

Muhasebe altındaki Kâr ve zarar sayfası son 12 ayın grafiğiyle açılır: her ay hasılat tek bir sütun, yanında kategori rengine göre yığılmış giderler ve kâr için kalın bir çizgi. Grafiğin altında seçilen döneme ait tablo yer alır: hasılat, her gider kategorisi, toplam gider, kâr ve yüzde olarak kâr marjı. Bir anahtar ay, çeyrek veya yıl seçer; oklarla önceki dönemlere geri gidilir ve her rakam bir önceki döneme göre değişimini gösterir. Grafikteki veya tablodaki herhangi bir rakama tıklandığında arkasındaki kayıtlar açılır; her biri kendi faturasına veya gider pusulasına bağlanır.

## Kısıtlar

- Her rakam defterlerden gelir; fatura ve gider pusulalarından yeniden hesaplanmaz.
- Hasılat fatura kesildiğinde, giderler belge tarihinde sayılır; bu nedenle sayfa tek satırda kârın nakitle aynı şey olmadığını açıklar.
- Gider kategorileri, panonun Para bölümündeki harcama grafiğiyle aynı renkleri kullanır.
- Grafik, panodaki diğer grafiklerle uyumludur: aynı grafik kütüphanesi, açık ve koyu modda markanın renkleri ve aynı ipuçları.
- Hiçbir şey olmayan bir dönemden değişim yüzde olarak değil "yeni" olarak görünür ve sıfıra bölünme olmaz.
- Eski ve yeni tüm birim testler bu bilgisayarda bir saniyenin altında çalışır; çünkü CI çok daha yavaş bir makinede çalışır.
- Plan gerekçelendirmediği sürece yeni bağımlılık eklenmez.

## Bu değişikliğin kapsamı dışında kalanlar

- Bütçeler veya bütçeyle karşılaştırma.
- Nakit esaslı görünüm.
- Tabloyu dışa aktarma veya yazdırma.

## Başarı ölçütleri

1. `npm run check` geçer.
2. Her ayın hasılatı ve giderleri o ayın defter kayıtlarıyla birebir eşleşir ve tablo tutar.
3. Bir rakama tıklandığında arkasındaki kayıtlar eksiksiz listelenir.
4. Ay, çeyrek ve yıl anahtarları ile oklar doğru dönemleri ve bir önceki döneme göre doğru değişimleri gösterir.
5. Örnek veriye sahip temiz bir kopyada grafik tam bir yılı gösterir ve sayfa uygulamaya ait görünür.
