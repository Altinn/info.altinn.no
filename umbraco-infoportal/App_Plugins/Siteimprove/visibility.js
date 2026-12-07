// Adapted from Siteimprove's Umbraco 17 plugin, under its MIT license in Siteimprove/LICENSE.
const MODAL_ATTRIBUTE = "data-siteimprove-non-content-modal";
const ACTIVE_ATTRIBUTE = "data-siteimprove-document-active";

export function initializeVisibility() {
    if (document.querySelector("style[data-siteimprove-visibility]")) return;
    const style = document.createElement("style");
    style.dataset.siteimproveVisibility = "";
    // Scope both the launcher and an already-open panel to a document workspace.
    style.textContent = `html:not([${ACTIVE_ATTRIBUTE}]) .si-toggle-container,
        html:not([${ACTIVE_ATTRIBUTE}]) .si-iframe-container,
        html[${MODAL_ATTRIBUTE}] .si-toggle-container,
        html[${MODAL_ATTRIBUTE}] .si-iframe-container { display: none !important; }`;
    document.head.appendChild(style);
}

export function setDocumentVisibility(visible) {
    initializeVisibility();
    document.documentElement.toggleAttribute(ACTIVE_ATTRIBUTE, visible);
}

export function setWorkspaceModalVisibility(modals) {
    initializeVisibility();
    // The innermost workspace determines whether the overlay has content to inspect.
    const workspace = [...modals].reverse().find(modal => modal.alias?.toString() === "Umb.Modal.Workspace");
    document.documentElement.toggleAttribute(MODAL_ATTRIBUTE,
        !!workspace && workspace.data?.entityType !== "document");
}

// Outside prod, the findings are about the public site's page at the same path, not this environment's. The
// launcher is Siteimprove's markup in this document, so it can be marked, while the panel is their cross-origin iframe.
export function setSourceLabel(host) {
    document.querySelector("style[data-siteimprove-source]")?.remove();
    if (!host) return;
    const style = document.createElement("style");
    style.dataset.siteimproveSource = "";
    style.textContent = `html .si-toggle-container .si-smallbox { box-shadow: 0 0 0 3px #d97706, 0 1px 3px #00000080; }
        html .si-toggle-container::after {
            content: ${JSON.stringify("Fra " + host)};
            position: absolute; top: 100%; right: 0; margin-top: 6px; padding: 1px 6px; white-space: nowrap;
            font: 600 11px/16px Helvetica Neue, Helvetica, Arial, sans-serif; color: #7c2d12;
            background: #fff7ed; border: 1px solid #d97706; border-radius: 8px; pointer-events: none;
        }`;
    document.head.appendChild(style);
}
