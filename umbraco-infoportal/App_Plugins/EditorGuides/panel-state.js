const listeners = new Set();
let open = false;

export const editorGuidesPanel = {
  get isOpen() {
    return open;
  },
  setOpen(value) {
    if (open === value) return;
    open = value;
    for (const listener of listeners) listener(open);
  },
  toggle() {
    this.setOpen(!open);
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
