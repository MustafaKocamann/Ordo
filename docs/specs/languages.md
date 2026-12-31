# Languages

Part of the [spec](../spec.md).

Ordo speaks English and Turkish.

- **Choosing:** a Turkish browser opens Ordo in Turkish; any other in English. The **Language / Dil** switch at the bottom of the sidebar changes it, and the page reloads in the new language. The sign-in screen has no switch: it uses the language this browser has saved, or the browser's own. The choice is kept in this browser. If the browser blocks storage, the tab keeps it until it's closed. `<html lang>` matches the language, and each option in the switch carries its own `lang`.
- **Catalogs:** every piece of text the user can see goes through `t()`. The English text is the key to its Turkish translation in `frontend/src/locales/tr.json`; `en.json` holds only English count forms. English stays exactly as written in this spec. The server's messages are English and are translated where they're shown. Stored stage changes are worded from their two stages in the chosen language. Text only a screen reader hears goes through `t()` too, a library's own included: the notifications region is labelled "Notifications" ("Bildirimler") through sonner's `containerAriaLabel`, where sonner's default read "Notifications alt+T" on a Turkish screen (dark mode's U4); its shortcut, Alt+T, is added after it by sonner.
- **Turkish tone:** plain business Turkish, as in the brand. Short labels, the polite form for instructions ("Bir ad girin"), no exclamation marks.
- **Whole sentences:** a sentence is one key with `{{placeholders}}`, never built from translated pieces. No Turkish suffix comes straight after a placeholder (not `{{name}}'i`); rephrase instead, for example `Silinsin mi: {{name}}`.
- **Counts:** text with a number starts with `{{count}}` and has `_one` and `_other` forms in both `en.json` and `tr.json`.
- **Status badges:** a quote's, an invoice's or a bill's status is looked up with the `status` context first, so Turkish can word one record differently from a list: "Overdue" is "Gecikti" on a badge (`Overdue_status`) and "Gecikenler" as a filter or a dashboard heading.
- **Formats:** money stays in US dollars, written the Turkish way in Turkish: `$12.500`, a unit price with its cents as `$1.250,00`, and `$1,2 Mn` / `$80 B` on chart axes. Dates read `18 Kas 2026`, percentages `%69`. Rounding happens before formatting, as in [Money and rounding](deals.md#money-and-rounding).
- **Data is shown as typed.** The sample data is in English.
- **Imported data** can write amounts the Turkish way (`1.234,56`) and dates day first (`27.12.2026`), and name its columns with the Turkish screens' labels; the import reads them as [Import](import.md#reading-the-text) says, whatever language Ordo is shown in.
- **Copilot** understands a question in English or Turkish, and answers in the language Ordo is shown in, with the glossary's words; the system prompt gives it the language and the glossary. Its panel, its tool lines, its cards and its messages go through `t()`. The model's own answers are its text, like data, so the catalog checks don't cover them (see [Answers](copilot.md#answers)).
- **Checks:** a test fails if any text on screen isn't translated, if a Turkish entry is no longer used, or if the code holds an invisible control character. An end-to-end test opens every screen in a Turkish browser and fails on any English left; text that is the same in both catalogs, like the "Ctrl K" hint, doesn't count.

**Glossary** (the Turkish words used everywhere). A company (Şirket) is the business using Ordo and an organization (Kuruluş) is its customer: neither word is ever used for the other.

| English | Turkish | English | Turkish |
| --- | --- | --- | --- |
| Dashboard | Panel | Pipeline | Satış hattı |
| Deal / Deals | Fırsat / Fırsatlar | Contact / Contacts | Kişi / Kişiler |
| Organization / Organizations | Kuruluş / Kuruluşlar | Activity / Timeline | Etkinlik / Zaman çizelgesi |
| Follow-up | Takip | Log activity | Etkinlik ekle |
| New / Qualified / Proposal | Yeni / Nitelikli / Teklif | Negotiation / Won / Lost | Pazarlık / Kazanıldı / Kaybedildi |
| Lead / Customer (contact status) | Aday / Müşteri | Note / Call / Email | Not / Arama / E-posta |
| Revenue won | Kazanılan gelir | Expected revenue | Beklenen gelir |
| Win rate | Kazanma oranı | Open pipeline | Açık fırsatlar |
| Late / Overdue / Due today | Gecikmiş / Gecikti / Bugün | Save / Cancel / Delete / Edit | Kaydet / Vazgeç / Sil / Düzenle |
| Next step / No next step | Sonraki adım / Sonraki adım yok | 21 days quiet | 21 gündür sessiz |
| Repeat order | Tekrar sipariş | Discard changes? / Discard | Değişiklikler silinsin mi? / Sil ve kapat |
| Theme | Tema | Light / Dark / System | Açık / Koyu / Sistem |
| Sign in / Sign out | Giriş yap / Çıkış yap | Email / Password | E-posta / Parola |
| Search | Ara | Account menu | Hesap menüsü |
| Added by | Ekleyen | Sample data | Örnek veri |
| Product / Products | Ürün / Ürünler | Unit price | Birim fiyat |
| Active / Archived | Aktif / Arşivlendi | Description | Açıklama |
| Quote / Quotes | Teklif / Teklifler | Invoice / Invoices | Fatura / Faturalar |
| Bill / Bills (from a supplier) | Gider faturası / Gider faturaları | Supplier | Tedarikçi |
| Draft / Sent / Expired | Taslak / Gönderildi / Süresi doldu | Accepted / Declined | Kabul edildi / Reddedildi |
| Paid / Unpaid | Ödendi / Ödenmedi | Valid until / Due date | Geçerlilik tarihi / Son ödeme tarihi |
| Bill number / Category | Fatura numarası / Kategori | Copy to new draft | Yeni taslağa kopyala |
| Copilot | Copilot | Ask Copilot | Copilot'a sorun |
| New conversation | Yeni sohbet | Confirm | Onayla |
| Send / Stop | Gönder / Durdur | Try again | Yeniden dene |
| Accounting | Muhasebe | Profit and loss | Kâr ve zarar |
| Balance sheet | Bilanço | Journal | Yevmiye defteri |
| Aged balances | Yaşlandırılmış bakiyeler | Not yet due / More than 90 days | Vadesi gelmemiş / 90 günden fazla |
| What customers owe us / What we owe suppliers | Müşterilerin borcu / Tedarikçilere borcumuz | Days overdue | Gecikme (gün) |
| Cash / Receivable / Payable | Kasa / Alacaklar / Borçlar | Revenue | Gelir |
| Expenses / Total expenses | Giderler / Toplam gider | Profit / Profit margin | Kâr / Kâr marjı |
| Quarter / Year | Çeyrek / Yıl | So far (a period still going on) | Şimdiye kadar |
| Tax payable | Ödenecek vergi | Owner's equity | Özkaynak |
| Debit / Credit | Borç / Alacak | Account | Hesap |
| Ledger (an account's lines) | Defter-i kebir | Balance | Bakiye |
| Running balance | Yürüyen bakiye | Reversing (an entry's mark) | Ters kayıt |
| Payment (the Accounting panel's section) | Ödeme | Entry | Kayıt |
| Profit to date / Loss to date | Dönem kârı / Dönem zararı | Overdrawn cash | Kasa açığı |
| What the business owns (a balance sheet's side) | Varlıklar | What it owes, and the owner's share | Borçlar ve özkaynak |
| Revenue and expenses (the Journal's group) | Gelir ve giderler | Day (the balance sheet's slider) | Gün |
| Company (the business using Ordo) | Şirket | Company settings | Şirket ayarları |
| Members / Member | Üyeler / Üye | Add member | Üye ekle |
| Tax office | Vergi dairesi | Tax number | Vergi numarası |
| Import records | Kayıtları içe aktar | Preview / Columns | Önizleme / Sütunlar |
| Skipped / Not imported (a preview's row) | Atlanacak / İçe aktarılmayacak | Don't import (a column) | İçe aktarılmasın |

The account names (Cash to Owner's equity) are in `tr.json`; an expense account is named as its bill category, whose Turkish is already there. The books' sentences and their other words are in [accounting.md](accounting.md#how-an-entry-reads).

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **Copilot answers in the interface's language.** Someone who reads Ordo in Turkish should read its answers in Turkish too, with the same words for stages and statuses as the screens, even when they type a question in English or paste an English name.
- **Languages.** A Turkish browser opens Ordo in Turkish; any other opens it in English. The sample data stays in English, since it's data, not interface. Money stays in US dollars, written the Turkish way in Turkish. English text is the key to its translation, so it changes only on purpose, and every English test checks it.
- **Discard is "Sil ve kapat".** The button in the "Discard changes?" question drops the changes and closes the form, and the Turkish says both, where a bare "Vazgeç" is already Cancel. It isn't a word-for-word match for "Discard", which a review flagged (companies' U7); the person chose it on 29 Dec 2026.
