/**
 * Reads a numeric environment variable. Only a missing or empty value gives the fallback, so 0 stays 0. A value that
 * is not a number of 0 or more also gives the fallback, and is logged.
 */
export function numberSetting(
  name: string,
  value: string | undefined,
  fallback: number,
): number {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }
  const number = Number(value);
  if (Number.isFinite(number) && number >= 0) {
    return number;
  }
  console.error(`[contactform] ${name} is not a number of 0 or more: ${value}`);
  return fallback;
}
