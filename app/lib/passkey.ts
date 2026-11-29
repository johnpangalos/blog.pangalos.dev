import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";

export type PasskeyErrorCode =
  | "BAD_REQUEST"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "SETUP_CODE_REQUIRED"
  | "UNPROCESSABLE_CONTENT";

type Result<T> =
  | { data: T; error?: undefined }
  | { data?: undefined; error: { code: PasskeyErrorCode; message: string } };

async function call<T>(body: Record<string, unknown>): Promise<Result<T>> {
  const res = await fetch("/admin/passkey", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json: unknown = await res.json().catch(() => null);
  if (!json) {
    throw new Error(`Request failed (${res.status})`);
  }
  return json as Result<T>;
}

export const passkey = {
  loginOptions: (email: string) =>
    call<{ options: PublicKeyCredentialRequestOptionsJSON }>({
      intent: "loginOptions",
      email,
    }),
  loginVerify: (credential: AuthenticationResponseJSON) =>
    call<{ verified: true }>({ intent: "loginVerify", credential }),
  // A signed-in admin can omit both arguments. Signed out, registration needs
  // a setup code once a passkey exists.
  registerOptions: (email?: string, setupCode?: string) =>
    call<{ options: PublicKeyCredentialCreationOptionsJSON }>({
      intent: "registerOptions",
      email,
      setupCode,
    }),
  registerVerify: (credential: RegistrationResponseJSON) =>
    call<{ verified: true }>({ intent: "registerVerify", credential }),
};
