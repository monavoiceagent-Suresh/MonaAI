-- What each role (admin, user) may do in one tenant, set by the Super Admin. NULL (or a missing key) = that
-- role's default, which is exactly what it could do before this column existed.
ALTER TABLE "clients" ADD COLUMN "role_permissions" JSONB;
