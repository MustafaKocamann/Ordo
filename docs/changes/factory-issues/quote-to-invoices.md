# Intent: quote to invoice

## Problem

When a customer accepts a quote, someone has to type its lines again into a new invoice, which is slow and error-prone.

## Outcome

An accepted quote has a "Create invoice" button. It makes a draft invoice on the quote's deal, with the quote's lines, quantities, prices and "Bill to" details, and opens it. The quote links to its invoice and the invoice to its quote.

## Constraints

- Only an accepted quote can create an invoice, and only one. After that, the button opens the invoice.
- The invoice is an ordinary draft that can be changed until it's issued.
- The lines keep the quote's prices, even if a product's price has changed since.
- Tax comes from Settings, as on every invoice. If the rate has changed since the quote, the draft says so.
- Sample invoices that match an accepted quote are linked to it.
- All unit tests, old and new, run in under a second on this machine, because CI runs on a much slower one.
- No new dependency unless the plan justifies it.

## Not in this change

- Invoicing part of a quote, or a deposit or advance payment.
- One invoice for several quotes.

## Success criteria

1. `npm run check` passes.
2. The invoice's lines, quantities and prices match the quote exactly.
3. A request to create a second invoice from the same quote is refused, from the page or through the API.
4. The quote and the invoice are linked to each other.
