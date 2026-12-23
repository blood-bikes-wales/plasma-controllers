import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "~/lib/auth";
import { clearAuthToken, setAuthToken } from "~/lib/auth-token";
import { Role } from "~/lib/roles";

import { mockAuthUser } from "../../tests/auth-fixtures";
import { mockFleetBikes, stubBikesFetch } from "../../tests/bike-fixtures";
import BikesPage, { meta } from "./bikes";

function renderBikesPage() {
  const router = createMemoryRouter(
    [
      {
        path: "/bikes",
        element: (
          <AuthProvider>
            <BikesPage />
          </AuthProvider>
        ),
      },
    ],
    { initialEntries: ["/bikes"] },
  );

  render(<RouterProvider router={router} />);
}

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
});

describe("BikesPage", () => {
  it("exports page meta", () => {
    expect(meta({} as Parameters<typeof meta>[0])).toEqual([
      { title: "Bikes — Plasma Controller" },
    ]);
  });

  it("renders the fleet list for trustees", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal(
      "fetch",
      stubBikesFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    const router = createMemoryRouter(
      [
        {
          path: "/bikes",
          element: (
            <AuthProvider>
              <BikesPage />
            </AuthProvider>
          ),
        },
      ],
      { initialEntries: ["/bikes"] },
    );

    render(<RouterProvider router={router} />);

    expect(await screen.findByText("CF12 ABC")).toBeInTheDocument();
    expect(screen.getByText("CF34 DEF")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add bike/i }),
    ).toBeInTheDocument();
  });

  it("shows who has a bike at home and lets a controller return it to lockup", async () => {
    const user = userEvent.setup();
    setAuthToken("test-google-id-token");
    const fetchMock = stubBikesFetch(
      { ...mockAuthUser, roles: [Role.Controller] },
      [
        {
          ...mockFleetBikes[0],
          keptAt: "home",
          keptAtHomeByRiderId: "100002",
          keptAtHomeByRiderName: "Mike Davies",
        },
        mockFleetBikes[1],
      ],
    );
    vi.stubGlobal("fetch", fetchMock);

    renderBikesPage();

    expect(await screen.findByText("At home: Mike Davies")).toBeInTheDocument();
    expect(
      screen.getByText(/Only Mike Davies can be logged on with it/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Return to lockup" }));

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        `/bikes/${mockFleetBikes[0].id}/return-to-lockup`,
      ),
      expect.objectContaining({ method: "POST" }),
    );
    expect(await screen.findByText("CF12 ABC")).toBeInTheDocument();
    expect(screen.queryByText("At home: Mike Davies")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Return to lockup" }),
    ).not.toBeInTheDocument();
  });

  it("does not offer Return to lockup for bikes in the lockup", async () => {
    setAuthToken("test-google-id-token");
    vi.stubGlobal(
      "fetch",
      stubBikesFetch({ ...mockAuthUser, roles: [Role.Trustee] }),
    );

    renderBikesPage();

    expect(await screen.findByText("CF12 ABC")).toBeInTheDocument();
    expect(screen.queryByText(/At home:/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Return to lockup" }),
    ).not.toBeInTheDocument();
  });
});
