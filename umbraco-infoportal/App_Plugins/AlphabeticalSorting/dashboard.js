import { html, css, LitElement, nothing } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { UMB_AUTH_CONTEXT } from "@umbraco-cms/backoffice/auth";
import { UMB_NOTIFICATION_CONTEXT } from "@umbraco-cms/backoffice/notification";

const SORTING_URL = "/umbraco/management/api/v1/alphabetical-sorting";
const STATUS_URL = `${SORTING_URL}/status`;
const POLL_INTERVAL_MS = 2000;

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

async function problemMessage(response) {
  const problem = await response.json().catch(() => null);
  return problem?.detail ?? problem?.title ?? `Status ${response.status}`;
}

class AltinnAlphabeticalSortingElement extends UmbElementMixin(LitElement) {
  static properties = {
    _status: { state: true },
    _starting: { state: true },
    _error: { state: true },
  };

  #auth;
  #notifications;
  #timer;

  constructor() {
    super();
    this._status = null;
    this._starting = false;
    this._error = null;
    this.consumeContext(UMB_NOTIFICATION_CONTEXT, (context) => {
      this.#notifications = context;
    });
    this.consumeContext(UMB_AUTH_CONTEXT, (context) => {
      this.#auth = context;
      if (context) this.#refreshStatus();
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.#timer);
  }

  async #request(url, method = "GET") {
    const token = await this.#auth.getLatestToken();
    return fetch(url, { method, headers: { Authorization: `Bearer ${token}` } });
  }

  async #refreshStatus() {
    clearTimeout(this.#timer);
    try {
      const response = await this.#request(STATUS_URL);
      if (!response.ok) throw new Error(await problemMessage(response));
      this._status = await response.json();
      this._error = null;
    } catch (error) {
      this._error = `Could not load the status: ${error.message}`;
    }
    this.#pollWhileRunning();
  }

  #pollWhileRunning() {
    clearTimeout(this.#timer);
    if (!this._status?.isRunning || !this.isConnected) return;
    this.#timer = setTimeout(() => this.#refreshStatus(), POLL_INTERVAL_MS);
  }

  async #start() {
    if (!confirm("This replaces the order editors have given these nodes with alphabetical order. Continue?")) return;
    this._starting = true;
    try {
      const response = await this.#request(SORTING_URL, "POST");
      if (!response.ok) throw new Error(await problemMessage(response));
    } catch (error) {
      this.#notifications?.peek("danger", {
        data: { headline: "The sorting did not start", message: error.message },
      });
    }
    await this.#refreshStatus();
    this._starting = false;
  }

  #renderLastRun() {
    const lastRun = this._status?.lastRun;
    if (!lastRun) return html`<p>No run in the last hour.</p>`;
    if (!lastRun.completed) {
      return html`<p>The latest run stopped before it finished. The log says why. You can start it again.</p>`;
    }
    return html`
      <p>Latest run finished ${dateFormat.format(new Date(lastRun.finishedAt))}:</p>
      <dl>
        <dt>Sorted</dt><dd>${lastRun.sorted}</dd>
        <dt>Already in order</dt><dd>${lastRun.alreadySorted}</dd>
        <dt>Failed</dt><dd>${lastRun.failed}</dd>
      </dl>
    `;
  }

  #renderStatus() {
    if (!this._status) return this._error ? nothing : html`<p>Loading status…</p>`;
    return this._status.isRunning ? html`<uui-loader-bar></uui-loader-bar>` : this.#renderLastRun();
  }

  render() {
    const running = this._starting || this._status?.isRunning;
    return html`
      <uui-box headline="Alphabetical sorting">
        <p>
          Puts the children of the shared block folders, the "Sideblokker" folders, the form catalogue, the form
          categories except "Starte, endre, avvikle", and "Støtteordninger" in alphabetical order, as the nightly job
          does. The numbers count parent nodes.
        </p>
        <p>It can take a few minutes when many nodes are out of order. You can leave this page meanwhile.</p>
        <div aria-live="polite">
          ${this._error ? html`<p class="error">${this._error}</p>` : nothing}
          ${this.#renderStatus()}
        </div>
        <uui-button
          look="primary"
          label=${running ? "Sorting…" : "Sort now"}
          ?disabled=${running}
          @click=${this.#start}></uui-button>
      </uui-box>
    `;
  }

  static styles = css`
    :host { display: block; padding: 24px; }
    uui-box { display: block; max-width: 720px; }
    p { margin: 0 0 16px; }
    .error { color: var(--uui-color-danger-standalone); }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0 0 16px; }
    dt { font-weight: 600; }
    dd { margin: 0; }
    uui-loader-bar { display: block; margin-bottom: 16px; }
  `;
}

customElements.define("altinn-alphabetical-sorting", AltinnAlphabeticalSortingElement);
export default AltinnAlphabeticalSortingElement;
