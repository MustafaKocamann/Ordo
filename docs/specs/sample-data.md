# Sample data

Part of the [spec](../spec.md).

`backend/ordo/seed.py` builds it in code, so every screen looks alive the first time Ordo starts. The sample records belong to the **sample company**, "Ordo Sample Wholesale", which the first start makes. In local mode Ayşe and Sam are its members; on Supabase it has none until someone is added, and `npm run seed` writes the sample records into a company of the person's choosing instead (see [Data storage](architecture.md#data-storage)). Sample records have no author: they show "Added with the sample data" (see [Who added each record](accounts.md#who-added-each-record)). Content is fixed, using a fixed random seed. All dates are relative to "today", so the data always looks current. `npm run seed`, after its confirmations, replaces one company's records, and `npm run seed:local` the whole file, each in one transaction.

| Kind | Amount | Shape |
| --- | --- | --- |
| Organizations | ~20 | Trade customers of a wholesaler/manufacturer: building-supply merchants, hardware retailers, food distributors, automotive-parts dealers, furniture makers, packaging firms, electrical contractors, HVAC installers, hotel groups, hospital suppliers. Realistic names and websites on reserved domains (`.example`). One has no deals yet, to show empty panels. |
| Contacts | ~60 | Every status; buyers, procurement managers, owners, operations leads. Two or three without an organization. |
| Deals | ~80 | Product orders and supply contracts, $2,000 to $250,000. Won and lost spread over the past 12 months with a believable upward trend, so the charts have shape. Open deals at every stage closing over the next 4 months, and 6–8 late. Main contacts always at the deal's organization. |
| Products | 16 | The wholesaler's own catalogue: shelving, fittings, cartons, workwear and the like, from $1.85 to $4,200.00, most with a description. Three are archived. They're a fixed list, written after the other records without drawing from the random generator, so adding them changed no other sample record. |
| Quotes | 10 | Q-0001 to Q-0010, from the products, to customers that already have deals: 2 drafts, 2 sent, 1 expired (sent, past its valid-until date), 3 accepted and 2 declined, dated over the past two and a half months. Each line is a product at its catalogue price. |
| Invoices | 8 | INV-0001 to INV-0008: three made from the accepted quotes and five of their own. 1 draft, 1 sent, 2 overdue and 4 paid. |
| Bills | 12 | From nine suppliers, in nine categories, $87.65 to $12,840.00: 4 paid, 4 unpaid and 4 overdue. |
| Activities | ~180 | Notes, calls and emails over the past year, some linked to both a contact and a deal. A full stage history for every deal that moved. Follow-ups: ~5 overdue, ~2 due today, ~6 upcoming, and a dozen done. |

Quotes, invoices and bills are a fixed list too, written after the products without the random generator, so adding them changed no other sample record. Each quote or invoice is for one of its organization's contacts.

**The books.** The sample records end with `journal.open_books` for their company, so the sample invoices and bills come with the entries their actions would have made (see [Opening the books](accounting.md#opening-the-books)): the 7 sent, overdue and paid invoices' issue entries dated their `issue_date`, the 4 paid invoices' payments dated their `paid_on`, each of the 12 bills' entry dated its `bill_date` and the 4 paid bills' payments dated their `paid_on`. The draft invoice makes none, so the sample books hold 27 entries. Sample records have no author, so their entries have none either. The seed holds a record in each status because the frozen checks need it (see [testing.md](testing.md)), and its books pass all seven. On the sample data, Cash today equals the paid invoices' totals minus the paid bills' amounts. On a fresh copy the Journal says "Showing 27 of 27", newest first, and each sample invoice and bill shows its entries in its Accounting panel.

The sample data has no orphaned activities. They only appear after deletes.
