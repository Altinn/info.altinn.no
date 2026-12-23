// One address, without the characters that would make a header hold a display name or a list of addresses.
const EMAIL_ADDRESS_PATTERN =
  /^[^\s@<>,;"()[\]\\]+@[^\s@<>,;"()[\]\\]+\.[^\s@<>,;"()[\]\\]+$/;

export function isEmailAddress(value: string): boolean {
  return EMAIL_ADDRESS_PATTERN.test(value);
}
