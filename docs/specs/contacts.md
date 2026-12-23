# Contacts

The people we deal with. Part of the [spec](../spec.md); the rules all records share are in [records.md](records.md).

## Data model

| Column | Type | Rules |
| --- | --- | --- |
| name | TEXT NOT NULL | |
| email | TEXT | valid address |
| email_key | TEXT | lower-case email; unique within the company (`uq_contacts_company_email_key`); several NULLs allowed |
| phone | TEXT | digits, spaces and `+ - ( )` only, at least one digit |
| job_title | TEXT | |
| organization_id | INTEGER NULL → organizations, ON DELETE SET NULL | |
| status | TEXT NOT NULL | `lead`, `qualified` or `customer`; default `lead` |

## API

| Method and path | Purpose |
| --- | --- |
| `GET, POST /api/contacts` | List (with organization name) / create |
| `GET, PUT, DELETE /api/contacts/{id}` | Read (with organization and deals, and `created_by_name`) / update / delete |
| `GET /api/contacts/{id}/delete-impact` | |

## Table

| Table | Columns | Default sort |
| --- | --- | --- |
| Contacts | Name, Organization, Job title, Email, Phone, Status | Name |

The contacts status filter is a segmented control: All, Lead, Qualified and Customer, each with its count.

## Record page

- **Contact:** under their name, who added them (see [Who added each record](accounts.md#who-added-each-record)). Then details, with the email as a `mailto:` link and the phone as a `tel:` link; the organization link; their deals as main contact; and the timeline. Edit and Delete.

## Form

- **Contact:** name\*, email, phone, job title, organization (combobox with "No organization"), status\* (segmented, Lead by default).
