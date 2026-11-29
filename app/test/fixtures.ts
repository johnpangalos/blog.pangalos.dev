import { env } from "cloudflare:workers";
import { commitSession, getSession } from "../lib/auth.server";

// In-memory stand-in for a KV namespace. Like KV, it rejects keys over 512
// bytes, so a test fails if code sends an unbounded cookie value to KV.
export function createKVFake() {
  const store = new Map<string, string>();
  const checkKey = (key: string) => {
    if (key.length > 512) throw new Error("KV key too long");
  };
  const kv = {
    store,
    async get(key: string) {
      checkKey(key);
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      checkKey(key);
      store.set(key, value);
    },
    async delete(key: string) {
      checkKey(key);
      store.delete(key);
    },
  };
  return kv as unknown as KVNamespace & { store: Map<string, string> };
}

// Returns the Set-Cookie pair (`__session=<id>`) for a logged-in admin session.
export async function signedInCookie(): Promise<string> {
  const session = await getSession(new Request("http://localhost/"));
  session.set("email", "john@pangalos.dev");
  const setCookie = await commitSession(session);
  return setCookie.split(";")[0];
}

// Points the session binding at a fresh fake. Call before any session use.
export function installSessionKV(): ReturnType<typeof createKVFake> {
  const kv = createKVFake();
  Object.assign(env, { BLOG_PANGALOS_SESSION: kv });
  return kv;
}
