import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Identity } from "./workspace";

const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
export async function verifyGoogleLogin(
  credential: string,
  client: string,
  nonce: string,
): Promise<Identity> {
  const { payload } = await jwtVerify(credential, keys, {
    algorithms: ["RS256"],
    issuer: ["accounts.google.com", "https://accounts.google.com"],
    audience: client,
    requiredClaims: ["sub", "iat", "exp", "nonce"],
    maxTokenAge: "5m",
    clockTolerance: 10,
  });
  if (
    !nonce ||
    payload.nonce !== nonce ||
    !payload.sub ||
    payload.sub.length > 255 ||
    (payload.azp !== undefined && payload.azp !== client) ||
    typeof payload.email !== "string" ||
    !payload.email ||
    payload.email_verified !== true
  )
    throw Error("Unable to validate Google identity.");
  return { sub: payload.sub, email: payload.email, client };
}
