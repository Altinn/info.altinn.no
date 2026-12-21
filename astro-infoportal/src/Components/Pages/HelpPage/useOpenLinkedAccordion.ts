import { useEffect } from "react";

/**
 * Opens the accordion that the fragment of the URL points to. A browser scrolls
 * to a closed `<details>` but leaves it closed, and the server never sees the
 * fragment, so it cannot render the accordion open.
 */
export function useOpenLinkedAccordion(): void {
  useEffect(() => {
    openAccordionInFragment();
    window.addEventListener("hashchange", openAccordionInFragment);
    return () =>
      window.removeEventListener("hashchange", openAccordionInFragment);
  }, []);
}

function openAccordionInFragment(): void {
  const id = fragmentId();
  if (!id) return;

  const target = document.getElementById(id);
  if (target instanceof HTMLDetailsElement) target.open = true;
}

function fragmentId(): string {
  const fragment = window.location.hash.slice(1);
  try {
    return decodeURIComponent(fragment);
  } catch {
    // Not valid percent-encoding, so it cannot have come from a copied link
    return fragment;
  }
}
