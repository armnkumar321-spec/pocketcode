#!/bin/sh
# serve: the API and results worker. migrate: apply pending migrations, then exit.
# problems-import [dir]: load problem packages (mount content/problems with generated tests).
set -e
case "$1" in
  serve) exec node --import tsx src/main.ts ;;
  migrate) exec node --import tsx src/db/migrate.ts ;;
  problems-import) shift; exec node --import tsx src/scripts/importProblems.ts "$@" ;;
  *) exec "$@" ;;
esac
