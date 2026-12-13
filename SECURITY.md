# Security policy

## Reporting a vulnerability
Please **do not open a public issue**. Report privately through GitHub: **Security → Report a vulnerability** on this repository (private vulnerability reporting is enabled). Include what you found, how to reproduce it, and the impact you see.

We aim to acknowledge reports within 3 working days and to agree a fix and disclosure date with you. We credit reporters who want to be credited.

## Scope
- The skill's guidance (if following it would produce an insecure server, that is a bug).
- `scripts/` (map, ledger, conformance).
- `templates/` (server kits, agent proxy, widget).

Out of scope: third-party SDKs and services (report to them), and apps built with site2mcp (report to their owners).

## Supported versions
The latest release on `main`. Security fixes are not backported.

## For people using site2mcp
Follow the release checklist in `skills/site2mcp/references/security.md` before you expose a server. Never commit `.env` files, API keys or `APPROVAL_SECRET`; the repository's `.gitignore` excludes them and GitHub secret scanning with push protection is on.
