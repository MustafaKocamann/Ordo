# Sample data

Part of the [spec](../spec.md).

`backend/ordo/seed.py` builds it in code, so every screen looks alive the first time Ordo starts. On Supabase, that's the first start of the shared database, so the whole team starts from the same sample data, and their own records sit beside it. Sample records have no author: they show "Added with the sample data" (see [Who added each record](accounts.md#who-added-each-record)). Content is fixed, using a fixed random seed. All dates are relative to "today", so the data always looks current. `npm run seed`, after its confirmation, and `npm run seed:local` replace every record in one transaction (see [Data storage](architecture.md#data-storage)).

| Kind | Amount | Shape |
| --- | --- | --- |
| Organizations | ~20 | Trade customers of a wholesaler/manufacturer: building-supply merchants, hardware retailers, food distributors, automotive-parts dealers, furniture makers, packaging firms, electrical contractors, HVAC installers, hotel groups, hospital suppliers. Realistic names and websites on reserved domains (`.example`). One has no deals yet, to show empty panels. |
| Contacts | ~60 | Every status; buyers, procurement managers, owners, operations leads. Two or three without an organization. |
| Deals | ~80 | Product orders and supply contracts, $2,000 to $250,000. Won and lost spread over the past 12 months with a believable upward trend, so the charts have shape. Open deals at every stage closing over the next 4 months, and 6–8 late. Main contacts always at the deal's organization. |
| Products | 16 | The wholesaler's own catalogue: shelving, fittings, cartons, workwear and the like, from $1.85 to $4,200.00, most with a description. Three are archived. They're a fixed list, written after the other records without drawing from the random generator, so adding them changed no other sample record. |
| Activities | ~180 | Notes, calls and emails over the past year, some linked to both a contact and a deal. A full stage history for every deal that moved. Follow-ups: ~5 overdue, ~2 due today, ~6 upcoming, and a dozen done. |

The sample data has no orphaned activities. They only appear after deletes.
