-- Records which uploaded file a campaign's contacts came from, so a file can be viewed and deleted.
-- Additive only: existing leads keep a NULL sheet_id.
CREATE TABLE "lead_sheets" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "campaign_id" UUID NOT NULL,
  "file_name" VARCHAR(200) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lead_sheets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "lead_sheets_campaign_id_idx" ON "lead_sheets"("campaign_id");
CREATE INDEX "lead_sheets_client_id_idx" ON "lead_sheets"("client_id");

ALTER TABLE "lead_sheets"
  ADD CONSTRAINT "lead_sheets_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lead_sheets"
  ADD CONSTRAINT "lead_sheets_campaign_id_fkey"
  FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "leads" ADD COLUMN "sheet_id" UUID;
ALTER TABLE "leads"
  ADD CONSTRAINT "leads_sheet_id_fkey"
  FOREIGN KEY ("sheet_id") REFERENCES "lead_sheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "leads_sheet_id_idx" ON "leads"("sheet_id");
