# Security Policy

## Supported versions

JarvisMVP is a portfolio-stage project. Security fixes target the latest code on the default branch;
older commits, local forks, generated installers, and modified builds are not separately supported.

The application is designed for one user on one Windows computer. Its FastAPI service binds to
`127.0.0.1` and must not be exposed to a LAN or the public internet.

## Reporting a vulnerability

Please use GitHub's **Security → Report a vulnerability** flow for this repository. If private
vulnerability reporting is unavailable, open a minimal Issue asking AuEL to establish a private
channel, without including exploit details or sensitive material.

Do not place any of the following in a public Issue, discussion, log, or pull request:

- API keys, authentication tokens, or environment files;
- `jarvis.db`, `soul.md`, exported logs, or chat history;
- screenshots, window titles, usernames, or local filesystem paths;
- proof-of-concept code that would put other users at immediate risk.

Include the affected commit/version, reproduction conditions, expected impact, and a minimal sanitized
proof of concept. You should receive an acknowledgement after the report has been reviewed; this
volunteer project does not promise a fixed response or remediation SLA.

## Security boundaries

The per-launch local API token, IPC sender validation, navigation restrictions, CSP, and non-echoed
external API Key reduce exposure between the renderer and localhost service. They do not replace Windows
account security, full-disk encryption, malware protection, or safe handling of the local data folder.

Third-party services have their own security and privacy policies. Review them before configuring an
OpenAI-compatible or Anthropic endpoint, or using weather/news features on sensitive networks.
