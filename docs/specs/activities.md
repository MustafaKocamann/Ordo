# Activities

What happened, or needs to happen, with a contact or a deal. Part of the [spec](../spec.md); the rules all records share are in [records.md](records.md).

## Data model

Stage changes are stored here too, as read-only entries, so timelines and recent activity come from one table.

| Column | Type | Rules |
| --- | --- | --- |
| kind | TEXT NOT NULL | `note`, `call`, `email`, or `stage_change` (system only) |
| description | TEXT NOT NULL | for `stage_change`, generated in English: "Moved from Proposal to Negotiation" |
| happened_at | TEXT NOT NULL | local ISO datetime, not in the future |
| contact_id | INTEGER NULL → contacts, ON DELETE SET NULL | |
| deal_id | INTEGER NULL → deals, ON DELETE SET NULL | |
| contact_deleted | INTEGER NOT NULL DEFAULT 0 | set when its contact is deleted; drives the "Deleted contact" label |
| deal_deleted | INTEGER NOT NULL DEFAULT 0 | set when its deal is deleted; drives the "Deleted deal" label |
| from_stage, to_stage | TEXT NULL | `stage_change` only; used by the funnel and to word the entry in either language |
| follow_up_date | TEXT NULL | `YYYY-MM-DD` |
| follow_up_done | INTEGER NOT NULL DEFAULT 0 | |

## Follow-ups

A follow-up is an activity with a follow-up date that isn't done.

- **Overdue:** the date is before today.
- **Due today:** the date is today.
- **Upcoming:** the date is within the next 14 days.

Follow-ups further out show only in their timelines. "Done" can be ticked on the dashboard, in a timeline, or in the activity form, and unticked the same way.

## Timeline

- **Order:** newest first.
- **Each entry:** an icon for its kind, the description, when it happened (relative, like "3 days ago", with the exact date on hover), who added it (their name, their email, or "Sample data"; see [Who added each record](accounts.md#who-added-each-record)), and the other linked record if there is one. For example, a deal timeline shows the contact. A stage change shows who moved the deal.
- **Follow-ups:** the date shows as a chip coloured by state (overdue, due today, upcoming, done), with a checkbox to mark it done.
- **Stage changes:** shown in a quieter style, with no edit or delete, and worded from their two stages in the chosen language.
- **Logging:** a "Log activity" button opens the activity form.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/activities?contact_id=&deal_id=` | A timeline, newest first (by `happened_at`, then `id`). Each entry carries `created_by_name`. |
| `POST /api/activities` | Log an activity |
| `PUT, DELETE /api/activities/{id}` | Edit / delete (not for `stage_change`) |
| `PATCH /api/activities/{id}/follow-up` | `{done: bool}` |

## Form

- **Activity:** type\* (Note, Call, Email), description\*, when it happened\* (defaults to now), contact and deal (pickers as in [Linking](records.md#linking-and-consistency)), follow-up date, and Done (shown only when there's a follow-up date).

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **"When it happened" can't be in the future.** Things still to do are follow-ups. Otherwise a future-dated note would sit at the top of recent activity.
