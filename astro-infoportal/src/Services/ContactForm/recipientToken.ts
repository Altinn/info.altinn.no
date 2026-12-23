import { isEmailAddress } from "./emailAddress";

// The contact page carries its recipient as a token, so the form can be sent without asking Umbraco for the
// address. AES-GCM keeps the address out of the page and makes a token for any other address impossible to forge.
// The token also carries when it was made, so a token for an address an editor has since changed stops working.

const IV_BYTES = 12;
const PURPOSE = new TextEncoder().encode("contact-form-recipient");

export interface RecipientToken {
  recipient: string;
  /** Milliseconds since the epoch. */
  issuedAt: number;
}

interface TokenPayload {
  to: string;
  iat: number;
}

/**
 * Encrypts the recipient with the first of the comma-separated base64 keys. The rest are older keys that
 * {@link readRecipientToken} still accepts, so pages cached or snapshotted before a key change keep working.
 */
export async function createRecipientToken(
  recipient: string,
  keys: string,
  issuedAt: number = Date.now(),
): Promise<string> {
  if (!isEmailAddress(recipient)) {
    throw new Error("The recipient is not one email address.");
  }
  const [key] = await importKeys(keys);
  if (!key) {
    throw new Error("No contact form token key is configured.");
  }

  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: PURPOSE },
    key,
    new TextEncoder().encode(
      JSON.stringify({ to: recipient, iat: issuedAt } satisfies TokenPayload),
    ),
  );

  return toBase64Url(concat(iv, new Uint8Array(encrypted)));
}

/**
 * The recipient in the token and when the token was made, or null when no configured key made it or it has been
 * changed. Throws when a configured key is not a base64 AES key.
 */
export async function readRecipientToken(
  token: string,
  keys: string,
): Promise<RecipientToken | null> {
  const bytes = fromBase64Url(token);
  if (!bytes || bytes.length <= IV_BYTES) {
    return null;
  }

  for (const key of await importKeys(keys)) {
    const payload = await decrypt(bytes, key);
    if (payload !== null) {
      return toRecipientToken(payload);
    }
  }

  return null;
}

async function decrypt(
  bytes: Uint8Array,
  key: CryptoKey,
): Promise<string | null> {
  try {
    const decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes.subarray(0, IV_BYTES),
        additionalData: PURPOSE,
      },
      key,
      bytes.subarray(IV_BYTES),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return null;
  }
}

function toRecipientToken(payload: string): RecipientToken | null {
  try {
    const { to, iat } = JSON.parse(payload) as Partial<TokenPayload>;
    return typeof to === "string" && Number.isFinite(iat)
      ? { recipient: to, issuedAt: iat as number }
      : null;
  } catch {
    return null;
  }
}

function importKeys(keys: string): Promise<CryptoKey[]> {
  const rawKeys = keys
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);

  return Promise.all(
    rawKeys.map((key) =>
      crypto.subtle.importKey(
        "raw",
        fromBase64(key),
        { name: "AES-GCM" },
        false,
        ["encrypt", "decrypt"],
      ),
    ),
  );
}

function concat(first: Uint8Array, second: Uint8Array): Uint8Array {
  const result = new Uint8Array(first.length + second.length);
  result.set(first);
  result.set(second, first.length);
  return result;
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  try {
    return fromBase64(value.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    // A length that no base64 string has, such as a single character.
    return null;
  }
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(
    atob(value.padEnd(Math.ceil(value.length / 4) * 4, "=")),
    (c) => c.charCodeAt(0),
  );
}
