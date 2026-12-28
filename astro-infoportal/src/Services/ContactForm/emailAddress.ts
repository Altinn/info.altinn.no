// One address, without the characters that would make a header hold a display name or a list of addresses. Each part
// is checked on its own, so the time taken grows only with the length of the address.
const ADDRESS_PART_PATTERN = /^[^\s@<>,;"()[\]\\]+$/;

export function isEmailAddress(value: string): boolean {
  const parts = value.split("@");
  return (
    parts.length === 2 && parts.every(isAddressPart) && parts[1].includes(".")
  );
}

// .NET's MailAddress, which Umbraco checked with, rejects stray dots too.
function isAddressPart(part: string): boolean {
  return (
    ADDRESS_PART_PATTERN.test(part) &&
    !part.startsWith(".") &&
    !part.endsWith(".") &&
    !part.includes("..")
  );
}
