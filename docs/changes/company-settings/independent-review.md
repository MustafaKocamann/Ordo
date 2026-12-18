# Bağımsız kod incelemesi

> **İnceleme bekleniyor.** Bu dosya Codex'in `company-settings` dalı için yapacağı bağımsız kod incelemesinin şablonudur. Kod henüz yazılmadı. İnceleme, [plan.md](plan.md)'nin 6. adımında `reviewer` alt ajanının incelemesinden ve onun düzeltmelerinden sonra yapılır. Biçim [docs/INDEPENDENT_REVIEW.md](../../INDEPENDENT_REVIEW.md) ile aynıdır. İnceleme bitince bu not silinir, köşeli parantezli yerler doldurulur ve [REVIEW.md](../../REVIEW.md)'nin Review log bölümüne bu dosyaya bağlantı veren bir kayıt eklenir.

[Tarih] · `company-settings` · `[main ile ortak ata]..[son commit]` ([sayı] commit)

[Bu değişikliğin ne eklediği bir iki cümleyle: şirket profili ekranı, üst çubukta ve giriş ekranında şirketin adı ve logosu. İncelemenin neye odaklandığı ve hangi farkın, hangi çağıran kodun ve testlerin incelendiği.]

**Karar — [Birleştirmeye hazır / Düzeltmelerle hazır / Birleştirmeye hazır değil].** [Kararın bir iki cümlelik gerekçesi.]

İncelemede özellikle bakılacaklar, [plan.md](plan.md)'nin Review Focus listesinden:

1. Oturum açmadan yalnızca `GET /api/company/public` ve `GET /api/company/logo` yanıt veriyor mu; diğer her profil rotası 401 dönüyor mu?
2. Logonun türü dosya adından veya `Content-Type`'tan değil içeriğinden mi anlaşılıyor; SVG ve 512 KB'tan büyük dosyalar reddediliyor mu; boyut sınırı gövdenin tamamı belleğe alınmadan denetleniyor mu?
3. `npm run seed` ve `npm run seed:local` ekibin profilini koruyor mu; ilk başlatma örnek profili yalnızca profil yoksa mı yazıyor?
4. `0002` geçişi var olan veriyi koruyor, `metadata` ile eşleşiyor ve satır düzeyi güvenliği `0001` gibi açıyor mu?
5. Zod şeması ile Pydantic modeli aynı değerleri aynı mesajlarla mı reddediyor; her durum `shared/cases.json`'da mı?
6. Sayfadaki form kaydedilmemiş değişikliklerde soruyor, yeniden yüklemede yazılanı koruyor mu?
7. Spec (`company.md` dâhil) kodla uyuşuyor mu; fark yalnızca bu değişikliği mi içeriyor?

## Kritik

[Yok, ya da numaralı bulgular. Her bulgu: kalın bir başlık cümlesi; sorunun nasıl ortaya çıktığı ve neden önemli olduğu; önerilen düzeltme ve onu doğrulayacak test; ilgili dosya ve satır bağlantıları, ör. `[company.py:42](../../../backend/ordo/company.py#L42)`.]

## Önemli

[Yok, ya da numaralı bulgular, aynı biçimde.]

## Küçük

[Yok, ya da numaralı bulgular, aynı biçimde.]

## Doğrulama

- [Lint, biçim, tip ve Gitleaks kontrollerinin sonucu.]
- [Backend ve frontend test sayıları ve kapsama yüzdeleri.]
- [Playwright koşusu: geçen ve düşen testler, düşenlerin tek başına yeniden koşusu.]
- [Yerelde yeniden üretilen bulgular ve kaldırılan geçici dosyalar.]
- [Bu incelemede doğrulanmayanlar: canlı Supabase, Render, CI, elle görsel tur.]
