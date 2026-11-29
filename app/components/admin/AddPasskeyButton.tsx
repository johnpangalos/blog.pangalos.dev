import { useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { Button } from "react-aria-components";
import { passkey } from "../../lib/passkey";

// Registers another passkey (a security key, a phone over hybrid transport)
// for the signed-in admin. The session is what authorises it.
export default function AddPasskeyButton() {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const addPasskey = async () => {
    setWorking(true);
    setMessage(null);
    try {
      const regResult = await passkey.registerOptions();
      if (regResult.error) {
        setMessage(regResult.error.message);
        return;
      }

      const credential = await startRegistration({
        optionsJSON: regResult.data.options,
      });
      const verifyResult = await passkey.registerVerify(credential);
      if (verifyResult.error) {
        setMessage(verifyResult.error.message);
        return;
      }

      setMessage("Passkey added");
    } catch (err) {
      let message = "An error occurred";
      if (err instanceof Error && err.name === "NotAllowedError") {
        message = "Passkey operation was cancelled";
      } else if (err instanceof Error && err.message) {
        message = err.message;
      }
      setMessage(message);
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="relative">
      <Button
        onPress={addPasskey}
        isDisabled={working}
        className="rounded bg-stone-200 px-3 py-1 text-sm hover:bg-stone-300 disabled:opacity-50 dark:bg-stone-700 dark:hover:bg-stone-600"
      >
        Add passkey
      </Button>
      {message && (
        <p
          role="status"
          className="absolute right-0 mt-1 whitespace-nowrap text-sm text-stone-600 dark:text-stone-300"
        >
          {message}
        </p>
      )}
    </div>
  );
}
