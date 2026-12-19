# Amaç: yevmiye defteri

## Sorun

Defterler gizli. Kimse bir faturanın veya gider pusulasının oluşturduğu kayıtları göremiyor ya da bir hesabın bakiyesini zaman içinde takip edemiyor.

## Hedeflenen sonuç

Her fatura, ödeme ve gider pusulası, oluşturduğu kayıtları gösteren bir Muhasebe paneli sunar: her satırın hesabı, borcu ve alacağı; ters kayıtlar işaretlenmiş olur. Muhasebe altındaki Yevmiye defteri her kaydı en yeniden eskiye listeler; hesap ve tarih filtreleri ile açıklama veya belge numarasına göre arama içerir ve her kayıt geldiği kayda bağlanır. Herhangi bir yerde bir hesaba tıklandığında büyük defteri açılır: son 12 aydaki bakiyesinin grafiği ve ona dokunan her satır (artan/azalan bakiye ile).

## Kısıtlar

- Buradaki her şey salt okunurdur. Kayıtlar bu sayfalardan değiştirilemez.
- Borç ve alacaklar bir muhasebecinin beklediği gibi gösterilir: iki sütunda, her kaydın toplamları eşit.
- Yevmiye defteri ve her büyük defter, örnek verideki tüm kayıtlarla hızlı kalır; kaydırdıkça veya sayfaladıkça daha fazlasını yükler.
- Grafik, panodaki diğer grafiklerle uyumludur: aynı grafik kütüphanesi, açık ve koyu modda markanın renkleri ve aynı ipuçları.
- Eski ve yeni tüm birim testler bu bilgisayarda bir saniyenin altında çalışır; çünkü CI çok daha yavaş bir makinede çalışır.
- Plan gerekçelendirmediği sürece yeni bağımlılık eklenmez.

## Bu değişikliğin kapsamı dışında kalanlar

- Yevmiye kaydı girme veya düzenleme.
- Yevmiye defterini dışa aktarma.

## Başarı ölçütleri

1. `npm run check` geçer.
2. Fatura, ödeme veya gider pusulasındaki Muhasebe paneli, ters kayıtlar dâhil oluşturduğu kayıtları eksiksiz gösterir.
3. Her büyük defterin yürüyen bakiyesi, defterdeki hesap bakiyesinde sonlanır.
4. Filtreler ve arama doğru kayıtları bulur.
5. Örnek veriye sahip temiz bir kopyada Yevmiye defteri, büyük defterler ve paneller doludur ve uygulamaya ait görünür.
