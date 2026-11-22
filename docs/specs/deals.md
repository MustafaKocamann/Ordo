# Deals

The potential sales. Part of the [spec](../spec.md); the rules all records share are in [records.md](records.md), and the board in [pipeline.md](pipeline.md).

## Data model

| Column | Type | Rules |
| --- | --- | --- |
| name | TEXT NOT NULL | |
| organization_id | INTEGER NULL → organizations, ON DELETE SET NULL | required whenever it's set or changed through the API (see [Decisions](records.md#decisions)) |
| contact_id | INTEGER NULL → contacts, ON DELETE SET NULL | main contact, optional |
| stage | TEXT NOT NULL | `new`, `qualified`, `proposal`, `negotiation`, `won`, `lost` |
| value_cents | BIGINT NOT NULL | 0 to $100 billion in cents (see [architecture.md](architecture.md#decisions)) |
| probability | INTEGER NOT NULL | 0 to 100 |
| close_date | TEXT NOT NULL | `YYYY-MM-DD` |
| position | INTEGER NOT NULL | place within its stage column, 0 = top |

## Stages

| Stage | Order | Default probability | Open? |
| --- | --- | --- | --- |
| New | 1 | 10% | yes |
| Qualified | 2 | 30% | yes |
| Proposal | 3 | 60% | yes |
| Negotiation | 4 | 80% | yes |
| Won | 5 | 100% | no |
| Lost | 6 | 0% | no |

The stage list lives in `backend/ordo/crm/deals.py`, the single source. `GET /api/stages` serves it to the frontend, so the two can't drift. A backend test fails if another file writes out its own list of stage keys.

## Changing a deal's stage

This applies to every way a deal can change stage: dragging, the stage selector on the deal page, the deal form and the API.

1. If the stage changed and the probability wasn't changed in the same save, the probability becomes the new stage's default. A probability set by hand is otherwise kept. On the server, "wasn't changed" means the submitted probability equals the stored one. In the form, changing the stage fills in the new default straight away, unless the user has already typed a probability in this form.
2. If the new stage is Won or Lost and the close date wasn't changed in the same save, the close date becomes today. The form shows this as it happens.
3. A `stage_change` activity is written in the same transaction, with the deal's ID, `from_stage`, `to_stage`, `happened_at` = now, and the person who changed the stage as its author. It is linked to the deal only.
4. The deal goes to the top of its new column, unless the move gave it an exact place.

## Money and rounding

Money is stored and calculated as whole cents (integers). Floating-point numbers are never used for money, on either side.

- **Expected revenue of one deal** = value × probability ÷ 100. The result is rounded to a whole cent, with halves rounded up, using integer arithmetic only: `(value_cents × probability + 50) // 100`. Examples:
  - $123.45 at 10% is 1,234.5 cents, which becomes **1,235 cents ($12.35)**.
  - $100.05 at 30% is 3,001.5 cents, which becomes **3,002 cents ($30.02)**.
  - $1,234.50 at 30% is exactly 37,035 cents ($370.35), so nothing is rounded.
- **Totals** (a pipeline column, the board, the dashboard) are the sum of the deals' already-rounded cents. A column's total is never rounded again, so the column totals add up exactly to the board total.
- **On screen**, figures show whole dollars, rounded from cents with halves rounded up: `(cents + 50) // 100`. So $301.50 shows as $302, and $301.49 as $301. Each figure is rounded once for display only; nothing displayed is used for further sums. A column's shown total can therefore differ by up to $1 from the sum of its shown cards. The stored cents always agree.
- **Which code does it:** one function on each side, `expected_cents()` in the backend and `expectedCents()` in the frontend. The display rounding is one formatter. Python's built-in `round()` rounds halves to the nearest even number (`round(0.5) == 0`), so it is never used for money. The frontend formatter passes `roundingMode: "halfExpand"` explicitly, which rounds halves up for amounts of zero or more.

## Late deals

A deal is late when its stage is open and its close date is before today. Late deals carry a "Late" badge in the deals table, on pipeline cards and on the deal page, together with how late they are ("12 days late").

## Next steps and quiet deals

These help the salesperson see which open deals need attention.

- **Next step:** a deal's earliest follow-up that isn't done. An open deal without one shows "No next step".
- **Quiet:** an open deal whose last activity was 14 days ago or more. The last activity is the latest `happened_at` among its activities, including stage changes; a deal with no activity counts from the day it was made. It shows "21 days quiet" until something is logged.

Both show on pipeline cards and the deal page, for open deals only.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/stages` | Stages, order, default probabilities, open/closed |
| `GET, POST /api/deals` | List / create. Each deal carries its organization and contact names, `is_late`, `expected_cents`, `next_follow_up`, `last_activity_on` and `created_by_name` |
| `GET, PUT, DELETE /api/deals/{id}` | Read (with `created_by_name`) / update / delete |
| `GET /api/deals/{id}/delete-impact` | |

## Table

| Table | Columns | Default sort |
| --- | --- | --- |
| Deals | Name, Organization, Main contact, Stage, Value, Probability, Close date (with Late badge) | Close date |

## Record page

- **Deal:** under its name, who added it (see [Who added each record](accounts.md#who-added-each-record)). Then stage badge, value, probability, expected value (value × probability), close date with Late badge, organization link, and main contact link with their email and phone as `mailto:` and `tel:` links. For an open deal, its next step, and the quiet badge when it applies (see [Next steps and quiet deals](#next-steps-and-quiet-deals)). A stage selector that applies the stage-change rules, and the timeline. The actions are Repeat order, Edit and Delete.
  - **Repeat order** opens the deal form for a new deal with the same name, organization, main contact and value, at New with its usual probability, closing 30 days from today. Saving opens the new deal. Wholesale customers reorder the same things, so this saves typing the deal again.

## Form

- **Deal:**
  - name\* and organization\*.
  - Main contact: a combobox limited to the organization's contacts, disabled until an organization is chosen, and cleared if the organization changes to one the contact isn't at.
  - Stage\*, value\* (with a `$` prefix), probability\* (with a `%` suffix) and close date\*.

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **Won and Lost get today's close date.** A deal dragged to Won would otherwise keep its expected date, which puts the revenue in the wrong month. Moving a deal into Won or Lost sets its close date to today; the user can still edit it. Moving it back out keeps the date, which can make the deal late straight away.
- **Stage history is stored.** "How much value reaches each stage" needs to know which stages each deal went through, including deals later lost. Stage changes are stored as activities, which the timeline needs anyway. The sample data includes believable history.
- **A deal's value goes up to $100 billion.** Above that, the database, the browser and value × probability can no longer all stay exact.
