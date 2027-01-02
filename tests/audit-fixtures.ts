import type { AuditEntry } from "~/lib/audit";

export const JOB_ID = "01900000-0000-7000-8000-000000000001";
export const SHIFT_ID = "01900000-0000-7000-8000-000000000002";
export const BIKE_ID = "01900000-0000-7000-8000-000000000003";

export const newestAuditEntry: AuditEntry = {
  id: "01900000-0000-7000-8000-000000000101",
  occurredAt: "2027-01-01T12:00:00.123456Z",
  action: "job.cancelled",
  user: {
    id: "01900000-0000-7000-8000-000000000201",
    name: "Alex Controller",
    roles: ["controller"],
  },
  description: "Cancelled job JN-2042 (Hospital cancelled)",
  entity: { type: "job", id: JOB_ID },
  operationId: "01900000-0000-7000-8000-000000000301",
  details: { reference: "JN-2042", reason: "Hospital cancelled" },
};

export const shiftAuditEntry: AuditEntry = {
  id: "01900000-0000-7000-8000-000000000102",
  occurredAt: "2027-01-01T11:00:00.000000Z",
  action: "shift.logged_on",
  user: {
    id: "01900000-0000-7000-8000-000000000202",
    name: "Sam Controller",
    roles: ["controller"],
  },
  description: "Logged a rider on with bike CF12 ABC",
  entity: { type: "shift", id: SHIFT_ID },
  operationId: "01900000-0000-7000-8000-000000000302",
  details: { registration: "CF12 ABC" },
};

export const bikeAuditEntry: AuditEntry = {
  id: "01900000-0000-7000-8000-000000000103",
  occurredAt: "2026-12-31T18:30:00.000000Z",
  action: "bike.created",
  user: {
    id: "01900000-0000-7000-8000-000000000203",
    name: null,
    roles: [],
  },
  description: "Added bike CF12 ABC",
  entity: { type: "bike", id: BIKE_ID },
  operationId: "01900000-0000-7000-8000-000000000303",
  details: { registration: "CF12 ABC" },
};

export const olderAuditEntry: AuditEntry = {
  id: "01900000-0000-7000-8000-000000000104",
  occurredAt: "2026-12-30T09:15:00.000000Z",
  action: "job.created",
  user: {
    id: "01900000-0000-7000-8000-000000000204",
    name: "Plasma (automatic)",
    roles: [],
  },
  description: "Created job JN-2001",
  entity: { type: "job", id: "01900000-0000-7000-8000-000000000004" },
  operationId: "01900000-0000-7000-8000-000000000304",
  details: { reference: "JN-2001" },
};
