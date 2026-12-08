import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";

vi.mock("next/navigation", () => ({
  usePathname: () => "/services/blast",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

import { setTestSession } from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { maintenancePage } from "@/test-helpers/upstream-failures";
import { ServiceSignInGate } from "../service-sign-in-gate";

// The real `getCurrentUser` runs: the session comes from the cookies
// (`setTestSession`) and the profile from the user service (MSW).
const userUrl = "https://user.test/user";
const aliceToken = "un=alice@bvbrc|alice-sig";

const aliceProfile = {
  id: "alice",
  l_id: "alice",
  email: "alice@example.com",
  email_verified: true,
  first_name: "Alice",
  last_name: "User",
  creation_date: "",
  last_login: "",
  organisms: "",
  reverification: false,
  source: "test",
};

// jsdom has no scrollIntoView (AuthSubmitError calls it).
Element.prototype.scrollIntoView = vi.fn();

async function renderGate() {
  render(await ServiceSignInGate({ children: <p>BLAST form</p> }), {
    wrapper: createQueryClientWrapper(),
  });
}

describe("ServiceSignInGate", () => {
  beforeEach(() => {
    process.env.USER_URL = userUrl;
  });

  afterEach(() => {
    delete process.env.USER_URL;
  });

  it("renders the service form for a signed-in user", async () => {
    setTestSession({ token: aliceToken, userId: "alice", realm: "bvbrc" });
    server.use(
      http.get(`${userUrl}/alice`, ({ request }) =>
        request.headers.get("Authorization") === aliceToken
          ? HttpResponse.json(aliceProfile)
          : new HttpResponse(null, { status: 401 }),
      ),
    );
    await renderGate();

    expect(screen.getByText("BLAST form")).toBeInTheDocument();
    expect(screen.queryByText("Sign in to use BLAST")).toBeNull();
  });

  it("keeps the form for a session the account service could not verify", async () => {
    setTestSession({ token: aliceToken, userId: "alice", realm: "bvbrc" });
    server.use(http.get(`${userUrl}/alice`, () => maintenancePage()));
    await renderGate();

    expect(screen.getByText("BLAST form")).toBeInTheDocument();
    expect(screen.queryByText("Sign in to use BLAST")).toBeNull();
  });

  it("shows the service preview instead of the form when signed out", async () => {
    await renderGate();

    expect(screen.queryByText("BLAST form")).toBeNull();
    expect(screen.getByText("Sign in to use BLAST")).toBeInTheDocument();
  });
});
