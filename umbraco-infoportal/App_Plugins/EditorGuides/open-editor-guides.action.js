import { UmbMenuItemActionApiBase } from "@umbraco-cms/backoffice/menu";
import { editorGuidesPanel } from "./panel-state.js";

export class ToggleEditorGuidesAction extends UmbMenuItemActionApiBase {
  async execute() {
    editorGuidesPanel.toggle();
    this.#closeHelpMenu();
  }

  // The help menu closes only on a click outside it, and the panel opens beside it rather than over it.
  #closeHelpMenu() {
    let node = this.getHostElement();
    while (node && node.localName !== "uui-popover-container") {
      node = node.parentNode instanceof ShadowRoot ? node.parentNode.host : node.parentNode;
    }
    node?.hidePopover?.();
  }
}

export { ToggleEditorGuidesAction as api };
