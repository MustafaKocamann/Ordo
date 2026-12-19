# Amaç: yaşlandırılmış bakiyeler

## Sorun

Pano toplamda ne kadar vadesi geçmiş tutar olduğunu gösteriyor ama kimin ne kadar süredir borçlu olduğunu göstermiyor. Aynı durum tedarikçilere olan borçlarımız için de geçerli.

## Hedeflenen sonuç

Muhasebe altındaki Yaşlandırılmış bakiyeler sayfasının iki görünümü vardır: müşterilerin bize borcu ve tedarikçilere borcumuz. Her biri, ödenmemiş tutarı bulunan kuruluşları listeler; borcu vadesi gelmemiş, 1-30, 31-60, 61-90 ve 90 günden fazla gecikmiş dilimlere ayırır. Her kuruluşun bu parçalardan oluşan yatay bir çubuğu vardır; renkler sakinden alarma doğru gider ve liste en eski ödenmemiş borcu olanla başlar. En altta toplam satırı yer alır. Bir kuruluşa tıklandığında açık faturaları veya gider pusulaları görünür; bir tarih seçici ise bakiyeleri önceki bir gündeki durumuyla gösterir.

## Kısıtlar

- Tutarlar vade tarihine göre yaşlandırılır.
- Toplamlar defterlerle uyuşur: seçilen tarihte müşterilerin borcu Alacaklar'a, bizim borcumuz Borçlar'a eşittir.
- Dilimler, panonun Para bölümündeki gecikmiş alacak/borç grafiğiyle aynı renkleri kullanır.
- Çubuklar panodaki grafiklerle uyumludur: aynı grafik kütüphanesi, açık ve koyu modda markanın renkleri ve aynı ipuçları.
- Eski ve yeni tüm birim testler bu bilgisayarda bir saniyenin altında çalışır; çünkü CI çok daha yavaş bir makinede çalışır.
- Plan gerekçelendirmediği sürece yeni bağımlılık eklenmez.

## Bu değişikliğin kapsamı dışında kalanlar

- Ekstre veya hatırlatma gönderme.
- Raporu dışa aktarma veya yazdırma.

## Başarı ölçütleri

1. `npm run check` geçer.
2. Her kuruluşun dilimleri borcuna eklenir ve toplamlar seçilen tarihte defterdeki Alacaklar ve Borçlar ile eşleşir.
3. Sabit tarihlerle yapılan testler, sınır günleri dâhil her fatura ve gider pusulasının hangi dilime düştüğünü kanıtlar.
4. Örnek veriye sahip temiz bir kopyada her iki görünümde de her dilimde müşteri ve tedarikçiler bulunur ve sayfa uygulamaya ait görünür.
