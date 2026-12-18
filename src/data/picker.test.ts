import { expect, test } from "vitest";
import { validateScopes, scope } from "./sheets";

test("only file-specific access with identity scopes is accepted", () => {
  expect(scope).toBe("https://www.googleapis.com/auth/drive.file");
  expect(() =>
    validateScopes(
      "openid https://www.googleapis.com/auth/userinfo.email " + scope,
    ),
  ).not.toThrow();
  for (const value of [
    undefined,
    "",
    "openid email",
    scope + " https://www.googleapis.com/auth/spreadsheets",
    scope + " https://www.googleapis.com/auth/drive",
    scope + " unexpected",
  ]) {
    expect(() => validateScopes(value)).toThrow("file-specific");
  }
});
