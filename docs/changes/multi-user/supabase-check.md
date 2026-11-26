# Live Supabase check, 26 Nov 2026

A read-only look at the team's Supabase project through the Supabase MCP server (`read_only=true`): the tables in every schema, row level security on each, and Supabase's security advisor. Nothing was changed.

## Result in short

- **Ordo's tables aren't on Supabase yet.** The `public` schema holds no tables, views, sequences or functions, and there's no `alembic_version`. The backend has never started against this database, so the first migration hasn't run (`docs/STATUS.md`, Yapılacaklar 3 and 4, still to do by hand). So row level security on Ordo's tables can't be checked yet. Run this check again after the first start.
- **The security advisor finds no table without row level security.** Its one finding is about Auth: leaked password protection is off (WARN).
- Every table in `auth`, `realtime`, `storage` and `vault` belongs to Supabase. The ones with row level security off are in schemas that the Data API doesn't serve by default (it serves `public` and `graphql_public`), and the advisor doesn't flag them. Which schemas it serves is set in the dashboard's API settings, which the MCP server can't read; check there that nothing was added.

## What `public` gives new tables today

Supabase's default privileges in `public` give `anon` and `authenticated` every right on new tables and sequences, and EXECUTE on new functions, whether `postgres` or `supabase_admin` makes them:

| Owner | Tables | Sequences | Functions |
| --- | --- | --- | --- |
| `postgres` | `arwdDxtm` to anon, authenticated | `rwU` to anon, authenticated | `X` to anon, authenticated |
| `supabase_admin` | the same | the same | the same |

`anon` and `authenticated` both have USAGE on `public`, and neither can CREATE in it.

That's why `0001_initial.py` turns row level security on for every table and `alembic_version`, revokes `anon`'s and `authenticated`'s rights on tables and sequences, and changes the default privileges for later ones. Two notes for when it runs:

- `ALTER DEFAULT PRIVILEGES` without `FOR ROLE` changes only the defaults of the role that runs it. Ordo connects as `postgres` (the pooler's `postgres.<ID>`), so tables `postgres` makes later lose those rights; anything `supabase_admin` makes in `public` (from the dashboard, for example) still gets them.
- The migration leaves the functions' default alone. Ordo makes no functions, so nothing is exposed today; a later migration that adds one should revoke EXECUTE from both roles.

## Tables and row level security

From `pg_class` (`relrowsecurity`) and `pg_policies`. No table has policies, and none forces row level security.

| Schema | Row level security on | Row level security off |
| --- | --- | --- |
| `public` | none (no tables) | none (no tables) |
| `auth` | `audit_log_entries`, `flow_state`, `identities`, `instances`, `mfa_amr_claims`, `mfa_challenges`, `mfa_factors`, `one_time_tokens`, `refresh_tokens`, `saml_providers`, `saml_relay_states`, `schema_migrations`, `sessions`, `sso_domains`, `sso_providers`, `users` | `custom_oauth_providers`, `mfa_recovery_code_sets`, `mfa_recovery_codes`, `oauth_authorizations`, `oauth_client_states`, `oauth_clients`, `oauth_consents`, `scim_tokens`, `scim_users`, `webauthn_challenges`, `webauthn_credentials` |
| `realtime` | `messages` | `schema_migrations`, `subscription` |
| `storage` | `bucket_lifecycle_states`, `buckets`, `buckets_analytics`, `buckets_vectors`, `lifecycle_abandoned_artifacts`, `migrations`, `objects`, `s3_multipart_uploads`, `s3_multipart_uploads_parts`, `vector_indexes` | none |
| `vault` | none | `secrets` |

`auth.users` holds one person; Yapılacaklar 3 asks for two or three, one of them without a display name.

## Security advisor

| Level | Finding | What to do |
| --- | --- | --- |
| WARN | Leaked password protection is off: Auth doesn't check new passwords against HaveIBeenPwned. | Turn it on under Authentication, then Passwords ([Supabase docs](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)). Sign-ups are off for Ordo, so it applies to the passwords set for the team. |

## Still to check, after the first start

1. `list_tables` on `public` shows every table in `metadata` and `alembic_version`, each with row level security on, and `deals.value_cents` as `bigint`.
2. `information_schema.role_table_grants` shows no rights for `anon` or `authenticated` on any table in `public`, and `pg_default_acl` for `postgres` in `public` no longer names them for tables or sequences.
3. The security advisor shows no table without row level security.
4. A REST read of a table with the publishable key is refused (Yapılacaklar 3).
5. The MCP server can't read Auth's settings, so check by hand that sign-ups are off and the signing key is asymmetric.
