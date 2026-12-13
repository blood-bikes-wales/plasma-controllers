import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "~/lib/auth";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import type { ManagedBloodBikeGroup } from "~/lib/blood-bike-groups";
import { Role } from "~/lib/roles";

import { mockAuthUser } from "../../tests/auth-fixtures";
import OperationsBloodBikeGroupsPage, {
  meta,
} from "./operations.blood-bike-groups";

function initialEntries(): ManagedBloodBikeGroup[] {
  return [
    { id: "g1", name: "Freewheelers", active: true, sortOrder: 1 },
    { id: "g2", name: "Northumbria", active: true, sortOrder: 2 },
    { id: "g3", name: "Retired group", active: false, sortOrder: 3 },
  ];
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** An in-memory stand-in for the API's /blood-bike-groups endpoints. */
function stubFetch(roles: Role[] = [Role.Trustee]) {
  const entries = initialEntries();

  const handler = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? "GET";

      if (url.includes("/me")) {
        return jsonResponse({ ...mockAuthUser, roles });
      }

      if (url.endsWith("/blood-bike-groups") && method === "GET") {
        return jsonResponse({ data: entries });
      }

      if (url.endsWith("/blood-bike-groups") && method === "POST") {
        const { name } = JSON.parse(String(init?.body)) as { name: string };
        if (entries.some((e) => e.name.toLowerCase() === name.toLowerCase())) {
          return jsonResponse(
            {
              message: "There is already a blood bike group with that name.",
              errors: {
                name: ["There is already a blood bike group with that name."],
              },
            },
            422,
          );
        }
        const created = {
          id: `g${entries.length + 1}`,
          name,
          active: true,
          sortOrder: entries.length + 1,
        };
        entries.push(created);
        return jsonResponse(created, 201);
      }

      const match = url.match(/\/blood-bike-groups\/(\w+)$/);
      if (match && method === "PATCH") {
        const entry = entries.find((e) => e.id === match[1]);
        if (!entry) {
          return jsonResponse({ message: "Not found" }, 404);
        }
        Object.assign(entry, JSON.parse(String(init?.body)));
        return jsonResponse(entry);
      }

      return jsonResponse({ message: "Not found" }, 404);
    },
  );

  return handler;
}

function renderPage() {
  const router = createMemoryRouter(
    [
      {
        path: "/operations/blood-bike-groups",
        element: (
          <AuthProvider>
            <OperationsBloodBikeGroupsPage />
          </AuthProvider>
        ),
      },
    ],
    { initialEntries: ["/operations/blood-bike-groups"] },
  );

  return render(<RouterProvider router={router} />);
}

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
});

