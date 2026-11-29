import { redirect } from "react-router";
import { destroySession, getSession } from "../../lib/auth.server";
import type { Route } from "./+types/logout";

// Only POST logs out. A GET must not touch the session, so this loader never
// reads or destroys it.
export async function loader() {
  throw new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export async function action({ request }: Route.ActionArgs) {
  const session = await getSession(request);
  throw redirect("/admin/login", {
    headers: { "Set-Cookie": await destroySession(session) },
  });
}
