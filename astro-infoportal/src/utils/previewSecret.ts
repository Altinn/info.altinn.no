// The secret is the culture's update time in Umbraco, in Unix milliseconds. It need not
// match the Delivery API's updateDate exactly, so a small difference is accepted.
const ALLOWED_DIFFERENCE_MS = 100;

export function isWellFormedPreviewSecret(
  secret: string | null,
): secret is string {
  return secret !== null && /^\d{1,15}$/.test(secret);
}

export function previewSecretMatches(
  secret: string | null,
  contentUpdateDate: string | undefined,
): boolean {
  if (!isWellFormedPreviewSecret(secret) || !contentUpdateDate) return false;

  const updatedAt = new Date(contentUpdateDate).getTime();
  if (Number.isNaN(updatedAt)) return false;

  return Math.abs(updatedAt - Number(secret)) <= ALLOWED_DIFFERENCE_MS;
}
