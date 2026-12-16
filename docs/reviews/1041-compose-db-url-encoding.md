# Encode PostgreSQL connection fields at API startup

## Developer
Compose gives the API the same raw user, password and database fields as
PostgreSQL. Build the connection URL inside the API image, encoding each
component independently. Migrations and the API receive the same URL; the
startup shell still replaces itself with Node after success. An explicit
standalone `DATABASE_URL` is passed through unchanged.

## Product
Passwords containing URL delimiters no longer make the Compose API parse
the wrong connection fields. Keep existing passwords and volumes; the guide
explains using raw values and quoting Compose variables. No coverage promotion.

## Designer
No UI change. Missing bootstrap input gives a short diagnostic naming the
missing field, with no credential value in the error.

## Security
No shell evaluation of database fields occurs. The generated URL is captured
by startup and exported, not logged. Failure stops before migrations. No
changes to network bindings, database credentials, workers, or asset settings.

## QA/integration
The rendered-config regression failed under the old interpolation. Compose v2
rendering and helper checks now pass all nine cases, and all 44 static Docker
checks pass. The local fixture uses the same encoding function with a disposable
PostgreSQL 16.16 password that includes reserved URL delimiters. Migrations,
API, nginx and Chrome pass all 19 checks. This is not proof of the container
startup command or an image build: neither was run here. Five reviews complete
before commit.
