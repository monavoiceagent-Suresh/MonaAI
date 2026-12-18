-- "viewer": a view-only user of a workspace.
ALTER TABLE "client_members" DROP CONSTRAINT "client_members_role_known";
ALTER TABLE "client_members"
  ADD CONSTRAINT "client_members_role_known" CHECK ("role" IN ('owner', 'member', 'viewer'));
