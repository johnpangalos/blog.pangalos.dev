import { Button } from "react-aria-components";
import { Form } from "react-router";

export default function LogoutButton() {
  return (
    <Form method="post" action="/admin/logout">
      <Button
        type="submit"
        className="rounded bg-stone-200 px-3 py-1 text-sm hover:bg-stone-300 dark:bg-stone-700 dark:hover:bg-stone-600"
      >
        Logout
      </Button>
    </Form>
  );
}
