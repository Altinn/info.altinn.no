// Adapted from Siteimprove's Umbraco 17 plugin, under its MIT license in Siteimprove/LICENSE.
import { UmbControllerBase } from "@umbraco-cms/backoffice/class-api";
import { UMB_MODAL_MANAGER_CONTEXT } from "@umbraco-cms/backoffice/modal";
import { UMB_AUTH_CONTEXT } from "@umbraco-cms/backoffice/auth";
import { UMB_CURRENT_USER_CONTEXT } from "@umbraco-cms/backoffice/current-user";
import { SiteimproveApi } from "./api.js";
import { assistant, loadOverlay } from "./assistant.js";
import { initializeVisibility, setSourceLabel, setWorkspaceModalVisibility } from "./visibility.js";
import { allowsContentAssistant } from "./permission.js";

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
    // Siteimprove's script is only loaded for signed-in users whose user group has the permission.
    let activeAuth;
    let authorized = false;
    let allowed = false;
    let sequence = 0;
    const update = async () => {
        const current = ++sequence;
        if (!activeAuth || !authorized || !allowed) { assistant.clear(); return; }
        try {
            const { umbracoVersion, sourceHost } = await new SiteimproveApi(activeAuth).settings();
            if (controller !== activeController || current !== sequence) return;
            setSourceLabel(sourceHost);
            await loadOverlay(umbracoVersion);
        } catch (error) {
            if (controller === activeController && current === sequence)
                console.warn("Siteimprove: " + error.message);
        }
    };
    controller.consumeContext(UMB_AUTH_CONTEXT, auth => {
        if (controller !== activeController) return;
        activeAuth = auth;
        authorized = false;
        update();
        if (auth) activeController.observe(auth.isAuthorized, value => {
            if (controller !== activeController || activeAuth !== auth) return;
            authorized = value === true;
            update();
        }, "siteimprove-auth");
    });
    controller.consumeContext(UMB_CURRENT_USER_CONTEXT, currentUser => {
        if (controller !== activeController) return;
        allowed = false;
        update();
        if (currentUser) activeController.observe(currentUser.fallbackPermissions, permissions => {
            if (controller !== activeController) return;
            allowed = allowsContentAssistant(permissions);
            update();
        }, "siteimprove-permission");
    });
}
export function onUnload() {
    controller?.destroy();
    controller = undefined;
    assistant.clear();
    setWorkspaceModalVisibility([]);
}
