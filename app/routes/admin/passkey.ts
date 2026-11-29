import { env } from "cloudflare:workers";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { z } from "zod";
import {
  commitSession,
  getHostname,
  getOrigin,
  getSession,
  getUser,
  isAllowedEmail,
  saveUser,
} from "../../lib/auth.server";
import type { StoredCredential, UserRecord } from "../../lib/auth.server";
import type { PasskeyErrorCode } from "../../lib/passkey";
import type { Route } from "./+types/passkey";

// JSON endpoint for the WebAuthn ceremony in LoginForm. Each step needs the
// browser's WebAuthn API between server calls, so the form drives it with
// fetch instead of a route form submission.

const bodySchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("loginOptions"), email: z.email() }),
  z.object({ intent: z.literal("loginVerify"), credential: z.any() }),
  z.object({ intent: z.literal("registerOptions"), email: z.email() }),
  z.object({ intent: z.literal("registerVerify"), credential: z.any() }),
]);

// Only POST runs the ceremony. A GET must not touch the session.
export async function loader() {
  throw new Response(null, { status: 405, headers: { Allow: "POST" } });
}

const STATUS: Record<PasskeyErrorCode, number> = {
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  UNPROCESSABLE_CONTENT: 422,
};

function fail(code: PasskeyErrorCode, message: string) {
  return Response.json({ error: { code, message } }, { status: STATUS[code] });
}

export async function action({ request }: Route.ActionArgs) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return fail("BAD_REQUEST", "Invalid request");
  }
  const body = parsed.data;

  const session = await getSession(request);
  const kv = env.BLOG_PANGALOS_AUTH_KV;
  const rpID = getHostname(request);
  const origin = getOrigin(request);

  async function ok(data: unknown) {
    return Response.json(
      { data },
      { headers: { "Set-Cookie": await commitSession(session) } },
    );
  }

  if (body.intent === "loginOptions") {
    if (!isAllowedEmail(body.email)) {
      return fail("FORBIDDEN", "Unauthorized email");
    }

    const user = await getUser(kv);
    if (!user || user.credentials.length === 0) {
      return fail("NOT_FOUND", "No passkey registered");
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: user.credentials.map((cred) => ({
        id: cred.credentialId,
        transports: cred.transports,
      })),
      userVerification: "preferred",
    });

    session.set("challenge", options.challenge);
    session.set("challengeEmail", body.email);
    return ok({ options });
  }

  if (body.intent === "registerOptions") {
    if (!isAllowedEmail(body.email)) {
      return fail("FORBIDDEN", "Unauthorized email");
    }

    let excludeCredentials: Omit<StoredCredential, "publicKey" | "counter">[] =
      [];
    if (env.ENVIRONMENT === "production") {
      const existingUser = await getUser(kv);
      excludeCredentials = existingUser?.credentials ?? [];
    }

    const options = await generateRegistrationOptions({
      rpName: "blog.pangalos.dev",
      rpID,
      userName: body.email,
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
      excludeCredentials: excludeCredentials.map((cred) => ({
        id: cred.credentialId,
        transports: cred.transports,
      })),
    });

    session.set("challenge", options.challenge);
    session.set("challengeEmail", body.email);
    return ok({ options });
  }

  const challenge = session.get("challenge");
  const email = session.get("challengeEmail");
  if (!challenge || !email) {
    return fail("UNPROCESSABLE_CONTENT", "Challenge expired or invalid");
  }

  if (body.intent === "loginVerify") {
    const credential = body.credential;
    const user = await getUser(kv);
    if (!user) {
      return fail("NOT_FOUND", "User not found");
    }

    const matchingCred = user.credentials.find(
      (c) => c.credentialId === credential?.id,
    );
    if (!matchingCred) {
      return fail("UNPROCESSABLE_CONTENT", "Credential not found");
    }

    const verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: false,
      credential: {
        id: matchingCred.credentialId,
        publicKey: new Uint8Array(matchingCred.publicKey),
        counter: matchingCred.counter,
        transports: matchingCred.transports,
      },
    });

    if (!verification.verified) {
      return fail("UNPROCESSABLE_CONTENT", "Authentication failed");
    }

    matchingCred.counter = verification.authenticationInfo.newCounter;
    await saveUser(kv, user);

    session.unset("challenge");
    session.unset("challengeEmail");
    session.set("email", email);
    return ok({ verified: true });
  }

  const credential = body.credential;
  const verification = await verifyRegistrationResponse({
    response: credential,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: false,
  });

  if (!verification.verified || !verification.registrationInfo) {
    return fail("UNPROCESSABLE_CONTENT", "Verification failed");
  }

  const { credential: cred } = verification.registrationInfo;
  const user: UserRecord = (await getUser(kv)) ?? { email, credentials: [] };
  user.credentials.push({
    credentialId: cred.id,
    publicKey: Array.from(cred.publicKey),
    counter: cred.counter,
    transports: credential?.response?.transports,
  });
  await saveUser(kv, user);

  session.unset("challenge");
  session.unset("challengeEmail");
  session.set("email", email);
  return ok({ verified: true });
}
