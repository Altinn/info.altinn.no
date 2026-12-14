import { css, html, LitElement, nothing } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { UMB_DOCUMENT_WORKSPACE_CONTEXT } from "@umbraco-cms/backoffice/document";
import { fetchEditorGuidePreview } from "./api.js";
import "./editor-guide.element.js";

// The alias of the guide body, as in EditorGuides/EditorGuideContentTypes.cs.
const BODY = "mainBody";
const TABLE_OF_CONTENTS = "showTableOfContents";
const UPDATE_DELAY = 400;

/**
 * "Forhåndsvisning" on a guide: the guide as editors will read it, from what is in the editor, saved or not.
 */
class EditorGuidePreviewElement extends UmbElementMixin(LitElement) {
  static properties = {
    _guide: { state: true },
    _width: { state: true },
    _error: { state: true },
  };

  #markup;
  #draft;
  #timer;
  #abort;

  constructor() {
    super();
    this._guide = undefined;
    this._width = "panel";
    this._error = undefined;
    this.consumeContext(UMB_DOCUMENT_WORKSPACE_CONTEXT, (workspace) => {
      this.observe(workspace?.data, (data) => this.#draftChanged(data), "_observeDraft");
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.#timer);
    this.#abort?.abort();
  }

  #draftChanged(data) {
    if (!data) return;
    this.#draft = toDraft(data);
    if (this.#draft.markup === this.#markup && this._guide) {
      this._guide = { ...this._guide, ...this.#draft, html: this._guide.html };
      return;
    }
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#render(), this._guide ? UPDATE_DELAY : 0);
  }

  // The body's links and images are resolved on the server, as for the published guides.
  async #render() {
    const draft = this.#draft;
    this.#abort?.abort();
    this.#abort = new AbortController();
    try {
      const { html: body } = await fetchEditorGuidePreview(this, draft.markup, this.#abort.signal);
      this.#markup = draft.markup;
      this._guide = { ...this.#draft, html: body };
      this._error = undefined;
    } catch (error) {
      if (error?.name !== "AbortError") this._error = error?.message ?? "Kunne ikke lage forhåndsvisningen.";
    }
  }

  render() {
    return html`
      <div class="toolbar">
        <p>Slik ser redaktørene veiledningen, med endringer som ikke er lagret.</p>
        <uui-button-group aria-label="Vis som">
          ${this.#renderWidthButton("panel", "I panelet")}
          ${this.#renderWidthButton("dashboard", "På forsiden")}
        </uui-button-group>
      </div>
      ${this._error ? html`<uui-box><p role="alert">${this._error}</p></uui-box>` : nothing}
      ${this._guide ? this.#renderGuide() : html`<uui-loader></uui-loader>`}
    `;
  }

  #renderWidthButton(width, label) {
    const selected = this._width === width;
    return html`
      <uui-button
        look=${selected ? "primary" : "secondary"}
        label=${label}
        aria-pressed=${selected ? "true" : "false"}
        @click=${() => (this._width = width)}></uui-button>
    `;
  }

  #renderGuide() {
    const guide = html`<infoportal-editor-guide .guide=${this._guide} ?wide=${this._width === "panel"}></infoportal-editor-guide>`;
    return this._width === "panel"
      ? html`<div class="panel">${guide}</div>`
      : html`<uui-box class="dashboard">${guide}</uui-box>`;
  }

  static styles = css`
    :host {
      display: block;
      padding: var(--uui-size-layout-1);
    }

    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--uui-size-space-4);
      margin-bottom: var(--uui-size-space-5);
      color: var(--uui-color-text-alt);
    }

    .toolbar p {
      margin: 0;
    }

    .panel {
      box-sizing: border-box;
      width: min(100%, 520px);
      padding: var(--uui-size-space-5);
      background: var(--uui-color-surface);
      border: 1px solid var(--uui-color-border);
    }
  `;
}

function toDraft(data) {
  const values = data.values ?? [];
  const valueOf = (alias) => values.find((value) => value.alias === alias && !value.culture && !value.segment)?.value;
  const variant = data.variants?.[0];
  return {
    name: variant?.name ?? "",
    markup: valueOf(BODY)?.markup ?? "",
    showTableOfContents: valueOf(TABLE_OF_CONTENTS) === true,
    updateDate: variant?.updateDate ?? new Date().toISOString(),
  };
}

customElements.define("infoportal-editor-guide-preview", EditorGuidePreviewElement);

export { EditorGuidePreviewElement as element };
