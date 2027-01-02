import { describe, expect, it } from "vitest";

import {
  canAccessPath,
  canCreateJobs,
  canManageBikes,
  canManageBloodBikeGroups,
  canManageCancellationReasons,
  canManageJobContents,
  canManagePostcodeAreas,
  canManageScheduledJobs,
  canViewAudit,
  childNavForPath,
  hasPlasmaAccess,
  homePathForRole,
  navAreasForRole,
  needsRoleSelection,
  postAuthPath,
} from "~/lib/capabilities";
import { Role } from "~/lib/roles";

describe("hasPlasmaAccess", () => {
  it("is true only when the user has at least one Plasma role", () => {
    expect(hasPlasmaAccess([])).toBe(false);
    expect(hasPlasmaAccess([Role.Rider])).toBe(true);
  });
});

describe("canCreateJobs", () => {
  it("allows coordinator and administrator only", () => {
    expect(canCreateJobs(Role.Controller)).toBe(true);
    expect(canCreateJobs(Role.Admin)).toBe(true);
    expect(canCreateJobs(Role.Rider)).toBe(false);
    expect(canCreateJobs(Role.Trustee)).toBe(false);
    expect(canCreateJobs(Role.Driver)).toBe(false);
    expect(canCreateJobs(null)).toBe(false);
  });
});

describe("needsRoleSelection", () => {
  it("requires a choice when membership has multiple roles and none is active", () => {
    expect(needsRoleSelection([Role.Controller, Role.Trustee], null)).toBe(
      true,
    );
    expect(
      needsRoleSelection([Role.Controller, Role.Trustee], Role.Trustee),
    ).toBe(false);
    expect(needsRoleSelection([Role.Controller], null)).toBe(false);
  });
});

describe("canManageBikes", () => {
  it("allows admin, controller, and trustee", () => {
    expect(canManageBikes(Role.Admin)).toBe(true);
    expect(canManageBikes(Role.Trustee)).toBe(true);
    expect(canManageBikes(Role.Controller)).toBe(true);
    expect(canManageBikes(Role.Rider)).toBe(false);
    expect(canManageBikes(null)).toBe(false);
  });
});

describe("canManageJobContents", () => {
  it("allows admin and trustee only", () => {
    expect(canManageJobContents(Role.Admin)).toBe(true);
    expect(canManageJobContents(Role.Trustee)).toBe(true);
    expect(canManageJobContents(Role.Controller)).toBe(false);
    expect(canManageJobContents(Role.Rider)).toBe(false);
    expect(canManageJobContents(Role.Driver)).toBe(false);
    expect(canManageJobContents(null)).toBe(false);
  });
});

describe("canManageBloodBikeGroups", () => {
  it("allows admin and trustee only", () => {
    expect(canManageBloodBikeGroups(Role.Admin)).toBe(true);
    expect(canManageBloodBikeGroups(Role.Trustee)).toBe(true);
    expect(canManageBloodBikeGroups(Role.Controller)).toBe(false);
    expect(canManageBloodBikeGroups(Role.Rider)).toBe(false);
    expect(canManageBloodBikeGroups(Role.Driver)).toBe(false);
    expect(canManageBloodBikeGroups(null)).toBe(false);
  });
});

describe("canManageCancellationReasons", () => {
  it("allows admin and trustee only", () => {
    expect(canManageCancellationReasons(Role.Admin)).toBe(true);
    expect(canManageCancellationReasons(Role.Trustee)).toBe(true);
    expect(canManageCancellationReasons(Role.Controller)).toBe(false);
    expect(canManageCancellationReasons(Role.Rider)).toBe(false);
    expect(canManageCancellationReasons(Role.Driver)).toBe(false);
    expect(canManageCancellationReasons(null)).toBe(false);
  });
});

describe("canManageScheduledJobs", () => {
  it("allows admin and trustee only", () => {
    expect(canManageScheduledJobs(Role.Admin)).toBe(true);
    expect(canManageScheduledJobs(Role.Trustee)).toBe(true);
    expect(canManageScheduledJobs(Role.Controller)).toBe(false);
    expect(canManageScheduledJobs(Role.Rider)).toBe(false);
    expect(canManageScheduledJobs(Role.Driver)).toBe(false);
    expect(canManageScheduledJobs(null)).toBe(false);
  });
});

describe("canViewAudit", () => {
  it("allows admin and trustee only", () => {
    expect(canViewAudit(Role.Admin)).toBe(true);
    expect(canViewAudit(Role.Trustee)).toBe(true);
    expect(canViewAudit(Role.Controller)).toBe(false);
    expect(canViewAudit(Role.Rider)).toBe(false);
    expect(canViewAudit(Role.Driver)).toBe(false);
    expect(canViewAudit(null)).toBe(false);
  });
});

describe("canManagePostcodeAreas", () => {
  it("allows admin and trustee only", () => {
    expect(canManagePostcodeAreas(Role.Admin)).toBe(true);
    expect(canManagePostcodeAreas(Role.Trustee)).toBe(true);
    expect(canManagePostcodeAreas(Role.Controller)).toBe(false);
    expect(canManagePostcodeAreas(null)).toBe(false);
  });
});

