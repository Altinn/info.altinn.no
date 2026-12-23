// Compares SHA-256 digests in constant time, so the response time says nothing about how much of the token matched.
export async function isAuthorizedPurge(
  authorizationHeader: string | null,
  expectedToken: string | undefined,
): Promise<boolean> {
  if (!expectedToken || !authorizationHeader?.startsWith("Bearer "))
    return false;
  const given = authorizationHeader.slice("Bearer ".length).trim();
  const [givenDigest, expectedDigest] = await Promise.all([
    sha256(given),
    sha256(expectedToken.trim()),
  ]);
  return bytesEqual(givenDigest, expectedDigest);
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ (b[i] ?? 0);
  return difference === 0;
}
