import { expect, test } from "@playwright/test";

const token = "e2e-one-time-token";
const unlockPath = `/unlock?v=1.13.64&slug=example-mod&t=${encodeURIComponent(token)}`;

test("redeems the URL token once, strips it from browser history, and enforces the unlock CSP", async ({
  page,
}) => {
  let receivedToken: string | undefined;
  await page.route("**/rest/v1/rpc/redeem_secure_handoff", async (route) => {
    const body = route.request().postDataJSON() as { p_token?: string; p_version?: string };
    receivedToken = body.p_token;
    expect(body.p_version).toBe("1.13.64");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        link: "https://example.com/download.apk",
        encrypted: false,
      }),
    });
  });
  await page.route("https://example.com/download.apk", (route) =>
    route.fulfill({ status: 200, contentType: "text/plain", body: "mock download" }),
  );

  const response = await page.goto(unlockPath);
  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("script-src 'self'");
  expect(headers["content-security-policy"]).not.toContain("bellnewyork.org");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["cache-control"]).toContain("no-store");

  await expect
    .poll(() => new URL(page.url()).searchParams.has("t"))
    .toBe(false);
  await expect(page.getByText("Unsealed — your download is ready")).toBeVisible();
  expect(receivedToken).toBe(token);
  await expect(page.locator('script[src^="https://bellnewyork.org"], script[src^="https://accountut.com"]')).toHaveCount(0);

  await page.getByRole("link", { name: /Download now/ }).click();
  await expect(page).toHaveURL("https://example.com/download.apk");
});

test("rejects a non-HTTP(S) destination before creating a download link", async ({ page }) => {
  await page.route("**/rest/v1/rpc/redeem_secure_handoff", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        link: "javascript:alert(document.domain)",
        encrypted: false,
      }),
    }),
  );

  await page.goto(unlockPath);
  await expect(page.getByRole("alert")).toContainText("download link is misconfigured");
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has("t")).toBe(false);
});

test("recovers a missing token from the same signed-in browser's pending server pass", async ({ page }) => {
  let recoveredFingerprint: string | undefined;
  let redeemedToken: string | undefined;

  await page.route("**/rest/v1/rpc/create_secure_session", async (route) => {
    const body = route.request().postDataJSON() as {
      p_slug?: string;
      p_version?: string;
      p_fingerprint?: string;
    };
    recoveredFingerprint = body.p_fingerprint;
    expect(body.p_slug).toBe("example-mod");
    expect(body.p_version).toBe("1.13.64");
    expect(body.p_fingerprint).toMatch(/^[0-9a-f-]{36}$/i);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, token: "recovered-pending-token", waitSeconds: 0 }),
    });
  });

  await page.route("**/rest/v1/rpc/redeem_secure_handoff", async (route) => {
    const body = route.request().postDataJSON() as { p_token?: string; p_version?: string };
    redeemedToken = body.p_token;
    expect(body.p_version).toBe("1.13.64");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        link: "https://example.com/recovered.apk",
        encrypted: false,
      }),
    });
  });
  await page.route("https://example.com/recovered.apk", (route) =>
    route.fulfill({ status: 200, contentType: "text/plain", body: "recovered download" }),
  );

  await page.goto("/unlock?v=1.13.64&slug=example-mod");
  await expect(page.getByText("Unsealed — your download is ready")).toBeVisible();
  expect(recoveredFingerprint).toBeTruthy();
  expect(redeemedToken).toBe("recovered-pending-token");
  expect(new URL(page.url()).searchParams.has("t")).toBe(false);
});

test("accepts legacy token query aliases without minting a second pass", async ({ page }) => {
  let createCalls = 0;
  let redeemedToken: string | undefined;
  await page.route("**/rest/v1/rpc/create_secure_session", async (route) => {
    createCalls += 1;
    await route.fulfill({ status: 500, body: "unexpected pass creation" });
  });
  await page.route("**/rest/v1/rpc/redeem_secure_handoff", async (route) => {
    const body = route.request().postDataJSON() as { p_token?: string };
    redeemedToken = body.p_token;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, link: "https://example.com/legacy.apk", encrypted: false }),
    });
  });
  await page.route("https://example.com/legacy.apk", (route) =>
    route.fulfill({ status: 200, contentType: "text/plain", body: "legacy download" }),
  );

  await page.goto("/unlock?v=1.13.64&slug=example-mod&token=legacy-token-value");
  await expect(page.getByText("Unsealed — your download is ready")).toBeVisible();
  expect(redeemedToken).toBe("legacy-token-value");
  expect(createCalls).toBe(0);
  expect(new URL(page.url()).searchParams.has("token")).toBe(false);
});
