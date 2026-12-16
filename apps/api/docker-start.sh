#!/bin/sh
set -eu
# Keep migration and runtime on the same connection, without logging the URL.
DATABASE_URL=$(node docker-database-url.cjs)
export DATABASE_URL
# Use the client installed during image build; startup never installs packages.
./node_modules/.bin/prisma migrate deploy
exec node dist/main.js
