import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";

import { NewJobForm } from "~/components/new-job-form";
import { useAuth } from "~/lib/auth";
import { canCreateJobs } from "~/lib/capabilities";
import { type DeliveryJob, isMilkJob } from "~/lib/jobs";

import type { Route } from "./+types/jobs-new";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "New job — Plasma Controller" }];
}

export default function JobsNewPage() {
  const navigate = useNavigate();
  const { status, activeRole } = useAuth();
  const canCreate = canCreateJobs(activeRole);
  const createdRef = useRef(false);

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }
    if (canCreate) {
      return;
    }
    navigate("/jobs", { replace: true });
  }, [canCreate, navigate, status]);

  function handleCancel() {
    navigate("/jobs");
  }

  function handleCreated(job: DeliveryJob) {
    if (createdRef.current) {
      return;
    }
    createdRef.current = true;

    if (isMilkJob(job)) {
      // The controller still has to phone the mother, so land on the job where
      // the reminder is. Replace the New Job entry so Back returns to the list.
      navigate(`/jobs/${job.id}`, { replace: true });
      return;
    }

    navigate("/jobs", {
      replace: true,
      state: {
        jobCreated: {
          id: job.id,
          reference: job.reference,
        },
      },
    });
  }

  if (status === "authenticated" && !canCreate) {
    return null;
  }

  return <NewJobForm onCancel={handleCancel} onCreated={handleCreated} />;
}
