// Adapted from Siteimprove's Umbraco 17 plugin, under its MIT license in Siteimprove/LICENSE.
const BASE_URL = "/umbraco/management/api/v1/siteimprove";

export class SiteimproveApi {
    constructor(auth) {
        this.auth = auth;
    }

    async request(path, signal) {
        const token = await this.auth.getLatestToken();
        const response = await fetch(BASE_URL + "/" + path, {
            signal,
            headers: { Authorization: "Bearer " + token, Accept: "application/json" },
        });
        if (!response.ok) {
            let problem;
            try { problem = await response.json(); } catch { /* Empty/non-JSON error body. */ }
            throw new Error(problem?.title || "Siteimprove request failed (" + response.status + ").");
        }
        return response.json();
    }

    settings() { return this.request("settings"); }
    pageUrl(id, culture, signal) {
        const query = culture ? "?culture=" + encodeURIComponent(culture) : "";
        return this.request("document/" + encodeURIComponent(id) + "/url" + query, signal);
    }
}