describe("navAreasForRole", () => {
  it("returns the operational areas for rider and controller", () => {
    expect(navAreasForRole(Role.Rider).map((area) => area.to)).toEqual([
      "/jobs",
      "/shifts",
      "/directory",
    ]);
    expect(navAreasForRole(Role.Controller).map((area) => area.label)).toEqual([
      "Jobs",
      "Shifts",
      "Directory",
      "Bikes",
    ]);
  });

  it("includes bikes and operations for admin and trustee", () => {
    expect(navAreasForRole(Role.Admin).map((area) => area.label)).toEqual([
      "Jobs",
      "Shifts",
      "Directory",
      "Bikes",
      "Operations",
      "Schedule",
      "Audit log",
    ]);
    expect(navAreasForRole(Role.Trustee).map((area) => area.to)).toContain(
      "/bikes",
    );
    expect(navAreasForRole(Role.Trustee).map((area) => area.to)).toContain(
      "/operations",
    );
    expect(navAreasForRole(Role.Trustee).map((area) => area.to)).toContain(
      "/schedule",
    );
    expect(navAreasForRole(Role.Trustee).map((area) => area.to)).toContain(
      "/audit",
    );
  });

  it("returns no areas without an active role", () => {
    expect(navAreasForRole(null)).toEqual([]);
  });
});

describe("homePathForRole", () => {
  it("sends users with a role to jobs and others to no-access", () => {
    expect(homePathForRole(Role.Controller)).toBe("/jobs");
    expect(homePathForRole(null)).toBe("/no-access");
  });
});

describe("childNavForPath", () => {
  it("returns operations child links under /operations", () => {
    expect(childNavForPath("/operations").map((item) => item.to)).toEqual([
      "/operations/postcode-areas",
      "/operations/section-172",
      "/operations/job-contents",
      "/operations/blood-bike-groups",
      "/operations/cancellation-reasons",
    ]);
    expect(childNavForPath("/operations").map((item) => item.to)).not.toContain(
      "/operations/scheduled-jobs",
    );
    expect(childNavForPath("/operations/section-172")[0]?.label).toBe(
      "Postcode areas",
    );
  });

  it("returns no child nav outside operations", () => {
    expect(childNavForPath("/jobs")).toEqual([]);
    expect(childNavForPath("/bikes")).toEqual([]);
    expect(childNavForPath("/schedule")).toEqual([]);
  });
});

describe("canAccessPath", () => {
  it("allows jobs nested routes and dashboard for a role", () => {
    expect(canAccessPath(Role.Controller, "/jobs")).toBe(true);
    expect(canAccessPath(Role.Controller, "/jobs/new")).toBe(true);
    expect(canAccessPath(Role.Controller, "/directory")).toBe(true);
    expect(canAccessPath(Role.Controller, "/bikes")).toBe(true);
    expect(canAccessPath(Role.Trustee, "/bikes")).toBe(true);
    expect(canAccessPath(Role.Controller, "/operations")).toBe(false);
    expect(canAccessPath(Role.Controller, "/operations/postcode-areas")).toBe(
      false,
    );
    expect(canAccessPath(Role.Trustee, "/operations")).toBe(true);
    expect(canAccessPath(Role.Trustee, "/operations/postcode-areas")).toBe(
      true,
    );
    expect(canAccessPath(Role.Trustee, "/operations/section-172")).toBe(true);
    expect(canAccessPath(Role.Admin, "/operations/section-172")).toBe(true);
    expect(canAccessPath(Role.Controller, "/operations/job-contents")).toBe(
      false,
    );
    expect(canAccessPath(Role.Trustee, "/operations/job-contents")).toBe(true);
    expect(canAccessPath(Role.Admin, "/operations/job-contents")).toBe(true);
    expect(
      canAccessPath(Role.Controller, "/operations/blood-bike-groups"),
    ).toBe(false);
    expect(canAccessPath(Role.Trustee, "/operations/blood-bike-groups")).toBe(
      true,
    );
    expect(canAccessPath(Role.Admin, "/operations/blood-bike-groups")).toBe(
      true,
    );
    expect(
      canAccessPath(Role.Controller, "/operations/cancellation-reasons"),
    ).toBe(false);
    expect(
      canAccessPath(Role.Trustee, "/operations/cancellation-reasons"),
    ).toBe(true);
    expect(canAccessPath(Role.Admin, "/operations/cancellation-reasons")).toBe(
      true,
    );
    expect(canAccessPath(Role.Controller, "/schedule")).toBe(false);
    expect(canAccessPath(Role.Trustee, "/schedule")).toBe(true);
    expect(canAccessPath(Role.Admin, "/schedule")).toBe(true);
    expect(canAccessPath(Role.Rider, "/schedule")).toBe(false);
    expect(canAccessPath(Role.Driver, "/schedule")).toBe(false);
    expect(canAccessPath(Role.Trustee, "/audit")).toBe(true);
    expect(canAccessPath(Role.Admin, "/audit")).toBe(true);
    expect(canAccessPath(Role.Controller, "/audit")).toBe(false);
    expect(canAccessPath(Role.Rider, "/audit")).toBe(false);
    expect(canAccessPath(Role.Driver, "/audit")).toBe(false);
    expect(canAccessPath(Role.Controller, "/dashboard")).toBe(true);
    expect(canAccessPath(Role.Controller, "/select-role")).toBe(true);
  });

  it("denies app areas without an active role", () => {
    expect(canAccessPath(null, "/jobs")).toBe(false);
  });
});

describe("postAuthPath", () => {
  it("sends no-role users to no-access", () => {
    expect(postAuthPath([], null)).toBe("/no-access");
  });

  it("sends multi-role users without a session choice to select-role", () => {
    expect(postAuthPath([Role.Controller, Role.Trustee], null)).toBe(
      "/select-role",
    );
  });

  it("sends users with an active role home", () => {
    expect(postAuthPath([Role.Controller], Role.Controller)).toBe("/jobs");
  });
});
