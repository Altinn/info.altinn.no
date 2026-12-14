import { UMB_DOCUMENT_WORKSPACE_CONTEXT } from "@umbraco-cms/backoffice/document";
import { UmbConditionBase } from "@umbraco-cms/backoffice/extension-registry";

// The aliases in EditorGuides/EditorGuideContentTypes.cs. Umbraco's content type condition can only match aliases.
const EDITOR_GUIDE_CONTENT_TYPES = ["editorGuideFolder", "editorGuide"];

export class IsNotEditorGuideCondition extends UmbConditionBase {
  constructor(host, args) {
    super(host, args);
    this.consumeContext(UMB_DOCUMENT_WORKSPACE_CONTEXT, (workspace) => {
      this.observe(
        workspace?.structure.contentTypeAliases,
        (aliases) => {
          this.permitted = !!aliases && !aliases.some((alias) => EDITOR_GUIDE_CONTENT_TYPES.includes(alias));
        },
        "_observeContentTypeAliases",
      );
    });
  }
}

export { IsNotEditorGuideCondition as api };
