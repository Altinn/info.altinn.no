import { css, html, LitElement } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import "./editor-guides.element.js";

class EditorGuidesDashboardElement extends UmbElementMixin(LitElement) {
  render() {
    return html`<infoportal-editor-guides></infoportal-editor-guides>`;
  }

  static styles = css`
    :host {
      display: block;
      padding: var(--uui-size-layout-1);
    }
  `;
}

customElements.define("infoportal-editor-guides-dashboard", EditorGuidesDashboardElement);

export default EditorGuidesDashboardElement;
