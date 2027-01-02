import { Navigate } from "react-router";

/** Old Operations URL for scheduled runs. The screen now lives at /schedule. */
export default function ScheduledJobsRedirect() {
  return <Navigate to="/schedule" replace />;
}
