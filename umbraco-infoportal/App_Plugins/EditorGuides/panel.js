import { css, html, LitElement, nothing } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { editorGuidesPanel } from "./panel-state.js";
import "./editor-guides.element.js";

// The same width as Umbraco AI Copilot's panel, which pushes the backoffice aside the same way.
const PANEL_WIDTH = 450;

class EditorGuidesPanelElement extends UmbElementMixin(LitElement) {
  static properties = {
    _open: { state: true },
    _rendered: { state: true },
  };

  #unsubscribe;
  #copilot;
  #yieldedToCopilot = false;

  constructor() {
    super();
    this._open = false;
    this._rendered = false;
    this.#consumeCopilot();
  }

  connectedCallback() {
    super.connectedCallback();
    this.#unsubscribe = editorGuidesPanel.subscribe((open) => this.#openChanged(open));
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#unsubscribe?.();
    editorGuidesPanel.setOpen(false);
    pushBackoffice(false);
  }

  #openChanged(open) {
    if (open) this.#copilot?.close();
    // When Copilot opens, it has already pushed the backoffice aside for itself.
    if (!this.#yieldedToCopilot) pushBackoffice(open);
    this.#yieldedToCopilot = false;
    this._open = open;
    if (open) this.#showGuides();
  }

  async #showGuides() {
    if (this._rendered) {
      this.renderRoot.querySelector("infoportal-editor-guides")?.reload();
    }
    this._rendered = true;
    await this.updateComplete;
    this.renderRoot.querySelector("h2")?.focus();
  }

  // Copilot and this panel both push the backoffice aside, so only one of them is open at a time. Copilot is
  // optional, which is why it is imported only when the backoffice has it.
  async #consumeCopilot() {
    let copilotModule;
    try {
      copilotModule = await import("@umbraco-ai/agent-copilot");
    } catch {
      return;
    }
    this.consumeContext(copilotModule.UAI_COPILOT_CONTEXT, (copilot) => {
      this.#copilot = copilot;
      if (!copilot) return;
      this.observe(copilot.isOpen, (copilotOpen) => this.#copilotOpenChanged(copilotOpen), "_observeCopilot");
    });
  }

  #copilotOpenChanged(copilotOpen) {
    if (!copilotOpen || !editorGuidesPanel.isOpen) return;
    this.#yieldedToCopilot = true;
    editorGuidesPanel.setOpen(false);
  }

  #onKeydown(event) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    editorGuidesPanel.setOpen(false);
  }

  render() {
    return html`
      <aside
        class=${this._open ? "open" : ""}
        aria-labelledby="editor-guides-heading"
        ?inert=${!this._open}
        @keydown=${this.#onKeydown}>
        <header>
          <h2 id="editor-guides-heading" tabindex="-1">Veiledninger</h2>
          <uui-button compact look="default" label="Lukk veiledningene" @click=${() => editorGuidesPanel.setOpen(false)}>
            <uui-icon name="icon-delete"></uui-icon>
          </uui-button>
        </header>
        <div class="content">
          ${this._rendered ? html`<infoportal-editor-guides compact></infoportal-editor-guides>` : nothing}
        </div>
      </aside>
    `;
  }

  static styles = css`
    :host {
      display: contents;
    }

    aside {
      position: fixed;
      inset: 0 0 0 auto;
      width: ${PANEL_WIDTH}px;
      max-width: 90vw;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      background: var(--uui-color-surface);
      border-left: 1px solid var(--uui-color-border);
      transform: translateX(100%);
      visibility: hidden;
      transition:
        transform 0.3s ease,
        visibility 0s 0.3s;
    }

    aside.open {
      transform: translateX(0);
      visibility: visible;
      transition: transform 0.3s ease;
    }

    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--uui-size-space-3);
      height: 60px;
      padding: 0 var(--uui-size-space-4) 0 var(--uui-size-space-5);
      box-sizing: border-box;
      border-bottom: 1px solid var(--uui-color-border);
    }

    h2 {
      margin: 0;
      font-size: var(--uui-type-h5-size);
    }

    h2:focus {
      outline: none;
    }

    .content {
      flex: 1;
      overflow-y: auto;
      padding: var(--uui-size-space-5);
    }
  `;
}

function pushBackoffice(open) {
  document.body.style.transition = "margin-inline-end 0.3s ease";
  document.body.style.marginInlineEnd = open ? `${PANEL_WIDTH}px` : "";
}

customElements.define("infoportal-editor-guides-panel", EditorGuidesPanelElement);
