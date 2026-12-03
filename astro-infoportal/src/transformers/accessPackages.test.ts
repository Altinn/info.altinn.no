import { t } from "@i18n/index";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  getResource: vi.fn(),
  getRoles: vi.fn(),
  getAccessPackages: vi.fn(),
}));

vi.mock("../api/altinn/client", () => client);

const packageUrn = "urn:altinn:accesspackage:regnskapsforer";
const roleUrn = "urn:altinn:rolecode:a0293";
const erRoleUrn = "urn:altinn:rolecode:dagl";
const altinn3RoleUrn = "urn:altinn:rolecode:priv";
const unknownRoleUrn = "urn:altinn:rolecode:ukjent";

const erRolesHtml =
  t("schema.withErRoles.aboveList", "nb") + "<ul><li>Daglig leder (nb)</ul>";
const packagesThenErRolesHtml =
  t("schema.withErRoles.accessPackages", "nb") +
  "<ul><li>Regnskapsfører (nb)</ul>" +
  t("schema.withAccessPackages.belowList", "nb") +
  t("schema.withErRoles.belowAccessPackages", "nb") +
  "<ul><li>Daglig leder (nb)</ul>";

function subjects(...entries: Array<[type: string, urn: string]>) {
  return { data: entries.map(([type, urn]) => ({ type, urn })) };
}

let hideAltinnRoles: string | undefined;

// The transformer keeps the metadata translations in module state, so each
// test loads a fresh copy of it, along with a fresh env.
async function accessHtml(
  resource: ReturnType<typeof subjects>,
  formOrService: "form" | "service" | null = null,
) {
  client.getResource.mockResolvedValue(resource);
  vi.resetModules();
  const { env } = await import("cloudflare:workers");
  env.HIDE_ALTINN_ROLES = hideAltinnRoles;
  const { getAccessPackagesHtml } = await import("./accessPackages");
  return getAccessPackagesHtml("some-resource", undefined, "nb", formOrService);
}

beforeEach(() => {
  client.getAccessPackages.mockImplementation(async (_host, locale) => [
    {
      areas: [
        {
          packages: [{ urn: packageUrn, name: `Regnskapsfører (${locale})` }],
        },
      ],
    },
  ]);
  client.getRoles.mockImplementation(async (_host, locale) => [
    {
      urn: roleUrn,
      legacyUrn: null,
      name: `Algetestdata (${locale})`,
      provider: { code: "sys-altinn2" },
    },
    {
      urn: "urn:altinn:external-role:ccr:daglig-leder",
      legacyUrn: erRoleUrn,
      name: `Daglig leder (${locale})`,
      provider: { code: "sys-ccr" },
    },
    {
      urn: altinn3RoleUrn,
      legacyUrn: null,
      name: `Privatperson (${locale})`,
      provider: { code: "sys-altinn3" },
    },
  ]);
});

afterEach(() => {
  hideAltinnRoles = undefined;
  vi.clearAllMocks();
});

