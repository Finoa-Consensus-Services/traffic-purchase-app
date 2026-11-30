# Security Policy

## Supported Versions

Security fixes land on the `main` branch. This repository does not maintain older release branches.

| Version | Supported          |
| ------- | ------------------ |
| main    | :white_check_mark: |
| other   | :x:                |

## Reporting a Vulnerability

Report a suspected vulnerability privately on this repository: **Security → Report a vulnerability**. That opens a private GitHub security advisory for the maintainers.

Include the commit or version you tested, what an attacker can do, and steps to reproduce. A public issue, pull request, discussion, or commit is not the reporting channel.

This covers the traffic-purchase app in this repository: the Next.js application, its API routes, and the container image built from the Dockerfile. The threat model is in [docs/threat-model.md](docs/threat-model.md). The Canton Network, Scan, the token-standard registry, and CIP-0103 wallet implementations are outside this policy.

You will get a reply when the report is received, and another when it is accepted or declined.

If the report is accepted, a fix is prepared on `main` and the advisory stays private until that fix is published. If the report is declined, the reply explains why and the advisory is closed.
