import { redirect } from "react-router";
import { destroySession, getSession } from "../../lib/auth.server";
import type { Route } from "./+types/logout";

export async function action({ request }: Route.ActionArgs) {
  const session = await getSession(request);
  throw redirect("/admin/login", {
    headers: { "Set-Cookie": await destroySession(session) },
  });
}