describe("OperationsBloodBikeGroupsPage", () => {
  it("exports page meta", () => {
    expect(meta({} as Parameters<typeof meta>[0])).toEqual([
      { title: "Blood bike groups — Plasma Controller" },
    ]);
  });

  it("denies controllers without loading the list", async () => {
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch([Role.Controller]);
    vi.stubGlobal("fetch", fetchStub);

    renderPage();

    expect(
      await screen.findByText(
        "You do not have permission to manage blood bike groups.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("New blood bike group"),
    ).not.toBeInTheDocument();
    const urls = fetchStub.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => url.endsWith("/blood-bike-groups"))).toBe(false);
  });

  it("lists every entry for trustees, marking inactive ones", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());

    renderPage();

    expect(await screen.findByText("Freewheelers")).toBeInTheDocument();
    expect(screen.getByText("Northumbria")).toBeInTheDocument();
    const retired = screen.getByText("Retired group").closest("li");
    expect(retired).not.toBeNull();
    expect(within(retired as HTMLElement).getByText("Inactive")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Reactivate Retired group" }),
    ).toBeInTheDocument();
  });

  it("also lets admins manage the list", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch([Role.Admin]));

    renderPage();

    expect(await screen.findByText("Freewheelers")).toBeInTheDocument();
    expect(screen.getByLabelText("New blood bike group")).toBeInTheDocument();
  });

  it("adds an entry, trimming the name", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Freewheelers");

    await user.type(
      screen.getByLabelText("New blood bike group"),
      "  Yorkshire ",
    );
    await user.click(screen.getByRole("button", { name: "Add group" }));

    expect(await screen.findByText("Added Yorkshire.")).toBeInTheDocument();
    expect(screen.getByLabelText("New blood bike group")).toHaveValue("");
    const post = fetchStub.mock.calls.find(
      ([, init]) => init?.method === "POST",
    );
    expect(post?.[1]?.body).toBe(JSON.stringify({ name: "Yorkshire" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("blocks a blank name without calling the API", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Freewheelers");

    await user.type(screen.getByLabelText("New blood bike group"), "   ");
    await user.click(screen.getByRole("button", { name: "Add group" }));

    expect(
      screen.getByText("Enter a name for the blood bike group"),
    ).toBeInTheDocument();
    expect(
      fetchStub.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);
  });

  it("shows the API's message for a duplicate name", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());

    renderPage();
    await screen.findByText("Freewheelers");

    await user.type(
      screen.getByLabelText("New blood bike group"),
      "northumbria",
    );
    await user.click(screen.getByRole("button", { name: "Add group" }));

    expect(
      await screen.findByText(
        "There is already a blood bike group with that name.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("renames an entry", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Freewheelers");

    await user.click(
      screen.getByRole("button", { name: "Rename Northumbria" }),
    );
    const input = screen.getByLabelText("Rename Northumbria");
    await user.clear(input);
    await user.type(input, "Northumbria Blood Bikes");
    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(
      await screen.findByText("Renamed to Northumbria Blood Bikes."),
    ).toBeInTheDocument();
    expect(screen.getByText("Northumbria Blood Bikes")).toBeInTheDocument();
    expect(screen.queryByText("Northumbria")).not.toBeInTheDocument();
    const patch = fetchStub.mock.calls.find(
      ([, init]) => init?.method === "PATCH",
    );
    expect(String(patch?.[0])).toMatch(/\/blood-bike-groups\/g2$/);
    expect(patch?.[1]?.body).toBe(
      JSON.stringify({ name: "Northumbria Blood Bikes" }),
    );
  });

  it("cancels a rename without saving", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchStub = stubFetch();
    vi.stubGlobal("fetch", fetchStub);

    renderPage();
    await screen.findByText("Freewheelers");

    await user.click(
      screen.getByRole("button", { name: "Rename Northumbria" }),
    );
    await user.type(screen.getByLabelText("Rename Northumbria"), "x");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByText("Northumbria")).toBeInTheDocument();
    expect(
      fetchStub.mock.calls.some(([, init]) => init?.method === "PATCH"),
    ).toBe(false);
  });

  it("deactivates and reactivates an entry", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    vi.stubGlobal("fetch", stubFetch());

    renderPage();
    await screen.findByText("Freewheelers");

    await user.click(
      screen.getByRole("button", { name: "Deactivate Freewheelers" }),
    );
    expect(
      await screen.findByText("Deactivated Freewheelers."),
    ).toBeInTheDocument();
    await user.click(
      await screen.findByRole("button", { name: "Reactivate Freewheelers" }),
    );
    expect(
      await screen.findByText("Reactivated Freewheelers."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Deactivate Freewheelers" }),
    ).toBeInTheDocument();
  });

  it("shows an error when the list cannot be loaded", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/me")
          ? jsonResponse({ ...mockAuthUser, roles: [Role.Trustee] })
          : jsonResponse({ message: "Server exploded" }, 500),
      ),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Server exploded");
    });
  });

  it("keeps the load error visible after adding an entry and retries", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const entries = initialEntries();
    let listCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method?.toUpperCase() ?? "GET";
        if (url.includes("/me")) {
          return jsonResponse({ ...mockAuthUser, roles: [Role.Trustee] });
        }
        if (url.endsWith("/blood-bike-groups") && method === "GET") {
          listCalls += 1;
          return listCalls === 1
            ? jsonResponse({ message: "Server exploded" }, 500)
            : jsonResponse({ data: entries });
        }
        if (url.endsWith("/blood-bike-groups") && method === "POST") {
          return jsonResponse(
            { id: "g9", name: "Yorkshire", active: true, sortOrder: 9 },
            201,
          );
        }
        return jsonResponse({ message: "Not found" }, 404);
      }),
    );

    renderPage();
    expect(await screen.findByText("Server exploded")).toBeInTheDocument();
    expect(
      screen.queryByText(
        "No blood bike groups have been set up yet. Add one above.",
      ),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("New blood bike group"), "Yorkshire");
    await user.click(screen.getByRole("button", { name: "Add group" }));
    expect(await screen.findByText("Added Yorkshire.")).toBeInTheDocument();

    expect(screen.getByText("Server exploded")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Freewheelers")).toBeInTheDocument();
    expect(screen.queryByText("Server exploded")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });
});
