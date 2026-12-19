# Amaç: tekliften faturaya

## Sorun

Bir müşteri teklifi kabul ettiğinde birinin satırları yeni bir faturaya yeniden yazması gerekiyor; bu da yavaş ve hataya açık.

## Hedeflenen sonuç

Kabul edilmiş bir teklifte "Fatura oluştur" düğmesi bulunur. Teklifin anlaşması üzerinde teklifin satırları, miktarları, fiyatları ve "Fatura kesilecek taraf" bilgileriyle bir taslak fatura oluşturur ve açar. Teklif faturasına, fatura da teklife bağlanır.

## Kısıtlar

- Yalnızca kabul edilmiş bir teklif fatura oluşturabilir ve yalnızca bir tane. Bundan sonra düğme faturayı açar.
- Fatura, kesilene kadar değiştirilebilen sıradan bir taslaktır.
- Bir ürünün fiyatı sonradan değişmiş olsa bile satırlar teklifin fiyatlarını korur.
- Vergi, her faturadaki gibi Ayarlar'dan gelir. Oran tekliften bu yana değiştiyse taslak bunu belirtir.
- Kabul edilmiş bir teklifle eşleşen örnek faturalar ona bağlanır.
- Eski ve yeni tüm birim testler bu bilgisayarda bir saniyenin altında çalışır; çünkü CI çok daha yavaş bir makinede çalışır.
- Plan gerekçelendirmediği sürece yeni bağımlılık eklenmez.

## Bu değişikliğin kapsamı dışında kalanlar

- Teklifin bir kısmını veya kapora/ön ödemeyi faturalandırma.
- Birden fazla teklif için tek fatura.

## Başarı ölçütleri

1. `npm run check` geçer.
2. Faturanın satırları, miktarları ve fiyatları teklifle birebir eşleşir.
3. Aynı tekliften ikinci bir fatura oluşturma isteği sayfa veya API üzerinden reddedilir.
4. Teklif ve fatura birbirine bağlanır.
