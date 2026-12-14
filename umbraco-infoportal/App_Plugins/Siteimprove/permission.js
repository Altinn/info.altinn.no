// The verb must match SiteimprovePermissions.ContentAssistant, which the server checks the same way: among the
// default permissions of the user's groups, not the granular ones on single documents.
export const CONTENT_ASSISTANT_PERMISSION = "Infoportal.Siteimprove.ContentAssistant";

export function allowsContentAssistant(permissions) {
    return Array.isArray(permissions) && permissions.includes(CONTENT_ASSISTANT_PERMISSION);
}
