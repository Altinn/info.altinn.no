import { css, html, LitElement, nothing } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { editorGuidesPanel } from "./panel-state.js";
import "./editor-guides.element.js";

// The same width as Umbraco AI Copilot's panel, which pushes the backoffice aside the same way.
const PANEL_WIDTH = 450;
const COPILOT_WIDTH = 450;
const WIDTH_BESIDE_COPILOT = 380;
// Umbraco's own minimum width for the backoffice, in case it cannot be read.
const FALLBACK_BACKOFFICE_MIN_WIDTH = 920;

class EditorGuidesPanelElement extends UmbElementMixin(LitElement) {
  static properties = {
    _open: { state: true },
    _besideCopilot: { state: true },
    _overPage: { state: true },
    _rendered: { state: true },
  };

  #unsubscribe;
  #copilotOpen = false;
  #onResize = () => this.#scheduleLayout();

  constructor() {
    super();
    this._open = false;
    this._besideCopilot = false;
    this._overPage = false;
    this._rendered = false;
    this.#consumeCopilot();
  }

  connectedCallback() {
    super.connectedCallback();
    this.#unsubscribe = editorGuidesPanel.subscribe((open) => this.#openChanged(open));
    window.addEventListener("resize", this.#onResize);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#unsubscribe?.();
    window.removeEventListener("resize", this.#onResize);
    editorGuidesPanel.setOpen(false);
    document.body.style.marginInlineEnd = "";
  }

  #openChanged(open) {
    this._open = open;
    this.#scheduleLayout();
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

  // Copilot and this panel both push the backoffice aside, so the panel moves to the left of Copilot while both are
  // open. Copilot is optional, which is why it is imported only when the backoffice has it.
  async #consumeCopilot() {
    let copilotModule;
    try {
      copilotModule = await import("@umbraco-ai/agent-copilot");
    } catch {
      return;
    }
    this.consumeContext(copilotModule.UAI_COPILOT_CONTEXT, (copilot) => {
      if (!copilot) return;
      this.observe(copilot.isOpen, (copilotOpen) => this.#copilotOpenChanged(copilotOpen), "_observeCopilot");
    });
  }

  #copilotOpenChanged(copilotOpen) {
    this.#copilotOpen = copilotOpen;
    this.#scheduleLayout();
  }

  // Copilot sets the margin to its own width whenever it opens or closes, so this runs after it. When the window is
  // too narrow to push the backoffice aside for both panels, the guides cover part of the page instead, as the
  // backoffice would otherwise overflow under them.
  #scheduleLayout() {
    queueMicrotask(() => {
      this._besideCopilot = this._open && this.#copilotOpen;
      this._overPage = this._besideCopilot && !roomToPushForBoth();
      const guidesWidth = this._open && !this._overPage ? (this._besideCopilot ? WIDTH_BESIDE_COPILOT : PANEL_WIDTH) : 0;
      const width = guidesWidth + (this.#copilotOpen ? COPILOT_WIDTH : 0);
      document.body.style.transition = "margin-inline-end 0.3s ease";
      document.body.style.marginInlineEnd = width ? `${width}px` : "";
    });
  }

  #onKeydown(event) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    editorGuidesPanel.setOpen(false);
  }

  render() {
    return html`
      <aside
        class="${this._open ? "open" : ""} ${this._besideCopilot ? "beside-copilot" : ""} ${this._overPage ? "over-page" : ""}"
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
      /* Below Copilot's button (999), so Copilot can be opened while the guides are open. */
      z-index: 998;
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
      transition:
        transform 0.3s ease,
        right 0.3s ease,
        width 0.3s ease;
    }

    aside.beside-copilot {
      right: ${COPILOT_WIDTH}px;
      width: ${WIDTH_BESIDE_COPILOT}px;
    }

    aside.over-page {
      box-shadow: var(--uui-shadow-depth-3);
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

function roomToPushForBoth() {
  const minWidth = Number.parseFloat(getComputedStyle(document.querySelector("umb-app") ?? document.body).minWidth);
  const backofficeMinWidth = Number.isNaN(minWidth) ? FALLBACK_BACKOFFICE_MIN_WIDTH : minWidth;
  return window.innerWidth - COPILOT_WIDTH - WIDTH_BESIDE_COPILOT >= backofficeMinWidth;
}

customElements.define("infoportal-editor-guides-panel", EditorGuidesPanelElement);
