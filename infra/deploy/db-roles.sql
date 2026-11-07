-- Least-privilege database roles (Blueprint §15: "least-privilege DB roles (app vs. migrations)").
-- Run once per database as the provider's admin user, with psql variables for the passwords:
--   psql "$ADMIN_URL" -v migrate_password="'…'" -v app_password="'…'" -f infra/deploy/db-roles.sql
--
-- pocketcode_migrate owns the schema and runs migrations (MIGRATE_DATABASE_URL).
-- pocketcode_app is what the running API uses (DATABASE_URL): read and write rows, nothing else.
-- It cannot create, alter or drop tables, so a SQL injection or a bug cannot change the schema.

CREATE ROLE pocketcode_migrate LOGIN PASSWORD :migrate_password;
CREATE ROLE pocketcode_app LOGIN PASSWORD :app_password;

-- The migrate role owns everything it creates in public (and the drizzle bookkeeping schema).
GRANT CREATE, USAGE ON SCHEMA public TO pocketcode_migrate;
ALTER SCHEMA public OWNER TO pocketcode_migrate;
-- CREATE EXTENSION citext in migration 0000 needs this on PG 13+ (citext is a trusted extension).
-- It also creates the drizzle schema for migration bookkeeping.
DO $$ BEGIN
  EXECUTE format('GRANT CREATE ON DATABASE %I TO pocketcode_migrate', current_database());
END $$;

GRANT USAGE ON SCHEMA public TO pocketcode_app;
-- Tables, sequences (sync_seq, used by triggers as the invoking role) and functions created by
-- future migrations are usable by the app automatically.
ALTER DEFAULT PRIVILEGES FOR ROLE pocketcode_migrate IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pocketcode_app;
ALTER DEFAULT PRIVILEGES FOR ROLE pocketcode_migrate IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO pocketcode_app;
ALTER DEFAULT PRIVILEGES FOR ROLE pocketcode_migrate IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO pocketcode_app;
