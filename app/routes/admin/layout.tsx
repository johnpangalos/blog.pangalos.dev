import { Outlet, redirect } from "react-router";
import { isAuthenticated } from "../../lib/auth.server";
import type { Route } from "./+types/layout";

export const middleware: Route.MiddlewareFunction[] = [
  async ({ request }) => {
    if (!(await isAuthenticated(request))) {
      throw redirect("/admin/login");
    }
  },
];

// Without a loader, client navigations between admin pages never call the
// server, so the middleware above would only run on full page loads.
export function loader() {
  return null;
}

export default function AdminLayout() {
  return <Outlet />;
}
