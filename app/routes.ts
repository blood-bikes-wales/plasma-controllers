import {
  index,
  layout,
  type RouteConfig,
  route,
} from "@react-router/dev/routes";

export default [
  index("routes/_index.tsx"),
  route("login", "routes/login.tsx"),
  route("locate", "routes/locate.tsx"),
  layout("routes/protected-layout.tsx", [
    route("no-access", "routes/no-access.tsx"),
    route("select-role", "routes/select-role.tsx"),
    layout("routes/dashboard-layout.tsx", [
      route("dashboard", "routes/dashboard.tsx"),
      route("shifts", "routes/shifts.tsx"),
      route("directory", "routes/directory.tsx"),
      route("bikes", "routes/bikes.tsx", [
        route("new", "routes/bikes-new.tsx"),
        route(":bikeId", "routes/bikes.$bikeId.tsx"),
      ]),
      route("operations", "routes/operations.tsx", [
        index("routes/operations._index.tsx"),
        route("postcode-areas", "routes/operations.postcode-areas.tsx"),
        route("section-172", "routes/operations.section-172.tsx"),
        route("job-contents", "routes/operations.job-contents.tsx"),
        route("blood-bike-groups", "routes/operations.blood-bike-groups.tsx"),
        route(
          "cancellation-reasons",
          "routes/operations.cancellation-reasons.tsx",
        ),
        route(
          "scheduled-jobs",
          "routes/operations.scheduled-jobs-redirect.tsx",
        ),
      ]),
      route("schedule", "routes/schedule.tsx"),
      route("jobs/new/assign", "routes/jobs-new-assign.tsx"),
      route("jobs/new", "routes/jobs-new.tsx"),
      route("jobs/:jobId/edit", "routes/jobs.$jobId.edit.tsx"),
      route("jobs/:jobId", "routes/jobs.$jobId.tsx"),
      route("jobs", "routes/jobs.tsx"),
      route("audit", "routes/audit.tsx"),
    ]),
  ]),
] satisfies RouteConfig;
