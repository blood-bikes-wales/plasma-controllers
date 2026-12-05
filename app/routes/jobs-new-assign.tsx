import { useNavigate } from "react-router";

import { AssignRiderDrawer } from "~/components/assign-rider-drawer";

import type { Route } from "./+types/jobs-new-assign";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Assign rider — Plasma Controller" }];
}

/**
 * Standalone assign step used by the mock assignment flow. It must not render
 * the jobs board or the new-job form beneath the drawer.
 */
export default function JobsNewAssignPage() {
  const navigate = useNavigate();

  return (
    <AssignRiderDrawer
      open
      onOpenChange={(open) => {
        if (open) {
          return;
        }
        navigate("/jobs");
      }}
      onBack={() => navigate("/jobs/new")}
      onOpenJob={(jobId) => navigate(`/jobs/${jobId}`)}
      onBackToJobs={() => navigate("/jobs")}
      onCreateAnother={() => navigate("/jobs/new")}
    />
  );
}
