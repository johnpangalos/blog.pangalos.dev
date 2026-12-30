/** Decode base64 (as returned by the GitHub API) to a UTF-8 string. */
export function decodeBase64(encoded: string): string {
  const binary = atob(encoded.replace(/\s/g, ""));
  return new TextDecoder().decode(
    Uint8Array.from(binary, (c) => c.charCodeAt(0)),
  );
}

/** Encode a string as UTF-8 base64, as the GitHub API expects. */
export function encodeBase64(text: string): string {
  const binary = new TextEncoder()
    .encode(text)
    .reduce((acc, byte) => acc + String.fromCharCode(byte), "");
  return btoa(binary);
}
