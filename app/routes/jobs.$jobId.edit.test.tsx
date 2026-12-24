import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryRouter,
  Outlet,
  type RouteObject,
  RouterProvider,
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearActiveRole, setActiveRole } from "~/lib/active-role";
import { AuthProvider } from "~/lib/auth";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import { Role } from "~/lib/roles";
import { mockAuthUser } from "../../tests/auth-fixtures";
import { mockActiveJobs, stubJobsFetch } from "../../tests/job-fixtures";
import { appRoutes } from "../../tests/routes-config";

function withAuthProvider(routes: RouteObject[]): RouteObject[] {
  return [
    {
      element: (
        <AuthProvider>
          <Outlet />
        </AuthProvider>
      ),
      children: routes,
    },
  ];
}

function renderEditor(path = `/jobs/${mockActiveJobs[0].id}/edit`) {
  setAuthToken("test-google-id-token");
  setActiveRole(Role.Controller);
  const fetchStub = vi.fn(
    stubJobsFetch({ ...mockAuthUser, roles: [Role.Controller] }),
  );
  vi.stubGlobal("fetch", fetchStub);

  const router = createMemoryRouter(withAuthProvider(appRoutes), {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return { fetchStub, router };
}

afterEach(() => {
  cleanup();
  clearAuthToken();
  clearActiveRole();
  vi.unstubAllGlobals();
});

describe("Job edit page", () => {
  it("prefills the editor and refuses a no-op save", async () => {
    renderEditor();

    expect(
      await screen.findByRole("heading", { name: /Edit JB-1042/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Caller name/i)).toHaveValue("Dr. Patel");

    expect(
      screen.getByRole("button", { name: /Save changes/i }),
    ).toBeDisabled();
  });

  it("saves a contents change through PATCH and returns to the job", async () => {
    const user = userEvent.setup();
    const { fetchStub, router } = renderEditor();

    await screen.findByRole("heading", { name: /Edit JB-1042/i });
    await user.selectOptions(
      screen.getByLabelText(/^Contents$/i),
      "Medical samples",
    );

    const save = screen.getByRole("button", { name: /Save changes/i });
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        `/jobs/${mockActiveJobs[0].id}`,
      );
    });

    const patch = fetchStub.mock.calls.find(
      ([url, init]) =>
        String(url).endsWith(`/jobs/${mockActiveJobs[0].id}`) &&
        String(init?.method ?? "GET").toUpperCase() === "PATCH",
    );
    expect(patch).toBeTruthy();
    const body = JSON.parse(String(patch?.[1]?.body ?? "{}"));
    expect(body.revision).toBe(`rev-${mockActiveJobs[0].id}`);
    expect(body.jobDetails.contents).toBe("Medical samples");
  });

  it("rejects an invalid caller telephone without saving", async () => {
    const user = userEvent.setup();
    const { fetchStub } = renderEditor();

    await screen.findByRole("heading", { name: /Edit JB-1042/i });
    const phone = screen.getByLabelText(/Caller telephone/i);
    await user.clear(phone);
    await user.type(phone, "abc");
    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    expect(
      await screen.findByText(
        "Enter a valid UK phone number, for example 029 2074 7747",
      ),
    ).toBeInTheDocument();
    expect(
      fetchStub.mock.calls.some(
        ([, init]) => String(init?.method ?? "GET").toUpperCase() === "PATCH",
      ),
    ).toBe(false);
  });

  it("opens the collection group from the focus query", async () => {
    renderEditor(`/jobs/${mockActiveJobs[0].id}/edit?focus=collection`);

    expect(
      await screen.findByRole("heading", { name: /^Collection$/i }),
    ).toBeInTheDocument();
  });

  it("hides Milk on standard jobs, hides contents on milk jobs, and clears Milk when switching back to standard", async () => {
    const user = userEvent.setup();
    renderEditor();

    await screen.findByRole("heading", { name: /Edit JB-1042/i });

    const contentsSelect = screen.getByLabelText(/^Contents$/i);
    const standardOptions = Array.from(
      contentsSelect.querySelectorAll("option"),
    ).map((opt) => opt.textContent);
    expect(standardOptions).not.toContain("Milk");

    await user.click(screen.getByRole("radio", { name: /^Milk$/i }));
    expect(screen.queryByLabelText(/^Contents$/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: /^Standard$/i }));
    const restoredSelect = screen.getByLabelText(/^Contents$/i);
    expect(restoredSelect).toHaveValue("");
    const restoredOptions = Array.from(
      restoredSelect.querySelectorAll("option"),
    ).map((opt) => opt.textContent);
    expect(restoredOptions).not.toContain("Milk");
  });

  it("saves a job switched to milk with no mother", async () => {
    const user = userEvent.setup();
    const { fetchStub } = renderEditor();

    await screen.findByRole("heading", { name: /Edit JB-1042/i });
    await user.click(screen.getByRole("radio", { name: /^Milk$/i }));
    expect(screen.getByRole("radio", { name: "Yes" })).toBeChecked();
    expect(screen.getByLabelText(/Mother's name/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Amount of milk/i), "1.5");
    await user.click(screen.getByRole("radio", { name: "No" }));
    expect(screen.queryByLabelText(/Mother's name/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Bereavement")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    await waitFor(() => {
      expect(
        fetchStub.mock.calls.some(
          ([, init]) => String(init?.method ?? "GET").toUpperCase() === "PATCH",
        ),
      ).toBe(true);
    });
    const patch = fetchStub.mock.calls.find(
      ([, init]) => String(init?.method ?? "GET").toUpperCase() === "PATCH",
    );
    const body = JSON.parse(String(patch?.[1]?.body ?? "{}"));
    expect(body.jobDetails).toMatchObject({
      jobType: "milk",
      contents: "Milk",
      milkMillilitres: 1500,
    });
    expect(body.jobDetails).not.toHaveProperty("mother");
    expect(body.jobDetails).not.toHaveProperty("isBereavement");
  });
});
