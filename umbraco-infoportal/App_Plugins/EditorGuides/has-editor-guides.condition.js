import { UmbConditionBase } from "@umbraco-cms/backoffice/extension-registry";
import { editorGuidesOnLoad } from "./api.js";

export class HasEditorGuidesCondition extends UmbConditionBase {
  constructor(host, args) {
    super(host, args);
    editorGuidesOnLoad(this).then(({ guides }) => {
      this.permitted = guides.length > 0;
    });
  }
}

export { HasEditorGuidesCondition as api };
