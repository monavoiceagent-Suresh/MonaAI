import { useQuery } from "@tanstack/react-query";
import { useAuthSession } from "@/lib/auth";
import { getViewOnly } from "@/lib/workspace.functions";

/** True for a view-only user, so editing controls can be hidden. */
export function useViewOnly(): boolean {
  const { user } = useAuthSession();
  const query = useQuery({
    queryKey: ["view-only", user?.id],
    queryFn: () => getViewOnly(),
    enabled: Boolean(user),
  });
  return query.data === true;
}
