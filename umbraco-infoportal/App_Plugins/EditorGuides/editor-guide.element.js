import { css, html, LitElement, nothing, unsafeHTML } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { sanitizeHTML } from "@umbraco-cms/backoffice/utils";
import { withTableOfContents } from "./table-of-contents.js";

const dateFormat = new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", dateStyle: "long" });

/**
 * One guide as editors read it, on the dashboard, in the panel and in the preview of a guide: its name, when it was
 * last updated, its table of contents when that is switched on, and its body.
 */
class EditorGuideElement extends UmbElementMixin(LitElement) {
  static properties = {
    guide: { attribute: false },
    wide: { type: Boolean, reflect: true },
  };

  #prepared;

  constructor() {
    super();
    this.guide = undefined;
    this.wide = false;
  }

  updated() {
    this.#letTablesScroll();
  }

  // A table wider than the guide scrolls on its own instead of widening the whole guide.
  #letTablesScroll() {
    for (const table of this.renderRoot.querySelectorAll(".body table")) {
      if (table.parentElement.classList.contains("table-scroll")) continue;
      const wrapper = document.createElement("div");
      wrapper.className = "table-scroll";
      wrapper.setAttribute("role", "region");
      wrapper.setAttribute("aria-label", "Tabell");
      wrapper.tabIndex = 0;
      table.replaceWith(wrapper);
      wrapper.append(table);
    }
  }

  render() {
    if (!this.guide) return nothing;
    const { markup, entries } = this.#prepare(this.guide);
    return html`
      <article @click=${this.#followLinkOnPage}>
        <h2>${this.guide.name}</h2>
        <p class="meta">Sist oppdatert ${dateFormat.format(new Date(this.guide.updateDate))}</p>
        ${entries.length > 0 ? this.#renderTableOfContents(entries) : nothing}
        <div class="body">${unsafeHTML(markup)}</div>
      </article>
    `;
  }

  // The guide is in a shadow root, which the browser does not search for the target of "#..." links. Umbraco's router
  // also handles every link click that reaches the window, whether or not it was prevented, and would leave the page.
  #followLinkOnPage(event) {
    const href = event.target.closest?.("a[href]")?.getAttribute("href");
    if (!href?.startsWith("#")) return;
    event.preventDefault();
    event.stopPropagation();
    const target = href.length > 1 ? this.renderRoot.getElementById(decodeURIComponent(href.slice(1))) : this;
    if (!target) return;
    target.scrollIntoView({ block: "start", behavior: "smooth" });
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    if (target !== this) highlight(target);
  }

  #renderTableOfContents(entries) {
    return html`
      <nav class="toc" aria-labelledby="toc-heading">
        <p id="toc-heading" class="toc-heading">Innhold</p>
        <ol>
          ${entries.map((entry) => this.#renderTableOfContentsEntry(entry))}
        </ol>
      </nav>
    `;
  }

  #renderTableOfContentsEntry(entry) {
    const children = entry.children ?? [];
    return html`
      <li>
        <a href="#${entry.id}">${entry.text}</a>
        ${children.length > 0 ? html`<ol>${children.map((child) => this.#renderTableOfContentsEntry(child))}</ol>` : nothing}
      </li>
    `;
  }

  // The markup is prepared once per guide, as the guide is rendered again on every change of state.
  #prepare(guide) {
    const source = `${guide.showTableOfContents}:${guide.html}`;
    if (this.#prepared?.source !== source) {
      const markup = sanitizeHTML(guide.html);
      const result = guide.showTableOfContents ? withTableOfContents(markup) : { markup, entries: [] };
      this.#prepared = { source, result };
    }
    return this.#prepared.result;
  }

  static styles = css`
    :host {
      display: block;
    }

    article {
      max-width: 75ch;
    }

    :host([wide]) article {
      max-width: none;
    }

    h2 {
      margin-top: 0;
    }

    .meta {
      color: var(--uui-color-text-alt);
    }

    .body {
      line-height: 1.6;
    }

    .body [id] {
      scroll-margin-top: var(--uui-size-space-5);
    }

    .body .followed {
      animation: followed 1.6s ease-out;
    }

    @keyframes followed {
      from {
        background: var(--uui-color-current);
      }
      to {
        background: transparent;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .body .followed {
        animation-duration: 0.01s;
      }
    }

    .body [id]:focus {
      outline: none;
    }

    .toc {
      margin-block: var(--uui-size-space-5);
      padding: var(--uui-size-space-4) var(--uui-size-space-5);
      border-left: 4px solid var(--uui-color-border-emphasis);
      background: var(--uui-color-surface-alt);
    }

    .toc-heading {
      margin: 0 0 var(--uui-size-space-2);
      font-weight: 700;
    }

    .toc ol {
      margin: 0;
      padding-left: var(--uui-size-space-5);
    }

    .toc li {
      margin-block: var(--uui-size-space-1);
    }

    .toc a {
      color: var(--uui-color-interactive);
    }

    .toc a:hover {
      color: var(--uui-color-interactive-emphasis);
    }

    .body img {
      max-width: 100%;
      height: auto;
    }

    .body .table-scroll {
      max-width: 100%;
      overflow-x: auto;
      margin-block: var(--uui-size-space-4);
    }

    .body .table-scroll:focus-visible {
      outline: 2px solid var(--uui-color-focus);
    }

    .body table {
      border-collapse: collapse;
    }

    .body td p,
    .body th p {
      margin: 0;
    }

    .body th,
    .body td {
      border: 1px solid var(--uui-color-border);
      padding: var(--uui-size-space-2) var(--uui-size-space-3);
      text-align: left;
      vertical-align: top;
    }

    .body blockquote {
      margin-inline: 0;
      padding-left: var(--uui-size-space-4);
      border-left: 4px solid var(--uui-color-border-emphasis);
    }
  `;
}

// Near the end of a guide, the target cannot scroll to the top, so it shows briefly where the link led.
function highlight(target) {
  target.classList.remove("followed");
  void target.offsetWidth;
  target.classList.add("followed");
  target.addEventListener("animationend", () => target.classList.remove("followed"), { once: true });
}

customElements.define("infoportal-editor-guide", EditorGuideElement);
