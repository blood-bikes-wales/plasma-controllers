import type { RouteObject } from "react-router";

import Index from "~/routes/_index";
import AuditPage from "~/routes/audit";
import BikesPage from "~/routes/bikes";
import BikesEditRoute from "~/routes/bikes.$bikeId";
import BikesNewRoute from "~/routes/bikes-new";
import DashboardPage from "~/routes/dashboard";
import DashboardLayout from "~/routes/dashboard-layout";
import DirectoryPage from "~/routes/directory";
import JobsPage from "~/routes/jobs";
import JobsDetailPage from "~/routes/jobs.$jobId";
import JobsEditPage from "~/routes/jobs.$jobId.edit";
import JobsNewRoute from "~/routes/jobs-new";
import JobsNewAssignRoute from "~/routes/jobs-new-assign";
import LocatePage from "~/routes/locate";
import LoginPage from "~/routes/login";
import NoAccessPage from "~/routes/no-access";
import OperationsLayout from "~/routes/operations";
import OperationsIndex from "~/routes/operations._index";
import OperationsBloodBikeGroupsPage from "~/routes/operations.blood-bike-groups";
import OperationsCancellationReasonsPage from "~/routes/operations.cancellation-reasons";
import OperationsJobContentsPage from "~/routes/operations.job-contents";
import OperationsPostcodeAreasPage from "~/routes/operations.postcode-areas";
import ScheduledJobsRedirect from "~/routes/operations.scheduled-jobs-redirect";
import OperationsSection172Page from "~/routes/operations.section-172";
import ProtectedLayout from "~/routes/protected-layout";
import SchedulePage from "~/routes/schedule";
import SelectRolePage from "~/routes/select-role";
import ShiftsPage from "~/routes/shifts";

export const appRoutes: RouteObject[] = [
  { index: true, Component: Index },
  { path: "login", Component: LoginPage },
  { path: "locate", Component: LocatePage },
  {
    Component: ProtectedLayout,
    children: [
      { path: "no-access", Component: NoAccessPage },
      { path: "select-role", Component: SelectRolePage },
      {
        Component: DashboardLayout,
        children: [
          { path: "dashboard", Component: DashboardPage },
          { path: "shifts", Component: ShiftsPage },
          { path: "directory", Component: DirectoryPage },
          {
            path: "bikes",
            Component: BikesPage,
            children: [
              { path: "new", Component: BikesNewRoute },
              { path: ":bikeId", Component: BikesEditRoute },
            ],
          },
          {
            path: "operations",
            Component: OperationsLayout,
            children: [
              { index: true, Component: OperationsIndex },
              {
                path: "postcode-areas",
                Component: OperationsPostcodeAreasPage,
              },
              { path: "section-172", Component: OperationsSection172Page },
              { path: "job-contents", Component: OperationsJobContentsPage },
              {
                path: "blood-bike-groups",
                Component: OperationsBloodBikeGroupsPage,
              },
              {
                path: "cancellation-reasons",
                Component: OperationsCancellationReasonsPage,
              },
              {
                path: "scheduled-jobs",
                Component: ScheduledJobsRedirect,
              },
            ],
          },
          { path: "schedule", Component: SchedulePage },
          { path: "jobs/new/assign", Component: JobsNewAssignRoute },
          { path: "jobs/new", Component: JobsNewRoute },
          { path: "jobs/:jobId/edit", Component: JobsEditPage },
          { path: "jobs/:jobId", Component: JobsDetailPage },
          { path: "jobs", Component: JobsPage },
          { path: "audit", Component: AuditPage },
        ],
      },
    ],
  },
];
