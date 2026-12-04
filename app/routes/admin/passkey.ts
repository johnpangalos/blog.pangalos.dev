import { env } from "cloudflare:workers";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { z } from "zod";
import {
  ADMIN_EMAIL,
  commitSession,
  getHostname,
  getOrigin,
  getSession,
  getUser,
  isAdminSession,
  isAllowedEmail,
  saveUser,
} from "../../lib/auth.server";
import type { StoredCredential, UserRecord } from "../../lib/auth.server";
import type { PasskeyErrorCode } from "../../lib/passkey";
import type { Route } from "./+types/passkey";

// JSON endpoint for the WebAuthn ceremony in LoginForm. Each step needs the
// browser's WebAuthn API between server calls, so the form drives it with
// fetch instead of a route form submission.

const email = z.string().trim().toLowerCase().pipe(z.email());

const bodySchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("loginOptions"), email }),
  z.object({ intent: z.literal("loginVerify"), credential: z.any() }),
  z.object({
    intent: z.literal("registerOptions"),
    email: email.optional(),
    setupCode: z.string().optional(),
  }),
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
  SETUP_CODE_REQUIRED: 403,
  UNPROCESSABLE_CONTENT: 422,
};

function fail(code: PasskeyErrorCode, message: string) {
  return Response.json({ error: { code, message } }, { status: STATUS[code] });
}

type Session = Awaited<ReturnType<typeof getSession>>;

const SETUP_USED_PREFIX = "setup-secret-used:";

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// Hash of PASSKEY_SETUP_SECRET, or null when it is unset or already used.
// Only the hash is stored, so KV never holds the secret.
async function usableSetupSecretHash(kv: KVNamespace): Promise<string | null> {
  const secret = env.PASSKEY_SETUP_SECRET;
  if (!secret) return null;
  const hash = await sha256Hex(secret);
  if (await kv.get(SETUP_USED_PREFIX + hash)) return null;
  return hash;
}

async function hasNoCredentials(kv: KVNamespace): Promise<boolean> {
  const user = await getUser(kv);
  return !user || user.credentials.length === 0;
}

// The admin email is public, so it never authorises registration on its own.
// A new passkey needs a signed-in admin (adding a device), an empty store
// (first passkey), or the unused setup secret (new domain or lost device).
async function grantRegistration(
  session: Session,
  kv: KVNamespace,
  setupCode: string | undefined,
): Promise<string | null> {
  if (isAdminSession(session)) return "session";
  if (await hasNoCredentials(kv)) return "bootstrap";
  if (!setupCode) return null;
  const secretHash = await usableSetupSecretHash(kv);
  if (!secretHash) return null;
  if ((await sha256Hex(setupCode)) !== secretHash) return null;
  return `setup:${secretHash}`;
}

// Rechecked at registerVerify: the admin may have signed out, someone else may
// have taken the first slot, or the setup secret may have been used or rotated.
async function grantStillHolds(
  grant: string,
  session: Session,
  kv: KVNamespace,
): Promise<boolean> {
  if (grant === "session") return isAdminSession(session);
  if (grant === "bootstrap") return hasNoCredentials(kv);
  if (grant.startsWith("setup:")) {
    return (await usableSetupSecretHash(kv)) === grant.slice("setup:".length);
  }
  return false;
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
    if (body.email && !isAllowedEmail(body.email)) {
      return fail("FORBIDDEN", "Unauthorized email");
    }

    const grant = await grantRegistration(session, kv, body.setupCode);
    if (!grant) {
      if (!body.setupCode) {
        return fail(
          "SETUP_CODE_REQUIRED",
          "A setup code is required to add a passkey",
        );
      }
      return fail("FORBIDDEN", "Invalid setup code");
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
      userName: ADMIN_EMAIL,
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

    session.set("registrationChallenge", options.challenge);
    session.set("registrationGrant", grant);
    return ok({ options });
  }

  if (body.intent === "loginVerify") {
    const challenge = session.get("challenge");
    const email = session.get("challengeEmail");
    if (!challenge || !email) {
      return fail("UNPROCESSABLE_CONTENT", "Challenge expired or invalid");
    }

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
    session.set("email", ADMIN_EMAIL);
    return ok({ verified: true });
  }

  const challenge = session.get("registrationChallenge");
  const grant = session.get("registrationGrant");
  if (!challenge || !grant) {
    return fail("UNPROCESSABLE_CONTENT", "Challenge expired or invalid");
  }
  if (!(await grantStillHolds(grant, session, kv))) {
    return fail("FORBIDDEN", "Registration is no longer allowed");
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
  const user: UserRecord = (await getUser(kv)) ?? {
    email: ADMIN_EMAIL,
    credentials: [],
  };
  user.credentials.push({
    credentialId: cred.id,
    publicKey: Array.from(cred.publicKey),
    counter: cred.counter,
    transports: credential?.response?.transports,
  });
  await saveUser(kv, user);

  if (grant.startsWith("setup:")) {
    await kv.put(
      SETUP_USED_PREFIX + grant.slice("setup:".length),
      new Date().toISOString(),
    );
  }

  session.unset("registrationChallenge");
  session.unset("registrationGrant");
  session.set("email", ADMIN_EMAIL);
  return ok({ verified: true });
}
