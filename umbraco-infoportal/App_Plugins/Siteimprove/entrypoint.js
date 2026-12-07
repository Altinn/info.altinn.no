// Adapted from Siteimprove's Umbraco 17 plugin, under its MIT license in Siteimprove/LICENSE.
import { UmbControllerBase } from "@umbraco-cms/backoffice/class-api";
import { UMB_MODAL_MANAGER_CONTEXT } from "@umbraco-cms/backoffice/modal";
import { UMB_AUTH_CONTEXT } from "@umbraco-cms/backoffice/auth";
import { SiteimproveApi } from "./api.js";
import { assistant, loadOverlay } from "./assistant.js";
import { initializeVisibility, setSourceLabel, setWorkspaceModalVisibility } from "./visibility.js";

let controller;
export function onInit(host) {
    // Umbraco also loads backoffice entry points in its preview shell, which has no document to look up.
    if (host.getHostElement?.().localName === "umb-preview") return;
    initializeVisibility();
    controller?.destroy();
    controller = new UmbControllerBase(host);
    const activeController = controller;
    let activeModals;
    controller.consumeContext(UMB_MODAL_MANAGER_CONTEXT, manager => {
        if (controller !== activeController) return;
        activeModals = manager;
        setWorkspaceModalVisibility([]);
        if (manager) activeController.observe(manager.modals, modals => {
            if (controller === activeController && activeModals === manager)
                setWorkspaceModalVisibility(modals);
        }, "siteimprove-workspace-modals");
    });
    let authSequence = 0;
    let activeAuth;
    controller.consumeContext(UMB_AUTH_CONTEXT, auth => {
        if (controller !== activeController) return;
        activeAuth = auth;
        ++authSequence;
        if (!auth) { assistant.clear(); return; }
        return activeController.observe(auth.isAuthorized, async authorized => {
            if (controller !== activeController || activeAuth !== auth) return;
            const sequence = ++authSequence;
            if (!authorized) { assistant.clear(); return; }
            try {
                const { umbracoVersion, sourceHost } = await new SiteimproveApi(auth).settings();
                if (controller !== activeController || sequence !== authSequence) return;
                setSourceLabel(sourceHost);
                await loadOverlay(umbracoVersion);
            } catch (error) {
                if (controller === activeController && sequence === authSequence)
                    console.warn("Siteimprove: " + error.message);
            }
        }, "siteimprove-auth");
    });
}
export function onUnload() {
    controller?.destroy();
    controller = undefined;
    assistant.clear();
    setWorkspaceModalVisibility([]);
}
