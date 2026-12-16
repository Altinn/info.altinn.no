import { css, html, LitElement, nothing } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { fetchEditorGuides } from "./api.js";
import "./editor-guide.element.js";

class EditorGuidesElement extends UmbElementMixin(LitElement) {
  static properties = {
    compact: { type: Boolean, reflect: true },
    _guides: { state: true },
    _selectedKey: { state: true },
    _error: { state: true },
  };

  constructor() {
    super();
    this.compact = false;
    this._guides = undefined;
    this._selectedKey = undefined;
    this._error = undefined;
  }

  connectedCallback() {
    super.connectedCallback();
    this.reload();
  }

  async reload() {
    try {
      const { guides } = await fetchEditorGuides(this);
      this._guides = guides;
      this._error = undefined;
      if (!guides.some((guide) => guide.key === this._selectedKey)) this._selectedKey = guides[0]?.key;
    } catch (e) {
      this._error = e?.message ?? "Kunne ikke hente veiledningene.";
    }
  }

  #select(key) {
    this._selectedKey = key;
    const top = this.compact ? this : this.renderRoot.querySelector("infoportal-editor-guide");
    top?.scrollIntoView({ block: "start" });
  }

  render() {
    if (this._error) return html`<uui-box><p role="alert">${this._error}</p></uui-box>`;
    if (!this._guides) return html`<uui-loader></uui-loader>`;
    if (this._guides.length === 0) return html`<uui-box><p>Det er ingen veiledninger for deg ennå.</p></uui-box>`;

    const selected = this._guides.find((guide) => guide.key === this._selectedKey) ?? this._guides[0];
    if (this.compact) {
      return html`${this._guides.length > 1 ? this.#renderPicker(selected) : nothing}${this.#renderArticle(selected)}`;
    }
    return html`
      <div class="layout">
        <nav aria-label="Veiledninger">
          <uui-box>
            <ul>
              ${this._guides.map((guide) => this.#renderNavItem(guide, guide === selected))}
            </ul>
          </uui-box>
        </nav>
        <uui-box>${this.#renderArticle(selected)}</uui-box>
      </div>
    `;
  }

  #renderNavItem(guide, isSelected) {
    return html`
      <li>
        <button
          type="button"
          class=${isSelected ? "selected" : ""}
          aria-current=${isSelected ? "page" : "false"}
          @click=${() => this.#select(guide.key)}>
          ${guide.name}
        </button>
      </li>
    `;
  }

  #renderPicker(selected) {
    const options = this._guides.map((guide) => ({ name: guide.name, value: guide.key, selected: guide === selected }));
    return html`
      <div class="picker">
        <uui-label for="guide-picker">Veiledning</uui-label>
        <uui-select
          id="guide-picker"
          label="Velg veiledning"
          .options=${options}
          @change=${(event) => this.#select(event.target.value)}></uui-select>
      </div>
    `;
  }

  #renderArticle(guide) {
    return html`<infoportal-editor-guide .guide=${guide} ?wide=${this.compact}></infoportal-editor-guide>`;
  }

  static styles = css`
    :host {
      display: block;
      container-type: inline-size;
    }

    .layout {
      display: grid;
      grid-template-columns: var(--guides-nav-width, 280px) minmax(0, 1fr);
      gap: var(--uui-size-layout-1);
      align-items: start;
    }

    @container (max-width: 700px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .picker {
      display: flex;
      flex-direction: column;
      gap: var(--uui-size-space-1);
      margin-bottom: var(--uui-size-space-5);
      padding-bottom: var(--uui-size-space-5);
      border-bottom: 1px solid var(--uui-color-border);
    }

    nav ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    nav button {
      display: block;
      width: 100%;
      padding: var(--uui-size-space-3) var(--uui-size-space-4);
      border: 0;
      border-radius: var(--uui-border-radius);
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }

    nav button:hover {
      background: var(--uui-color-surface-emphasis);
    }

    nav button.selected {
      background: var(--uui-color-current);
      color: var(--uui-color-current-contrast);
      font-weight: 700;
    }

    nav button:focus-visible {
      outline: 2px solid var(--uui-color-focus);
      outline-offset: 1px;
    }

  `;
}

customElements.define("infoportal-editor-guides", EditorGuidesElement);
