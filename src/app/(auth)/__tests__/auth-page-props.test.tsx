import SigninPage from "../sign-in/page";
import SignupPage from "../sign-up/page";

// A signed-out visitor: no session cookie, so the pages render their views.
// The pages read `?redirect=` once, on the server, and hand the views the
// finished values, so the views need no `useSearchParams` (and no Suspense
// fallback card) and the prompt logic stays out of the client bundle.

function props(element: Awaited<ReturnType<typeof SigninPage>>) {
  return (element as { props: Record<string, unknown> }).props;
}

describe("sign-in page", () => {
  it("passes the usual copy and a bare sign-up link without a redirect", async () => {
    const element = await SigninPage({ searchParams: Promise.resolve({}) });

    expect(props(element)).toEqual({
      redirectTo: "/",
      prompt: null,
      signUpHref: "/sign-up",
    });
  });

  it("names what the visitor was opening and carries the redirect to sign-up", async () => {
    const element = await SigninPage({
      searchParams: Promise.resolve({ redirect: "/services/blast" }),
    });

    expect(props(element)).toEqual({
      redirectTo: "/services/blast",
      prompt:
        "To access the BLAST service, you must sign in or create an account.",
      signUpHref: "/sign-up?redirect=/services/blast",
    });
  });

  it("reads the first value of a repeated redirect, as the client search params did", async () => {
    const element = await SigninPage({
      searchParams: Promise.resolve({
        redirect: ["/workspace/home", "/jobs"],
      }),
    });

    expect(props(element)).toMatchObject({
      redirectTo: "/workspace/home",
      signUpHref: "/sign-up?redirect=/workspace/home",
    });
  });

  it("treats an empty redirect as none", async () => {
    const element = await SigninPage({
      searchParams: Promise.resolve({ redirect: "" }),
    });

    expect(props(element)).toEqual({
      redirectTo: "/",
      prompt: null,
      signUpHref: "/sign-up",
    });
  });

  it("names nothing for an off-site redirect and keeps it out of the link", async () => {
    const element = await SigninPage({
      searchParams: Promise.resolve({ redirect: "https://evil.example/phish" }),
    });

    expect(props(element)).toMatchObject({ prompt: null, signUpHref: "/sign-up" });
  });
});

describe("sign-up page", () => {
  it("passes the usual copy and a bare sign-in link without a redirect", async () => {
    const element = await SignupPage({ searchParams: Promise.resolve({}) });

    expect(props(element)).toEqual({
      redirectTo: "/",
      prompt: null,
      signInHref: "/sign-in",
    });
  });

  it("names what the visitor was opening and carries the redirect to sign-in", async () => {
    const element = await SignupPage({
      searchParams: Promise.resolve({
        redirect: "/workspace/home/Genome%20Groups",
      }),
    });

    expect(props(element)).toEqual({
      redirectTo: "/workspace/home/Genome%20Groups",
      prompt:
        "To access your Genome Groups, you must sign in or create an account.",
      signInHref: "/sign-in?redirect=/workspace/home/Genome%2520Groups",
    });
  });

  it("reads the first value of a repeated redirect", async () => {
    const element = await SignupPage({
      searchParams: Promise.resolve({ redirect: ["/jobs", "/settings"] }),
    });

    expect(props(element)).toMatchObject({
      redirectTo: "/jobs",
      signInHref: "/sign-in?redirect=/jobs",
    });
  });
});
