# Plan: secret rule

1. Add a rule `openai-key-prefix` to `.gitleaks.toml`, on top of the default rules: `sk-(?:proj|svcacct|admin)-` followed by 20 or more characters that aren't spaces or quotes, with the three prefixes as keywords.
2. Test it with gitleaks on files that must be caught (the fake key itself, random ASCII, each prefix, a template string, a key in OpenAI's real format) and files that must not (a short `sk-proj-abc123`, a sentence mentioning the prefix, `task-project-…`, `sk-projects-…`).
3. Check for false positives over the repo's whole history and working tree, and that the pre-commit hook blocks the fake key.
4. Docs: the spec's Testing section, STATUS.

## Review Focus

- The rule has no false positives in the repo.
- It still catches a key with non-ASCII characters.
