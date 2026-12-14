import { css, html, LitElement, nothing } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { editorGuidesPanel } from "./panel-state.js";
import "./editor-guides.element.js";

const COPILOT_WIDTH = 450;
const DEFAULT_WIDTH = 640;
const MIN_WIDTH = 360;
// When the panel is wider than the room beside the backoffice, it covers the page, but leaves this much of it in view.
const MIN_PAGE_IN_VIEW = 300;
const KEYBOARD_STEP = 40;
const WIDTH_STORAGE_KEY = "infoportal.editorGuides.panelWidth";
// Umbraco's own minimum width for the backoffice, in case it cannot be read.
const FALLBACK_BACKOFFICE_MIN_WIDTH = 920;

class EditorGuidesPanelElement extends UmbElementMixin(LitElement) {
  static properties = {
    _open: { state: true },
    _besideCopilot: { state: true },
    _overPage: { state: true },
    _width: { state: true },
    _resizing: { state: true },
    _rendered: { state: true },
  };

  #unsubscribe;
  #copilotOpen = false;
  #chosenWidth = readChosenWidth();
  #onResize = () => this.#scheduleLayout();

  constructor() {
    super();
    this._open = false;
    this._besideCopilot = false;
    this._overPage = false;
    this._width = MIN_WIDTH;
    this._resizing = false;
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

  // Copilot sets the margin to its own width whenever it opens or closes, so this runs after it.
  #scheduleLayout() {
    queueMicrotask(() => this.#layout());
  }

  // The panel pushes the backoffice aside as far as the backoffice's minimum width allows, and covers the page with
  // the rest of its width, as the backoffice would otherwise overflow under it.
  #layout() {
    const copilotWidth = this.#copilotOpen ? COPILOT_WIDTH : 0;
    const room = Math.max(0, window.innerWidth - copilotWidth - backofficeMinWidth());
    const maxWidth = Math.max(MIN_WIDTH, window.innerWidth - copilotWidth - MIN_PAGE_IN_VIEW);
    const wanted = this.#chosenWidth ?? Math.min(DEFAULT_WIDTH, room);
    this._width = clamp(wanted, MIN_WIDTH, maxWidth);
    this._besideCopilot = this._open && this.#copilotOpen;
    this._overPage = this._open && this._width > room;
    const pushed = (this._open ? Math.min(this._width, room) : 0) + copilotWidth;
    document.body.style.transition = this._resizing ? "none" : "margin-inline-end 0.3s ease";
    document.body.style.marginInlineEnd = pushed ? `${pushed}px` : "";
  }

  #startResize(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const startX = event.clientX;
    const startWidth = this._width;
    const move = (moveEvent) => this.#resizeTo(startWidth + startX - moveEvent.clientX);
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      this._resizing = false;
      this.#layout();
      saveChosenWidth(this.#chosenWidth);
    };
    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    this._resizing = true;
  }

  #resizeWithKeyboard(event) {
    const step = { ArrowLeft: KEYBOARD_STEP, ArrowRight: -KEYBOARD_STEP }[event.key];
    if (!step) return;
    event.preventDefault();
    this.#resizeTo(this._width + step);
    saveChosenWidth(this.#chosenWidth);
  }

  #resizeTo(width) {
    this.#chosenWidth = Math.max(MIN_WIDTH, Math.round(width));
    this.#layout();
  }

  #onKeydown(event) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    editorGuidesPanel.setOpen(false);
  }

  render() {
    return html`
      <aside
        class="${this._open ? "open" : ""} ${this._besideCopilot ? "beside-copilot" : ""} ${this._overPage ? "over-page" : ""} ${this._resizing ? "resizing" : ""}"
        style="width: ${this._width}px"
        aria-labelledby="editor-guides-heading"
        ?inert=${!this._open}
        @keydown=${this.#onKeydown}>
        <div
          class="resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label="Bredden på veiledningene"
          aria-valuenow=${this._width}
          aria-valuemin=${MIN_WIDTH}
          tabindex="0"
          @pointerdown=${this.#startResize}
          @keydown=${this.#resizeWithKeyboard}></div>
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
      max-width: 100vw;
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
    }

    aside.resizing {
      transition: none;
      user-select: none;
    }

    .resize-handle {
      position: absolute;
      inset: 0 auto 0 -4px;
      width: 8px;
      cursor: col-resize;
      touch-action: none;
    }

    .resize-handle:hover,
    .resize-handle:focus-visible,
    aside.resizing .resize-handle {
      background: var(--uui-color-focus);
      outline: none;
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

function backofficeMinWidth() {
  const minWidth = Number.parseFloat(getComputedStyle(document.querySelector("umb-app") ?? document.body).minWidth);
  return Number.isNaN(minWidth) ? FALLBACK_BACKOFFICE_MIN_WIDTH : minWidth;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// The width is a convenience for each editor, so the panel works the same without storage.
function readChosenWidth() {
  try {
    const width = Number.parseInt(localStorage.getItem(WIDTH_STORAGE_KEY) ?? "", 10);
    return Number.isNaN(width) ? undefined : width;
  } catch {
    return undefined;
  }
}

function saveChosenWidth(width) {
  if (width === undefined) return;
  try {
    localStorage.setItem(WIDTH_STORAGE_KEY, String(width));
  } catch {
    // The panel keeps the width until the backoffice is reloaded.
  }
}

customElements.define("infoportal-editor-guides-panel", EditorGuidesPanelElement);
