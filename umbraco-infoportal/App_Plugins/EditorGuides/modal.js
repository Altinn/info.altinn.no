import { css, html } from "@umbraco-cms/backoffice/external/lit";
import { UmbModalBaseElement } from "@umbraco-cms/backoffice/modal";
import "./editor-guides.element.js";

export class EditorGuidesModalElement extends UmbModalBaseElement {
  render() {
    return html`
      <umb-body-layout headline="Veiledninger">
        <infoportal-editor-guides></infoportal-editor-guides>
        <uui-button slot="actions" label="Lukk" look="secondary" @click=${this._rejectModal}></uui-button>
      </umb-body-layout>
    `;
  }

  static styles = css`
    infoportal-editor-guides {
      --guides-nav-width: 220px;
    }
  `;
}

customElements.define("infoportal-editor-guides-modal", EditorGuidesModalElement);

export { EditorGuidesModalElement as element };
