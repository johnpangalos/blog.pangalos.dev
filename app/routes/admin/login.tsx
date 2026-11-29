import { redirect } from "react-router";
import LoginForm from "../../components/admin/LoginForm";
import { isAuthenticated } from "../../lib/auth.server";
import type { Route } from "./+types/login";

export function meta() {
  return [{ title: "Admin Login" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  if (await isAuthenticated(request)) {
    throw redirect("/admin");
  }
  return null;
}

export default function AdminLogin() {
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <h1 className="mb-8 text-center font-display text-3xl font-bold">
        Admin Login
      </h1>
      <LoginForm />
    </div>
  );
}
