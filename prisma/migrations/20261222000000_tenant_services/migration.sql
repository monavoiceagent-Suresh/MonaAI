-- Per-tenant service switches set by the Super Admin. NULL (or a missing key) = enabled, so existing
-- tenants keep every service.
ALTER TABLE "clients" ADD COLUMN "services" JSONB;
