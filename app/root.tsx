import { RouterProvider } from "react-aria-components";
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useHref,
  useNavigate,
  useRouteLoaderData,
} from "react-router";
import type { Route } from "./+types/root";
import ThemeToggle from "./components/ThemeToggle";
import { SITE_TITLE } from "./lib/site";
import "./styles/global.css";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico" },
  { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
  {
    rel: "icon",
    type: "image/png",
    sizes: "32x32",
    href: "/favicon-32x32.png",
  },
  {
    rel: "icon",
    type: "image/png",
    sizes: "16x16",
    href: "/favicon-16x16.png",
  },
  { rel: "manifest", href: "/site.webmanifest" },
];

function getThemeCookie(request: Request): string {
  const cookie = request.headers.get("Cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)theme=([^;]+)/);
  if (match && match[1] === "dark") return "dark";
  return "light";
}

export function loader({ request }: Route.LoaderArgs) {
  return { theme: getThemeCookie(request) };
}

export function meta({ error }: Route.MetaArgs) {
  if (isRouteErrorResponse(error) && error.status === 404) {
    return [{ title: `Page not found - ${SITE_TITLE}` }];
  }
  if (error) return [{ title: `Error - ${SITE_TITLE}` }];
  return [{ title: SITE_TITLE }];
}

export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  const navigate = useNavigate();

  let theme = "light";
  if (data?.theme === "dark") theme = "dark";

  let htmlClassName: string | undefined;
  if (theme === "dark") htmlClassName = "dark";

  return (
    <html lang="en" className={htmlClassName}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="text-stone-900 dark:bg-stone-900 dark:text-white">
        <RouterProvider navigate={navigate} useHref={useHref}>
          <div className="m-auto h-full max-w-2xl px-4 md:px-0">
            <nav className="flex items-center justify-between border-b-2 pt-4 lg:pt-10">
              <Link
                to="/"
                className="font-display text-2xl font-extrabold text-fuchsia-700 dark:text-fuchsia-500"
              >
                blog.pangalos.dev
              </Link>
              <ThemeToggle initialTheme={theme} />
            </nav>
            <main>{children}</main>
          </div>
        </RouterProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      message = "404";
      details = "The requested page could not be found.";
    } else {
      message = "Error";
      details = error.statusText || details;
    }
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <div className="pb-20 pt-10">
      <h1 className="font-display text-4xl font-bold text-amber-600 dark:text-amber-500">
        {message}
      </h1>
      <p className="pt-4">{details}</p>
      {stack && (
        <pre className="mt-4 w-full overflow-x-auto p-4 text-sm">
          <code>{stack}</code>
        </pre>
      )}
    </div>
  );
}
