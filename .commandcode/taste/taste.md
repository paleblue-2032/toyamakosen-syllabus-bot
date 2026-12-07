# Taste

## Documentation
- Prefers READMEs/docs that are general-purpose and reusable by anyone: strip host-specific details (personal file paths, user names, internal hosts, helper scripts) and replace them with environment-agnostic steps; include a short quick start, a "features" section, and a note on how to adapt/switch targets. Confidence: 0.7
- Prefers documentation written in Japanese. Confidence: 0.6

## Workflow
- Expects docs to be written against the actual implementation: reads the source, env examples, and deploy configs first, and verifies facts (commands, env vars, defaults) rather than leaving stale or invented descriptions. Confidence: 0.6
- Prefers aggressive repo cleanup: removes stale build artifacts, symlinks, and outdated/superseded docs outright (relying on git history and regenerable commands) rather than archiving or keeping them around. Confidence: 0.5