describe("getAccessPackagesHtml with HIDE_ALTINN_ROLES off", () => {
  it("lists both the access packages and the old Altinn roles", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:accesspackage", packageUrn],
        ["urn:altinn:rolecode", roleUrn],
      ),
    );

    expect(html).toContain("<li>Regnskapsfører (nb)");
    expect(html).toContain(t("schema.withAccessPackages.betweenLists", "nb"));
    expect(html).toContain("<li>Algetestdata (nb)");
  });

  it("lists only the access packages when there are no roles", async () => {
    const html = await accessHtml(
      subjects(["urn:altinn:accesspackage", packageUrn]),
    );

    expect(html).toBe(
      t("schema.withAccessPackages.aboveLists", "nb") +
        "<ul><li>Regnskapsfører (nb)</ul>" +
        t("schema.withAccessPackages.belowList", "nb"),
    );
  });

  it("lists the old Altinn roles when there are no access packages", async () => {
    const html = await accessHtml(subjects(["urn:altinn:rolecode", roleUrn]));

    expect(html).toContain(t("schema.withRolesOnly.aboveList", "nb"));
    expect(html).toContain("<li>Algetestdata (nb)");
  });

  it("lists the Enhetsregisteret roles and the Altinn 2 roles, and no others", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:accesspackage", packageUrn],
        ["urn:altinn:rolecode", roleUrn],
        ["urn:altinn:rolecode", erRoleUrn],
        ["urn:altinn:rolecode", altinn3RoleUrn],
        ["urn:altinn:rolecode", unknownRoleUrn],
      ),
    );

    expect(html).toBe(
      packagesThenErRolesHtml +
        t("schema.withErRoles.altinn2Roles", "nb") +
        "<ul><li>Algetestdata (nb)</ul>",
    );
  });

  it("lists the Enhetsregisteret roles below the access packages", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:accesspackage", packageUrn],
        ["urn:altinn:rolecode", erRoleUrn],
        ["urn:altinn:rolecode", altinn3RoleUrn],
      ),
    );

    expect(html).toBe(packagesThenErRolesHtml);
  });

  it("says form or service above the Enhetsregisteret roles as the page does", async () => {
    const packagesAndErRole = subjects(
      ["urn:altinn:accesspackage", packageUrn],
      ["urn:altinn:rolecode", erRoleUrn],
    );

    const form = await accessHtml(packagesAndErRole, "form");
    const service = await accessHtml(packagesAndErRole, "service");

    expect(form).toContain("direkte tilgang til dette skjemaet:");
    expect(form).not.toContain("denne tjenesten");
    expect(service).toContain(
      t("schema.withErRoles.belowAccessPackages.service", "nb"),
    );
    expect(service).toContain("direkte tilgang til denne tjenesten:");
  });

  it("lists the Enhetsregisteret roles and the Altinn 2 roles when there are no access packages", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:rolecode", erRoleUrn],
        ["urn:altinn:rolecode", roleUrn],
      ),
    );

    expect(html).toBe(
      erRolesHtml +
        t("schema.withErRoles.singleService", "nb") +
        t("schema.withErRoles.altinn2Roles", "nb") +
        "<ul><li>Algetestdata (nb)</ul>",
    );
  });

  it("lists the Enhetsregisteret roles when they are the only roles", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:rolecode", erRoleUrn],
        ["urn:altinn:rolecode", altinn3RoleUrn],
      ),
    );

    expect(html).toBe(
      erRolesHtml + t("schema.withErRoles.singleService", "nb"),
    );
  });

  it("shows the fixed text when there are neither Enhetsregisteret nor Altinn 2 roles", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:rolecode", altinn3RoleUrn],
        ["urn:altinn:rolecode", unknownRoleUrn],
      ),
    );

    expect(html).toBe(t("schema.withoutAccessPackages", "nb"));
  });
});

describe("getAccessPackagesHtml with HIDE_ALTINN_ROLES on", () => {
  beforeEach(() => {
    hideAltinnRoles = "true";
  });

  it("lists the access packages but not the old Altinn roles", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:accesspackage", packageUrn],
        ["urn:altinn:rolecode", roleUrn],
      ),
    );

    expect(html).toBe(
      t("schema.withAccessPackages.aboveLists", "nb") +
        "<ul><li>Regnskapsfører (nb)</ul>" +
        t("schema.withAccessPackages.belowList", "nb"),
    );
  });

  it("shows the fixed text when the resource has only roles", async () => {
    const html = await accessHtml(subjects(["urn:altinn:rolecode", roleUrn]));

    expect(html).toBe(t("schema.withoutAccessPackages", "nb"));
  });

  it("still lists the Enhetsregisteret roles", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:accesspackage", packageUrn],
        ["urn:altinn:rolecode", erRoleUrn],
        ["urn:altinn:rolecode", roleUrn],
      ),
    );

    expect(html).toBe(packagesThenErRolesHtml);
  });

  it("lists only the Enhetsregisteret roles when there are no access packages", async () => {
    const html = await accessHtml(
      subjects(
        ["urn:altinn:rolecode", erRoleUrn],
        ["urn:altinn:rolecode", roleUrn],
      ),
    );

    expect(html).toBe(
      erRolesHtml + t("schema.withErRoles.singleService", "nb"),
    );
  });

  it("says nothing about a transition period", async () => {
    const keys = [
      "schema.withAccessPackages.belowList",
      "schema.withoutAccessPackages",
      "schema.withErRoles.aboveList",
      "schema.withErRoles.accessPackages",
      "schema.withErRoles.belowAccessPackages",
      "schema.withErRoles.belowAccessPackages.service",
      "schema.withErRoles.singleService",
    ] as const;
    for (const locale of ["nb", "nn", "en"] as const) {
      for (const key of keys) {
        expect(t(key, locale)).not.toMatch(/overgangsperiode|transition/i);
      }
    }
  });
});
