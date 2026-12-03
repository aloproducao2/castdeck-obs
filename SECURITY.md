# Security policy

## Supported versions

Only the latest released version of CastDeck for OBS receives security fixes.

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

- Use GitHub's private vulnerability reporting:
  <https://github.com/aloproducao2/castdeck-obs/security/advisories/new>
- Or contact the maintainer through <https://flue.live>.

Include:

- the affected version (installer version and OBS version);
- steps to reproduce;
- impact and any relevant logs (remove personal data first).

You can expect an initial response within a few business days.

## Scope

In scope:

- the native plugin (`obs-plugin/native/castcall-output.c`);
- the installer and post-install scripts;
- the plugin server and OBS bridge (`obs-plugin/server/`);
- the web UI served to the OBS dock.

Out of scope:

- vulnerabilities in OBS Studio itself (report them upstream);
- vulnerabilities in the CastDeck desktop application (separate repository);
- issues that require an already-compromised machine.
