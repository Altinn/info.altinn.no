import { UmbMenuItemActionApiBase } from "@umbraco-cms/backoffice/menu";
import { umbOpenModal } from "@umbraco-cms/backoffice/modal";
import { EDITOR_GUIDES_MODAL } from "./modal-token.js";

export class OpenEditorGuidesAction extends UmbMenuItemActionApiBase {
  async execute() {
    await umbOpenModal(this, EDITOR_GUIDES_MODAL).catch(() => {});
  }
}

export { OpenEditorGuidesAction as api };
