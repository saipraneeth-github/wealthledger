import { generateKeyPairSync } from "node:crypto";
import { SignJWT } from "jose";
import type { Page } from "@playwright/test";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
export const client = "mock.apps.googleusercontent.com";
export async function identityMock(page: Page, sub = "alpha") {
  const state = { sub, wrongNonce: false, sheetAccount: sub, googleLoads: 0 };
  await page.route("https://www.googleapis.com/oauth2/v3/certs", (route) =>
    route.fulfill({
      json: {
        keys: [
          { ...publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256" },
        ],
      },
    }),
  );
  await page.route(
    "https://openidconnect.googleapis.com/v1/userinfo",
    (route) => route.fulfill({ json: { sub: state.sheetAccount } }),
  );
  await page.exposeFunction("signedFixture", async (nonce: string) =>
    new SignJWT({
      email: state.sub + "@example.test",
      email_verified: true,
      nonce: state.wrongNonce ? "wrong" : nonce,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setSubject(state.sub)
      .setIssuer("https://accounts.google.com")
      .setIssuedAt()
      .setExpirationTime("5m")
      .setAudience(client)
      .sign(privateKey),
  );
  await page.route("https://accounts.google.com/**", (route) => {
    state.googleLoads++;
    return route.fulfill({
      contentType: "text/javascript",
      body: `let options;
 window.google={accounts:{id:{initialize:o=>options=o,disableAutoSelect:()=>{},renderButton:e=>{
 const b=document.createElement("button"); b.textContent="Continue with Google";
 b.onclick=async()=>options.callback({credential:await window.signedFixture(options.nonce)});e.appendChild(b)
 }},oauth2:{initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:'fixture',expires_in:3600,scope:o.scope})})}}}`,
    });
  });
  return state;
}
export async function login(p: Page, rejected = false) {
  const field = p.getByLabel("Google OAuth client ID");
  if (!(await field.isVisible()))
    await p.getByText("Google sign-in settings").click();
  await field.fill(client);
  await p.getByRole("button", { name: "Enable Google sign-in" }).click();
  await p.getByRole("button", { name: "Continue with Google" }).click();
  if (rejected) return;
  await p
    .getByLabel("Device passphrase", { exact: true })
    .fill("test-device-pass");
  const repeat = p.getByLabel("Confirm device passphrase");
  const initial = await repeat.isVisible();
  if (initial) await repeat.fill("test-device-pass");
  await p
    .getByRole("button", {
      name: initial ? "Encrypt this workspace" : "Unlock workspace",
      exact: true,
    })
    .click();
}
