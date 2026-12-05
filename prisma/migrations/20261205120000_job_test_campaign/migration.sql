-- Lets a test/retry call record which campaign it borrowed its persona and voice from, separately from
-- voice_engine_jobs.campaign_id. That column feeds the partial unique index enforcing "at most one open
-- job per campaign" for real dispatch jobs; test/retry jobs must never compete for that slot, so they get
-- their own, unconstrained reference instead.
ALTER TABLE "voice_engine_jobs" ADD COLUMN "test_campaign_id" UUID;

ALTER TABLE "voice_engine_jobs"
  ADD CONSTRAINT "voice_engine_jobs_test_campaign_id_fkey"
  FOREIGN KEY ("test_campaign_id") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
