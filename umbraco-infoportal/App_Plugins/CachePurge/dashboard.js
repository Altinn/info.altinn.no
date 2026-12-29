import { html, css, LitElement } from "@umbraco-cms/backoffice/external/lit";
import { UmbElementMixin } from "@umbraco-cms/backoffice/element-api";
import { UMB_AUTH_CONTEXT } from "@umbraco-cms/backoffice/auth";
import { UMB_NOTIFICATION_CONTEXT } from "@umbraco-cms/backoffice/notification";

const PURGE_URL = "/umbraco/management/api/v1/cache-purge/full";
const STATUS_URL = `${PURGE_URL}/status`;
const POLL_INTERVAL_MS = 5000;

class AltinnCachePurgeElement extends UmbElementMixin(LitElement) {
  static properties = {
    _status: { state: true },
    _starting: { state: true },
    _error: { state: true },
  };

  constructor() {
    super();
    this._status = null;
    this._starting = false;
    this._error = null;
    this._timer = null;
    this._auth = null;
    this._notifications = null;
    this.consumeContext(UMB_AUTH_CONTEXT, (ctx) => {
      this._auth = ctx;
    });
    this.consumeContext(UMB_NOTIFICATION_CONTEXT, (ctx) => {
      this._notifications = ctx;
    });
  }

  connectedCallback() {
    super.connectedCallback();
    this.#fetchStatus();
    this._timer = window.setInterval(() => this.#fetchStatus(), POLL_INTERVAL_MS);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearInterval(this._timer);
    this._timer = null;
  }

  async #authHeader() {
    const token = await this._auth?.getLatestToken?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async #fetchStatus() {
    try {
      const res = await fetch(STATUS_URL, { headers: await this.#authHeader() });
      if (!res.ok) {
        this._error = `Status ${res.status}: ${res.statusText}`;
        return;
      }
      this._error = null;
      this._status = await res.json();
    } catch (e) {
      this._error = e?.message ?? "Failed to load status";
    }
  }

  async #onStartClick() {
    if (!confirm("This purges every page of this environment from the Cloudflare cache, one section at a time, and replaces a purge that is running. Continue?")) {
      return;
    }
    this._starting = true;
    try {
      const res = await fetch(PURGE_URL, { method: "POST", headers: await this.#authHeader() });
      if (res.ok) {
        this._notifications?.peek("positive", { data: { message: "Cache purge started" } });
      } else {
        const body = await res.json().catch(() => null);
        this._notifications?.peek("danger", {
          data: { headline: body?.title ?? "Cache purge failed to start", message: body?.detail ?? `Status ${res.status}` },
        });
      }
    } catch (e) {
      this._notifications?.peek("danger", {
        data: { headline: "Cache purge failed to start", message: e?.message ?? "Unknown error" },
      });
    } finally {
      this._starting = false;
      await this.#fetchStatus();
    }
  }

  render() {
    const s = this._status;
    const running = !!s?.isRunning;
    const done = (s?.completedSteps ?? 0) + (s?.failedSteps ?? 0);
    const percent = s?.totalSteps ? (100 * done) / s.totalSteps : 0;

    return html`
      <uui-box headline="Purge the whole site from the cache">
        <p>
          Purges every page of this environment from the Cloudflare cache, one section at a time with a pause between
          them, so Umbraco does not have to rebuild all pages at once. Use it after a deploy that changes every page.
          The banner and the header and footer links are part of the frontend, so they need it too.
        </p>

        ${this._error ? html`<uui-toast-notification color="danger">${this._error}</uui-toast-notification>` : ""}
        ${s ? this.#renderStatus(s, done) : html`<p><em>Loading status…</em></p>`}
        ${running ? html`<uui-loader-bar .progress=${percent}></uui-loader-bar>` : ""}

        <uui-button look="primary" ?disabled=${this._starting} @click=${this.#onStartClick}>
          Purge the whole site
        </uui-button>
      </uui-box>
    `;
  }

  #renderStatus(s, done) {
    if (!s.startedAt) return html`<p>No purge since Umbraco started.</p>`;

    return html`
      <dl class="status">
        <dt>Status</dt><dd>${s.isRunning ? "Running" : "Finished"}</dd>
        <dt>Covers</dt><dd>${s.isWholeSite ? "The whole site" : "Only pages affected by a change"}</dd>
        <dt>Reason</dt><dd>${s.reason}</dd>
        <dt>Steps</dt><dd>${done} of ${s.totalSteps}${s.failedSteps ? ` (${s.failedSteps} failed)` : ""}</dd>
        <dt>Started</dt><dd>${formatTime(s.startedAt)}</dd>
        ${s.nextStepAt ? html`<dt>Next step</dt><dd>${formatTime(s.nextStepAt)}</dd>` : ""}
        ${s.finishedAt ? html`<dt>Finished</dt><dd>${formatTime(s.finishedAt)}</dd>` : ""}
      </dl>
    `;
  }

  static styles = css`
    :host { display: block; padding: 24px; }
    uui-box { display: block; max-width: 720px; }
    p { margin: 0 0 16px; }
    dl.status {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 4px 16px;
      margin: 16px 0;
    }
    dl.status dt { font-weight: 600; }
    dl.status dd { margin: 0; }
    uui-loader-bar { display: block; margin-bottom: 24px; }
    uui-button { margin-top: 16px; }
  `;
}

function formatTime(value) {
  return new Date(value).toLocaleString();
}

customElements.define("altinn-cache-purge", AltinnCachePurgeElement);
export default AltinnCachePurgeElement;
