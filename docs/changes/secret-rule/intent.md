# Intent: secret rule

## Problem

A fake OpenAI key (`sk-proj-` followed by made-up text with Turkish letters) was committed, and gitleaks let it through. Its OpenAI rule only matches keys in OpenAI's exact format (with `T3BlbkFJ` in the middle), and its generic rule only matches ASCII values after names it knows. A key typed or pasted wrong, or a fake one used for a test, goes through.

## Outcome

gitleaks catches anything that starts like an OpenAI key, `sk-proj-`, `sk-svcacct-` or `sk-admin-` followed by at least 20 characters, whatever they are. It does so everywhere gitleaks runs: the pre-commit hook, `npm run secrets` and CI.

## Left out

- Other providers' prefixes. They can be added the same way when needed.
- Removing the fake key's commit: it is on a local branch (`make-it-fail`), not on `main` or GitHub.
