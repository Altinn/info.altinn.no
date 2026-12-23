// One address, without the characters that would make a header hold a display name or a list of addresses.
const EMAIL_ADDRESS_PATTERN =
  /^[^\s@<>,;"()[\]\\]+@[^\s@<>,;"()[\]\\]+\.[^\s@<>,;"()[\]\\]+$/;

export function isEmailAddress(value: string): boolean {
  return (
    EMAIL_ADDRESS_PATTERN.test(value) && value.split("@").every(hasNoStrayDots)
  );
}

// .NET's MailAddress, which Umbraco checked with, rejects these too.
function hasNoStrayDots(part: string): boolean {
  return !part.startsWith(".") && !part.endsWith(".") && !part.includes("..");
}
