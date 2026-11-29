import { useState } from "react";
import { useNavigate } from "react-router";
import {
  startRegistration,
  startAuthentication,
} from "@simplewebauthn/browser";
import { Button, TextField, Input, Label } from "react-aria-components";
import { passkey } from "../../lib/passkey";

export default function LoginForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const [needsSetupCode, setNeedsSetupCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showSuccess = (msg: string) => {
    setError(null);
    setSuccess(msg);
  };

  const showError = (msg: string) => {
    setSuccess(null);
    setError(msg);
  };

  // Signs in with an existing passkey. Returns false when there is none this
  // browser can use here, so the caller should register one instead.
  const signIn = async (trimmed: string): Promise<boolean> => {
    const loginResult = await passkey.loginOptions(trimmed);

    if (loginResult.error) {
      if (loginResult.error.code === "NOT_FOUND") {
        showSuccess("No passkey found. Registering a new one...");
        return false;
      }
      showError(loginResult.error.message || "Login failed");
      return true;
    }

    showSuccess("Tap your passkey to sign in...");

    try {
      const credential = await startAuthentication({
        optionsJSON: loginResult.data.options,
      });
      const verifyResult = await passkey.loginVerify(credential);

      if (verifyResult.error) {
        showError(verifyResult.error.message || "Authentication failed");
        return true;
      }

      showSuccess("Authenticated! Redirecting...");
      navigate("/admin");
      return true;
    } catch (authErr: any) {
      if (authErr.name !== "NotAllowedError") {
        throw authErr;
      }
      showSuccess("No passkey found for this domain. Registering a new one...");
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmed = email.trim();
    if (!trimmed) {
      showError("Please enter your email");
      return;
    }

    const code = setupCode.trim();
    if (needsSetupCode && !code) {
      showError("Please enter the setup code");
      return;
    }

    setSubmitting(true);

    try {
      // With a setup code the login prompt already failed, so go straight
      // to registration instead of asking for a passkey again.
      if (!code && (await signIn(trimmed))) {
        return;
      }

      const regResult = await passkey.registerOptions(
        trimmed,
        code || undefined,
      );

      if (regResult.error) {
        if (regResult.error.code === "SETUP_CODE_REQUIRED") {
          setNeedsSetupCode(true);
          showError(
            "No passkey for this device. Enter the setup code to add one.",
          );
          return;
        }
        showError(regResult.error.message || "Registration failed");
        return;
      }

      showSuccess("Create your passkey...");

      const credential = await startRegistration({
        optionsJSON: regResult.data.options,
      });
      const verifyResult = await passkey.registerVerify(credential);

      if (verifyResult.error) {
        showError(verifyResult.error.message || "Registration failed");
        return;
      }

      showSuccess("Passkey registered! Redirecting...");
      navigate("/admin");
    } catch (err: any) {
      if (err.name === "NotAllowedError") {
        showError("Passkey operation was cancelled");
      } else {
        showError(err.message || "An error occurred");
      }
    } finally {
      setSubmitting(false);
    }
  };

  let submitLabel = "Continue with Passkey";
  if (submitting) submitLabel = "Working...";

  return (
    <>
      <form onSubmit={handleSubmit}>
        <TextField type="email" isRequired value={email} onChange={setEmail}>
          <Label className="mb-2 block text-sm font-medium">Email</Label>
          <Input className="mb-4 w-full rounded border border-stone-300 bg-white px-3 py-2 text-stone-900 focus:border-fuchsia-500 focus:outline-none focus:ring-1 focus:ring-fuchsia-500 dark:border-stone-600 dark:bg-stone-800 dark:text-white" />
        </TextField>
        {needsSetupCode && (
          <TextField
            type="password"
            isRequired
            value={setupCode}
            onChange={setSetupCode}
          >
            <Label className="mb-2 block text-sm font-medium">Setup code</Label>
            <Input
              autoComplete="off"
              className="mb-4 w-full rounded border border-stone-300 bg-white px-3 py-2 text-stone-900 focus:border-fuchsia-500 focus:outline-none focus:ring-1 focus:ring-fuchsia-500 dark:border-stone-600 dark:bg-stone-800 dark:text-white"
            />
          </TextField>
        )}
        <Button
          type="submit"
          isDisabled={submitting}
          className="w-full rounded bg-fuchsia-700 px-4 py-2 font-medium text-white hover:bg-fuchsia-800 disabled:opacity-50 dark:bg-fuchsia-600 dark:hover:bg-fuchsia-700"
        >
          {submitLabel}
        </Button>
      </form>

      {success && (
        <div className="mt-4 rounded bg-green-100 p-3 text-center text-sm text-green-700 dark:bg-green-900 dark:text-green-300">
          {success}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded bg-red-100 p-3 text-center text-sm text-red-700 dark:bg-red-900 dark:text-red-300">
          {error}
        </div>
      )}
    </>
  );
}
