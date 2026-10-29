CREATE SEQUENCE "public"."sync_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
CREATE INDEX "files_user_id_seq_index" ON "files" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "projects_user_id_seq_index" ON "projects" USING btree ("user_id","seq");--> statement-breakpoint
-- Every write to a user's projects/files takes that user's advisory lock (held until commit) and
-- then the next sync_seq value. GET /sync/pull takes the same lock in shared mode, so a pull never
-- returns a cursor past a seq whose transaction has not committed yet (Blueprint §14).
CREATE FUNCTION "sync_bump_seq"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(7357, hashtext(NEW.user_id::text));
  NEW.seq := nextval('sync_seq');
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "projects_sync_seq" BEFORE INSERT OR UPDATE ON "projects" FOR EACH ROW EXECUTE FUNCTION "sync_bump_seq"();--> statement-breakpoint
CREATE TRIGGER "files_sync_seq" BEFORE INSERT OR UPDATE ON "files" FOR EACH ROW EXECUTE FUNCTION "sync_bump_seq"();
