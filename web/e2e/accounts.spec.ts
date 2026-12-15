import { test, expect, open, expectNoSidewaysScroll } from "./fixtures";
import type { Page, TestInfo } from "@playwright/test";

// Accounts: sign in, follow, unfollow. Each project (375 / 1440) uses its own
// Resend test inbox (delivered+<project>@resend.dev accepts mail and drops
// it), so the two never race on the same follows. Signing in mints the
// one-time token with the service key, as the email link would carry it.
const SB = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
const testEmail = (info: TestInfo) => `delivered+e2e-${info.project.name}@resend.dev`;

async function mintToken(email: string): Promise<{ token: string; type: string }> {
  const call = (path: string, body: object) => fetch(`${SB}/auth/v1/admin/${path}`, {
    method: "POST", headers: { apikey: KEY!, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  let r = await call("generate_link", { type: "magiclink", email });
  if (!r.ok) { await call("users", { email, email_confirm: true }); r = await call("generate_link", { type: "magiclink", email }); }
  const j: any = await r.json();
  const token = j.hashed_token ?? j.properties?.hashed_token;
  expect(token, `could not mint a sign-in token: ${JSON.stringify(j).slice(0, 200)}`).toBeTruthy();
  return { token, type: j.verification_type ?? j.properties?.verification_type ?? "magiclink" };
}

async function signIn(page: Page, info: TestInfo) {
  const { token, type } = await mintToken(testEmail(info));
  await open(page, `/auth/confirm?token_hash=${encodeURIComponent(token)}&type=${type}&next=/account`);
  await expect(page).toHaveURL(/\/account/);
  await expect(page.locator("[data-account-email]")).toContainText(testEmail(info));
}

test.describe("Accounts", () => {
  test.skip(!SB || !KEY, "needs SUPABASE_URL + SUPABASE_SERVICE_KEY to mint a test sign-in");

  test("Sign in: the form confirms the email is on its way; the link signs you in", async ({ page }, info) => {
    await open(page, "/signin");
    await page.locator("#signin-email").fill(testEmail(info));
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.locator("[data-signin-sent]")).toContainText("Check your inbox");
    await signIn(page, info);
    // The nav knows you are signed in.
    await expect(page.locator('[data-account-menu="signed-in"]').first()).toBeAttached();
    await expectNoSidewaysScroll(page);
  });

  test("A brand-new address: the sign-up link signs you in (then the account is deleted)", async ({ page }, info) => {
    const email = `delivered+e2e-new-${info.project.name}-${Date.now()}@resend.dev`;
    // generate_link on an unknown address creates it and returns a SIGNUP token.
    const { token, type } = await mintToken(email);
    expect(type).toBe("signup");
    await open(page, `/auth/confirm?token_hash=${encodeURIComponent(token)}&type=${type}&next=/account`);
    await expect(page.locator("[data-account-email]")).toContainText(email);
    // Delete my account removes the user.
    await page.locator("#delete-confirm").check();
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expect(page).toHaveURL(/\/\?account=deleted/);
    await open(page, "/account");
    await expect(page).toHaveURL(/\/signin/);
  });

  test("Follow a company, see it in your account, unfollow it", async ({ page }, info) => {
    await signIn(page, info);
    await open(page, "/companies/wise");
    const btn = page.locator("[data-follow]").first();
    await expect(btn).toBeEnabled();
    if ((await btn.getAttribute("data-follow")) === "on") { await btn.click(); await expect(btn).toHaveAttribute("data-follow", "off"); }
    await btn.click();
    await expect(btn).toHaveAttribute("data-follow", "on");

    await open(page, "/account");
    const list = page.locator("[data-follow-list]");
    await expect(list).toContainText("Wise");
    await expect(page.locator("[data-alert-status]")).toHaveAttribute("data-alert-status", /pending|confirmed/);
    await list.getByRole("button", { name: "Unfollow Wise" }).click();
    await expect(page.locator("[data-follow-list]")).toHaveCount(0);

    await open(page, "/companies/wise");
    await expect(page.locator("[data-follow]").first()).toHaveAttribute("data-follow", "off");
    await expectNoSidewaysScroll(page);
  });

  test("Signed out: Follow sends you to sign in and back", async ({ page }) => {
    await open(page, "/roles/data-engineer");
    const btn = page.locator("[data-follow]").first();
    await expect(btn).toBeEnabled();
    await btn.click();
    await expect(page).toHaveURL(/\/signin\?next=%2Froles%2Fdata-engineer/);
  });
});
