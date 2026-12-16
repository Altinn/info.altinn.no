import "./panel.js";

let panel;

export function onInit(host) {
  const element = host.getHostElement?.() ?? host;
  // Umbraco also loads backoffice entry points in its preview shell, which has no help menu to open the panel from.
  if (element.localName === "umb-preview") return;
  panel?.remove();
  panel = document.createElement("infoportal-editor-guides-panel");
  element.shadowRoot?.appendChild(panel);
}

export function onUnload() {
  panel?.remove();
  panel = undefined;
}
