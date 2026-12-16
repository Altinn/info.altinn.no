const HEADINGS = "h2, h3";

/**
 * Gives each H2 and H3 in the markup an id, unless it has one, and lists them as a table of contents, with each H3
 * under the H2 before it.
 * @param {string} markup Sanitised guide markup.
 * @returns {{ markup: string, entries: { id: string, text: string, children: { id: string, text: string }[] }[] }}
 */
export function withTableOfContents(markup) {
  const template = document.createElement("template");
  template.innerHTML = markup;
  const usedIds = new Set([...template.content.querySelectorAll("[id]")].map((element) => element.id));

  const entries = [];
  for (const heading of template.content.querySelectorAll(HEADINGS)) {
    const text = heading.textContent.trim();
    if (!text) continue;
    heading.id ||= uniqueId(slug(text), usedIds);
    addEntry(entries, heading.localName, { id: heading.id, text });
  }

  return { markup: template.innerHTML, entries };
}

function addEntry(entries, level, entry) {
  const parent = entries.at(-1);
  if (level === "h3" && parent) {
    parent.children.push(entry);
    return;
  }
  entries.push({ ...entry, children: [] });
}

function slug(text) {
  const ascii = text
    .toLowerCase()
    .replaceAll("æ", "ae")
    .replaceAll("ø", "o")
    .replaceAll("å", "a")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return ascii.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "overskrift";
}

function uniqueId(base, usedIds) {
  let id = base;
  for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
  usedIds.add(id);
  return id;
}
