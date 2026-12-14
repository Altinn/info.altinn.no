import { UMB_AUTH_CONTEXT } from "@umbraco-cms/backoffice/auth";

const GUIDES_URL = "/umbraco/management/api/v1/editor-guides";

let guidesOnLoad;

export async function fetchEditorGuides(host) {
  const auth = await host.getContext(UMB_AUTH_CONTEXT);
  const token = await auth.getLatestToken();
  const response = await fetch(GUIDES_URL, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Kunne ikke hente veiledningene (status ${response.status}).`);
  }
  return response.json();
}

export async function fetchEditorGuidePreview(host, markup, signal) {
  const auth = await host.getContext(UMB_AUTH_CONTEXT);
  const token = await auth.getLatestToken();
  const response = await fetch(`${GUIDES_URL}/preview`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ markup }),
    signal,
  });
  if (!response.ok) {
    throw new Error(`Kunne ikke lage forhåndsvisningen (status ${response.status}).`);
  }
  return response.json();
}

// Only the help menu item uses this. A condition that waits for it would keep the dashboard from opening first, as the
// section picks its first dashboard before the request completes.
export function editorGuidesOnLoad(host) {
  guidesOnLoad ??= fetchEditorGuides(host).catch(() => {
    guidesOnLoad = undefined;
    return { guides: [] };
  });
  return guidesOnLoad;
}
