# Organizations

The businesses we sell to: the company's customers. Part of the [spec](../spec.md); the rules all records share are in [records.md](records.md).

## Data model

| Column | Type | Rules |
| --- | --- | --- |
| name | TEXT NOT NULL | |
| name_key | TEXT NOT NULL | lower-case name with runs of spaces collapsed; unique within the company (`uq_organizations_company_name_key`), backing "no two organizations share a name" |
| website | TEXT | valid http(s) address; `https://` is added if the user leaves it out |
| industry | TEXT | free text; the form suggests industries already in use |
| notes | TEXT | |

## API

| Method and path | Purpose |
| --- | --- |
| `GET, POST /api/organizations` | List (with contact count, open deal count, open value) / create |
| `GET /api/organizations/industries` | Industries already in use, for the form's suggestions |
| `GET, PUT, DELETE /api/organizations/{id}` | Read (with its contacts and deals, and `created_by_name`) / update / delete |
| `GET /api/organizations/{id}/delete-impact` | Counts for the delete dialog: its contacts, deals and `documents` (quotes and invoices) |

## Table

| Table | Columns | Default sort |
| --- | --- | --- |
| Organizations | Name, Industry, Website, Contacts, Open deals, Open value | Name |

## Record page

- **Organization:** under its name, who added it (see [Who added each record](accounts.md#who-added-each-record)). Then details and notes, then its contacts (name, job title, status) and its deals (name, stage, value, close date). It has no timeline of its own. Edit and Delete.

## Form

- **Organization:** name\*, website, industry (combobox suggesting existing values), notes.
