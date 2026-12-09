// Adapted from Siteimprove's Umbraco 17 plugin, under its MIT license in Siteimprove/LICENSE.
import { setDocumentVisibility } from "./visibility.js";

const OVERLAY_URL = "https://cdn.siteimprove.net/cms/overlay-latest.js";

function send(command) {
    (window._si = window._si || []).push(command);
}

let overlayPromise;
export function loadOverlay(version) {
    if (overlayPromise) return overlayPromise;
    assistant.initialize(version);
    overlayPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = OVERLAY_URL;
        script.dataset.siteimproveOverlay = "";
        const timer = setTimeout(() => {
            script.remove();
            reject(new Error("Siteimprove Content Assistant timed out."));
        }, 15000);
        script.onload = () => { clearTimeout(timer); resolve(); };
        script.onerror = () => {
            clearTimeout(timer);
            script.remove();
            reject(new Error("Siteimprove Content Assistant could not load."));
        };
        document.body.appendChild(script);
    }).catch(error => { overlayPromise = undefined; throw error; });
    return overlayPromise;
}

// Workspaces retain their nesting order while the shared assistant follows the
// newest eligible workspace. A sequence number rejects responses after a switch.
//
// While the editor is signed out of Siteimprove, each request the overlay makes is answered with a sign-in
// redirect that leaves two cookies for /signin-oidc on Siteimprove's domain. They live for 15 minutes, and once
// enough have piled up, the sign-in popup fails with nginx's "Request Header Or Cookie Too Large". So page changes
// are held back until Siteimprove's capabilities, which it starts empty and empties on sign-out, show the editor is
// signed in, and then the current page is shown. The overlay's own first request, for the session, already shows
// the sign-in button.
export class SiteimproveAssistant {
    #workspaces = new Map();
    #owner;
    #sequence = 0;
    #abort;
    #signedIn = false;
    #page = "";
    constructor(push = send, warn = message => console.warn(message), visibility = setDocumentVisibility) {
        this.push = push;
        this.warn = warn;
        this.visibility = visibility;
    }
    initialize(version) {
        // A single session: Siteimprove's plugin starts a new one per page only to keep pre-publish checks apart,
        // which this one leaves out, and every change of session makes the overlay request again.
        this.push(["setSession", null, null, "Umbraco " + version]);
        this.push(["onCapabilitesChanged", capabilities => this.#capabilitiesChanged(capabilities)]);
    }
    #capabilitiesChanged(capabilities) {
        const signedIn = !!capabilities && Object.keys(capabilities).length > 0;
        const wasSignedIn = this.#signedIn;
        this.#signedIn = signedIn;
        if (signedIn && !wasSignedIn) this.#show(this.#page);
    }
    #show(page) {
        this.#page = page;
        if (!this.#signedIn) return;
        this.push(page ? ["input", page, ""] : ["clear", ""]);
    }
    register(owner, isEligible = () => true) {
        if (!this.#workspaces.has(owner)) this.#workspaces.set(owner, { isEligible });
    }
    async select(owner, api, id, culture, isNew) {
        this.register(owner);
        const selection = { api, id, culture, isNew };
        this.#workspaces.get(owner).selection = selection;
        // Parent updates are retained without taking focus from an open child.
        if (this.#currentWorkspace()?.[0] !== owner) return;
        return this.#activate(owner, selection);
    }
    #currentWorkspace() {
        const entry = [...this.#workspaces].findLast(([, state]) => state.selection && state.isEligible());
        return entry && [entry[0], entry[1].selection];
    }
    async #activate(owner, { api, id, culture, isNew }) {
        this.#owner = owner;
        this.visibility(true);
        const sequence = ++this.#sequence;
        this.#abort?.abort();
        this.#abort = new AbortController();
        // Clear the previous page before the URL request can complete or fail.
        this.#show("");
        if (!id || isNew !== false) return;
        try {
            const { url } = await api.pageUrl(id, culture, this.#abort.signal);
            if (sequence === this.#sequence && this.#owner === owner && url) this.#show(url);
        } catch (error) {
            if (sequence === this.#sequence && error.name !== "AbortError")
                this.warn("Siteimprove: " + error.message);
        }
    }
    suspend(owner) {
        if (!this.#workspaces.has(owner)) return;
        this.#workspaces.get(owner).selection = undefined;
        if (this.#owner === owner) return this.#restore();
    }
    release(owner) {
        this.#workspaces.delete(owner);
        if (this.#owner === owner) return this.#restore();
    }
    #restore() {
        const parent = this.#currentWorkspace();
        return parent ? this.#activate(...parent) : this.#reset();
    }
    clear() {
        // Keep registration order across sign-in, but discard every cached page.
        for (const state of this.#workspaces.values()) state.selection = undefined;
        this.#reset();
    }
    #reset() {
        this.#owner = undefined;
        this.visibility(false);
        ++this.#sequence;
        this.#abort?.abort();
        this.#show("");
    }
}
export const assistant = new SiteimproveAssistant();
