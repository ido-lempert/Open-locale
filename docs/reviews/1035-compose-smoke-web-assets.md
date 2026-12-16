# Check stylesheet delivery and shell revalidation at startup

## Developer
The shared smoke helper now checks the built stylesheet as well as the entry
script. Check `Cache-Control: no-cache` on both the home page and login deep
link, matching the nginx configuration. Reuse the asset check for HTTP status,
media type and nonempty contents. The helper remains read-only.

## Product
A deployment no longer passes when the stylesheet URL serves the SPA fallback
or when a proxy caches the login shell without revalidation, which can leave a
client referring to an older build's asset URLs. The deployment guide explains
what the check does. Coverage stays partial until real Compose execution.

## Designer
Errors name the failing route and expected media type or cache policy. This
changes verification only, not the web UI or deployed routing configuration.

## Security
Follow only the build filename pattern on the existing web origin, with
redirects disabled. The checks do not use credentials or modify services.

## QA/integration
Each new regression fails independently without its guard. With both guards,
all 11 loopback HTTP cases and 43 Docker static checks pass. The real local
nginx, built API and web, Chrome and PostgreSQL 16.16 run passes all 19 checks,
including the seven shared smoke checks. No Docker image build or Compose stack
was run. Five reviews complete before commit.
