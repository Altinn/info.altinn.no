import { UmbControllerBase } from "@umbraco-cms/backoffice/class-api";
import { UmbContextToken } from "@umbraco-cms/backoffice/context-api";
import { UmbVariantId } from "@umbraco-cms/backoffice/variant";

// Umbraco.AI.Agent.Copilot doesn't export the token for its entity adapter, which knows the editor the Copilot works
// on. Context tokens resolve by alias, so this one finds the same context, until a Copilot release renames it.
const UAI_ENTITY_ADAPTER_CONTEXT = new UmbContextToken("UaiEntityAdapterContext");

const result = (value) => JSON.stringify(value);
const failure = (code, message) => result({ success: false, error: { code, message } });

export default class InfoportalSetNameApi extends UmbControllerBase {
    async execute(args) {
        const name = typeof args?.name === "string" ? args.name.trim() : "";
        if (!name) {
            return failure("missing-name", "'name' is required and cannot be empty.");
        }

        const adapter = await this.getContext(UAI_ENTITY_ADAPTER_CONTEXT);
        if (!adapter) {
            return failure("no-adapter-context", "This tool requires an open document or media editor.");
        }

        const workspace = adapter.getSelectedEntity()?.workspaceContext;
        if (typeof workspace?.setName !== "function") {
            return failure("no-selected-entity", "No document or media item is open, or its name cannot be changed.");
        }

        const variantId = this.#variantId(workspace, args.culture);
        const previousName = workspace.getName?.(variantId);
        workspace.setName(name, variantId);

        return result({
            success: true,
            previousName: previousName ?? null,
            culture: variantId.culture,
            message: `Name staged as '${name}'. The user must click Save to keep it.`,
        });
    }

    #variantId(workspace, culture) {
        if (typeof culture === "string" && culture.trim()) {
            return UmbVariantId.Create({ culture: culture.trim(), segment: null });
        }
        const active = workspace.splitView?.getActiveVariants?.()[0];
        return active ? UmbVariantId.Create(active) : UmbVariantId.CreateInvariant();
    }
}
