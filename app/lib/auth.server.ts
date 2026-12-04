import { env } from "cloudflare:workers";
import type { AuthenticatorTransportFuture } from "@simplewebauthn/server";
import { createSessionStorage } from "react-router";

export const ADMIN_EMAIL = "john@pangalos.dev";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export interface StoredCredential {
  credentialId: string;
  publicKey: number[];
  counter: number;
  transports?: AuthenticatorTransportFuture[];
}

export interface UserRecord {
  email: string;
  credentials: StoredCredential[];
}

type SessionData = {
  email: string;
  // Login and registration challenges live under separate keys, so a
  // challenge issued for one ceremony can never complete the other.
  challenge: string;
  challengeEmail: string;
  registrationChallenge: string;
  // Why registerOptions let this session register (see passkey.ts), checked
  // again at registerVerify.
  registrationGrant: string;
};

function randomSessionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Session ids come from the cookie, which is unsigned when SESSION_SECRET is
// unset, so anything else must never reach KV (a long key throws a 500).
// Ids in the old 16-hex format fail this check and read as signed out.
function isValidSessionId(id: string): boolean {
  return /^[0-9a-f]{32}$/.test(id);
}

function kvExpiration(expires?: Date): KVNamespacePutOptions {
  if (!expires) return {};
  return { expiration: Math.floor(expires.getTime() / 1000) };
}

function createKVSessionStorage(kv: KVNamespace, secrets?: string[]) {
  return createSessionStorage<SessionData>({
    cookie: {
      name: "__session",
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: import.meta.env.PROD,
      maxAge: SESSION_MAX_AGE,
      secrets,
    },
    async createData(data, expires) {
      const id = randomSessionId();
      await kv.put(id, JSON.stringify(data), kvExpiration(expires));
      return id;
    },
    async readData(id) {
      if (!isValidSessionId(id)) return null;
      const data = await kv.get(id);
      if (!data) return null;
      return JSON.parse(data);
    },
    async updateData(id, data, expires) {
      if (!isValidSessionId(id)) return;
      await kv.put(id, JSON.stringify(data), kvExpiration(expires));
    },
    async deleteData(id) {
      if (!isValidSessionId(id)) return;
      await kv.delete(id);
    },
  });
}

type SessionStorage = ReturnType<typeof createKVSessionStorage>;

let sessionStorage: SessionStorage | undefined;

function getSessionStorage(): SessionStorage {
  if (sessionStorage) return sessionStorage;

  let secrets: string[] | undefined;
  if (env.SESSION_SECRET) secrets = [env.SESSION_SECRET];

  sessionStorage = createKVSessionStorage(env.BLOG_PANGALOS_SESSION, secrets);
  return sessionStorage;
}

// React Router keeps a cookie's id even when readData rejects it, so an invalid
// id would be committed back unchanged and never replaced. Start fresh instead.
export async function getSession(request: Request) {
  const storage = getSessionStorage();
  const session = await storage.getSession(request.headers.get("Cookie"));
  if (isValidSessionId(session.id)) return session;
  return storage.getSession(null);
}

export function commitSession(session: Awaited<ReturnType<typeof getSession>>) {
  return getSessionStorage().commitSession(session, {
    maxAge: SESSION_MAX_AGE,
  });
}

export function destroySession(
  session: Awaited<ReturnType<typeof getSession>>,
) {
  return getSessionStorage().destroySession(session);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAllowedEmail(email: string): boolean {
  return normalizeEmail(email) === ADMIN_EMAIL;
}

export async function getUser(kv: KVNamespace): Promise<UserRecord | null> {
  const data = await kv.get(`user:${ADMIN_EMAIL}`);
  if (!data) return null;
  return JSON.parse(data);
}

export async function saveUser(
  kv: KVNamespace,
  user: UserRecord,
): Promise<void> {
  await kv.put(`user:${ADMIN_EMAIL}`, JSON.stringify(user));
}

export function isAdminSession(
  session: Awaited<ReturnType<typeof getSession>>,
): boolean {
  return session.get("email") === ADMIN_EMAIL;
}

export async function isAuthenticated(request: Request): Promise<boolean> {
  return isAdminSession(await getSession(request));
}

export function getHostname(request: Request): string {
  return new URL(request.url).hostname;
}

export function getOrigin(request: Request): string {
  return new URL(request.url).origin;
}
