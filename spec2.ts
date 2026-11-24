import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";

// Defaults: all properties and all actions, including typing into inputs.
export * from "@antithesishq/bombadil/browser/defaults";

const brokenImages = extract((state) =>
  Array.from(state.document.images)
    .filter((img) => img.complete && img.naturalWidth === 0 && !!img.getAttribute("src"))
    .map((img) => img.currentSrc || img.src)
    .slice(0, 5),
);
export const noBrokenImages = always(() => brokenImages.current.length === 0);

const leakedValues = extract((state) => {
  const text = state.document.body?.innerText ?? "";
  const hits = text.match(/.{0,30}(\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date).{0,30}/g);
  return (hits ?? []).slice(0, 5);
});
export const noLeakedValues = always(() => leakedValues.current.length === 0);

const overflowPx = extract(
  (state) => state.document.documentElement.scrollWidth - state.window.innerWidth,
);
export const noHorizontalOverflow = always(() => overflowPx.current <= 1);

const title = extract((state) => state.document.title || "");
export const hasTitle = always(() => title.current.trim() !== "");
