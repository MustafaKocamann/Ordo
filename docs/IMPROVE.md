# Sistemi (harness) iyileştir

Bunu inceleme (review) düzeltmelerinden sonra ve birleştirmeden (merge) önce Dağıtım (Deploy) aşamasında çalıştır.

Önce `git fetch` yap: yerel `main`, `origin/main`'in gerisinde olabilir. Değişiklik inceleme ya da bu adımlardan önce main'e alındıysa adımları güncel `main`'den açılan yeni bir dalda yap (doğrudan `main`'e commit atma) ve bunu `docs/STATUS.md`'ye yaz; dalın commit aralığı main'deki aralıktır (`git log <eski main>..<dalın son commit'i>`).

1. Bu değişiklikte nelerin ters gittiğine bak: incelemenin bulgularına, kişinin neleri düzelttiğine ve kontrollerin neleri yakaladığına. Kaynaklar: `docs/REVIEW.md` içindeki bu değişikliğin inceleme kaydı, `docs/STATUS.md`, `git log main..HEAD` ve dalın son commit'indeki CI çalışması (yerelde geçen ama GitHub'da kalan bir test de bir hatadır). Depo özel ve bu makinede `gh` yok: CI sonucunu kişiye sor, kendin geçti sayma; kişi söyleyince sonucu aynı commit'te hem `docs/REVIEW.md`'deki kayda hem `docs/STATUS.md`'ye yaz. Bir subagent çalışamadıysa (örneğin Playwright MCP bağlanmadıysa) bunu da ters giden bir şey say ve yerine ne yapıldığını yaz.
2. İki kez tekrarlanan bir hata için düzeltmeyi AGENTS.md veya docs/REVIEW.md dosyasına ekle ya da kişinin yapması için docs/CODE_STANDARDS.md dosyasında bir değişiklik öner. Eğer bir araç bunu yakalayabiliyorsa, bunun yerine onu kontrollere (checks) ekle. "İki kez" eski değişiklikleri de sayar: `docs/STATUS.md` ve REVIEW.md'deki eski kayıtlara bak. Tek seferlik bir hata için kural ekleme.
3. Daha önce eklenmiş bir kural ya da tuzak (REVIEW.md'deki Known traps, What to check) bu değişiklikte yine kaçtıysa yanına yeni bir kural yazma: eskisini güçlendir. Kural tek başına tutmadıysa onu bir teste, bir kontrole ya da bir betiğe çevir. Örneğin Linux ekran görüntüleri, kural "açık olarak listele" demesine rağmen üç değişiklik geride kaldı; artık `npm run baselines:linux` ile tek komutla üretiliyor.
4. Güncelliğini yitirmiş (eski) her şeyi kaldır: artık var olmayan dosya adları, kaymış satır numaraları, spec'in değiştirdiği kurallar.
5. Yaptığın değişiklikleri ve nedenlerini `docs/STATUS.md` dosyasına yaz, ayrı bir commit olarak kaydet.
6. Bir sonraki turda daha iyi bir değişiklik yapılması için bu dosyayı iyileştir. Bunu son adım olarak tut.
