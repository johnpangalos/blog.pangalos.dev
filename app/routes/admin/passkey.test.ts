import { env } from "cloudflare:workers";
import {
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isAuthenticated } from "../../lib/auth.server";
import type { UserRecord } from "../../lib/auth.server";
import {
  createKVFake,
  installSessionKV,
  signedInCookie,
} from "../../test/fixtures";
import { action, loader } from "./passkey";

// Option generation stays real; only the signature checks are stubbed, since
// the tests cannot run an authenticator.
vi.mock("@simplewebauthn/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@simplewebauthn/server")>()),
  verifyAuthenticationResponse: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
}));

const sessionKV = installSessionKV();
const authKV = createKVFake();

beforeAll(() => {
  Object.assign(env, { BLOG_PANGALOS_AUTH_KV: authKV });
});

beforeEach(() => {
  sessionKV.store.clear();
  authKV.store.clear();
  delete env.PASSKEY_SETUP_SECRET;
  vi.mocked(verifyRegistrationResponse).mockReset();
  vi.mocked(verifyAuthenticationResponse).mockReset();
});

async function post(body: string) {
  const request = new Request("http://localhost/admin/passkey", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  const response = await action({
    request,
  } as unknown as Parameters<typeof action>[0]);
  return { status: response.status, json: await response.json() };
}

describe("passkey endpoint error paths", () => {
  it("returns 400 JSON for a malformed body", async () => {
    await expect(post("{not json")).resolves.toEqual({
      status: 400,
      json: { error: { code: "BAD_REQUEST", message: "Invalid request" } },
    });
  });

  it("returns 403 for a disallowed email", async () => {
    const body = JSON.stringify({
      intent: "loginOptions",
      email: "eve@example.com",
    });
    await expect(post(body)).resolves.toEqual({
      status: 403,
      json: { error: { code: "FORBIDDEN", message: "Unauthorized email" } },
    });
  });

  it("matches the allowed email regardless of case", async () => {
    const body = JSON.stringify({
      intent: "loginOptions",
      email: "John@Pangalos.DEV",
    });
    await expect(post(body)).resolves.toEqual({
      status: 404,
      json: { error: { code: "NOT_FOUND", message: "No passkey registered" } },
    });
  });

  it("returns 405 with Allow: POST for a GET", async () => {
    const thrown = await loader().catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    const response = thrown as Response;
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it("returns 422 when verify runs without a prior challenge", async () => {
    const body = JSON.stringify({ intent: "loginVerify", credential: {} });
    await expect(post(body)).resolves.toEqual({
      status: 422,
      json: {
        error: {
          code: "UNPROCESSABLE_CONTENT",
          message: "Challenge expired or invalid",
        },
      },
    });
  });
});

const USER_KEY = "user:john@pangalos.dev";
const SETUP_SECRET = "correct-horse-battery-staple";

function storedUser(): UserRecord | null {
  const data = authKV.store.get(USER_KEY);
  if (!data) return null;
  return JSON.parse(data);
}

function seedCredential(credentialId = "existing-cred") {
  const user: UserRecord = {
    email: "john@pangalos.dev",
    credentials: [{ credentialId, publicKey: [1, 2, 3], counter: 0 }],
  };
  authKV.store.set(USER_KEY, JSON.stringify(user));
}

function credentialIds(): string[] {
  const user = storedUser();
  if (!user) return [];
  return user.credentials.map((c) => c.credentialId);
}

function acceptRegistration(credentialId: string) {
  vi.mocked(verifyRegistrationResponse).mockResolvedValue({
    verified: true,
    registrationInfo: {
      credential: {
        id: credentialId,
        publicKey: new Uint8Array([9]),
        counter: 0,
      },
    },
  } as unknown as Awaited<ReturnType<typeof verifyRegistrationResponse>>);
}

type PasskeyResponse = {
  data?: { options?: { user: { name: string } }; verified?: true };
  error?: { code: string; message: string };
};

// A browser: keeps the session cookie between calls like fetch would.
function browser(cookie = "") {
  let jar = cookie;
  return {
    async post(body: Record<string, unknown>) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (jar) headers.Cookie = jar;
      const request = new Request("http://localhost/admin/passkey", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      const response = await action({
        request,
      } as unknown as Parameters<typeof action>[0]);
      const setCookie = response.headers.get("Set-Cookie");
      if (setCookie) jar = setCookie.split(";")[0];
      const json = (await response.json()) as PasskeyResponse;
      return { status: response.status, json };
    },
    async isSignedIn() {
      const headers: Record<string, string> = {};
      if (jar) headers.Cookie = jar;
      return isAuthenticated(new Request("http://localhost/", { headers }));
    },
  };
}

describe("passkey registration", () => {
  it("lets anyone register the first passkey", async () => {
    const stranger = browser();
    const options = await stranger.post({
      intent: "registerOptions",
      email: "john@pangalos.dev",
    });
    expect(options.status).toBe(200);

    acceptRegistration("first-cred");
    const verify = await stranger.post({
      intent: "registerVerify",
      credential: {},
    });
    expect(verify).toEqual({ status: 200, json: { data: { verified: true } } });
    expect(credentialIds()).toEqual(["first-cred"]);
  });

  it("refuses a signed-out stranger once a passkey exists", async () => {
    seedCredential();
    const stranger = browser();
    await expect(
      stranger.post({ intent: "registerOptions", email: "john@pangalos.dev" }),
    ).resolves.toEqual({
      status: 403,
      json: {
        error: {
          code: "SETUP_CODE_REQUIRED",
          message: "A setup code is required to add a passkey",
        },
      },
    });

    acceptRegistration("attacker-cred");
    const verify = await stranger.post({
      intent: "registerVerify",
      credential: {},
    });
    expect(verify.status).toBe(422);
    expect(credentialIds()).toEqual(["existing-cred"]);
  });

  it("does not accept a login challenge for registration", async () => {
    seedCredential();
    const stranger = browser();
    const login = await stranger.post({
      intent: "loginOptions",
      email: "john@pangalos.dev",
    });
    expect(login.status).toBe(200);

    acceptRegistration("attacker-cred");
    const verify = await stranger.post({
      intent: "registerVerify",
      credential: {},
    });
    expect(verify.status).toBe(422);
    expect(verifyRegistrationResponse).not.toHaveBeenCalled();
    expect(credentialIds()).toEqual(["existing-cred"]);
    expect(await stranger.isSignedIn()).toBe(false);
  });

  it("lets a signed-in admin add another passkey", async () => {
    seedCredential();
    const admin = browser(await signedInCookie());
    const options = await admin.post({ intent: "registerOptions" });
    expect(options.status).toBe(200);
    expect(options.json.data?.options?.user.name).toBe("john@pangalos.dev");

    acceptRegistration("second-cred");
    const verify = await admin.post({
      intent: "registerVerify",
      credential: {},
    });
    expect(verify.status).toBe(200);
    expect(credentialIds()).toEqual(["existing-cred", "second-cred"]);
  });

  it("rejects a wrong setup code", async () => {
    seedCredential();
    Object.assign(env, { PASSKEY_SETUP_SECRET: SETUP_SECRET });
    await expect(
      browser().post({ intent: "registerOptions", setupCode: "guess" }),
    ).resolves.toEqual({
      status: 403,
      json: { error: { code: "FORBIDDEN", message: "Invalid setup code" } },
    });
  });

  it("rejects any setup code when no setup secret is configured", async () => {
    seedCredential();
    const result = await browser().post({
      intent: "registerOptions",
      setupCode: "",
    });
    expect(result.status).toBe(403);
    const other = await browser().post({
      intent: "registerOptions",
      setupCode: "anything",
    });
    expect(other.json.error?.code).toBe("FORBIDDEN");
  });

  it("accepts the setup secret once", async () => {
    seedCredential();
    Object.assign(env, { PASSKEY_SETUP_SECRET: SETUP_SECRET });

    const device = browser();
    const options = await device.post({
      intent: "registerOptions",
      email: "john@pangalos.dev",
      setupCode: SETUP_SECRET,
    });
    expect(options.status).toBe(200);

    acceptRegistration("new-device-cred");
    const verify = await device.post({
      intent: "registerVerify",
      credential: {},
    });
    expect(verify.status).toBe(200);
    expect(credentialIds()).toEqual(["existing-cred", "new-device-cred"]);
    expect(await device.isSignedIn()).toBe(true);

    const reuse = await browser().post({
      intent: "registerOptions",
      setupCode: SETUP_SECRET,
    });
    expect(reuse.json.error).toEqual({
      code: "FORBIDDEN",
      message: "Invalid setup code",
    });
  });

  it("stops a setup-code registration if the code is used in between", async () => {
    seedCredential();
    Object.assign(env, { PASSKEY_SETUP_SECRET: SETUP_SECRET });
    const first = browser();
    const second = browser();
    for (const device of [first, second]) {
      const options = await device.post({
        intent: "registerOptions",
        setupCode: SETUP_SECRET,
      });
      expect(options.status).toBe(200);
    }

    acceptRegistration("first-device");
    expect(
      (await first.post({ intent: "registerVerify", credential: {} })).status,
    ).toBe(200);
    acceptRegistration("second-device");
    const late = await second.post({
      intent: "registerVerify",
      credential: {},
    });
    expect(late.json.error).toEqual({
      code: "FORBIDDEN",
      message: "Registration is no longer allowed",
    });
    expect(credentialIds()).toEqual(["existing-cred", "first-device"]);
  });

  it("stops a first-passkey registration once another one lands", async () => {
    const stranger = browser();
    const options = await stranger.post({ intent: "registerOptions" });
    expect(options.status).toBe(200);

    seedCredential();
    acceptRegistration("attacker-cred");
    const verify = await stranger.post({
      intent: "registerVerify",
      credential: {},
    });
    expect(verify.status).toBe(403);
    expect(credentialIds()).toEqual(["existing-cred"]);
  });
});

describe("email case", () => {
  it("signs in after registering with a mixed-case email", async () => {
    const device = browser();
    await device.post({
      intent: "registerOptions",
      email: " JOHN@Pangalos.dev ",
    });
    acceptRegistration("first-cred");
    await device.post({ intent: "registerVerify", credential: {} });

    expect(await device.isSignedIn()).toBe(true);
    expect(storedUser()?.email).toBe("john@pangalos.dev");
  });

  it("signs in with a mixed-case email", async () => {
    seedCredential();
    const device = browser();
    const options = await device.post({
      intent: "loginOptions",
      email: "JOHN@pangalos.dev",
    });
    expect(options.status).toBe(200);

    vi.mocked(verifyAuthenticationResponse).mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 1 },
    } as unknown as Awaited<ReturnType<typeof verifyAuthenticationResponse>>);
    const verify = await device.post({
      intent: "loginVerify",
      credential: { id: "existing-cred" },
    });
    expect(verify.status).toBe(200);
    expect(await device.isSignedIn()).toBe(true);
  });
});
