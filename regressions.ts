// Regression properties for the App Sale public storefront, one per class of bug already fixed in Plane (MVLCTV).
// Each property names the tasks it guards. Selectors and texts come from app-sale-frontend `dev` and
// mvl-ui-registry `master` as of 2026-11-29.
import { always, eventually, now } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";

// Defaults guard: noHttpErrorCodes (582, 1130), noUncaughtExceptions (1205 `_leaflet_pos`),
// noUnhandledPromiseRejections (1204 "Worker was terminated"), noConsoleErrors (1202, 1203, 1204).
export * from "@antithesishq/bombadil/browser/defaults/properties";
// No `inputs` generator: the fuzzer never types into forms on a shared environment.
export { waitOnce, scroll, clicks, navigation } from "@antithesishq/bombadil/browser/defaults/actions";

// A page may be mid-navigation when a snapshot is taken, so a bad state only counts if it is still there after 3 seconds.
const settles = (bad: () => boolean) => always(now(bad).implies(eventually(() => !bad()).within(3, "seconds")));

// MVLCTV-1038, 1147: images that finished loading with nothing in them.
const brokenImages = extract((state) =>
  Array.from(state.document.images)
    .filter((img) => img.complete && img.naturalWidth === 0 && !!img.getAttribute("src"))
    .map((img) => img.currentSrc || img.src)
    .slice(0, 5),
);
export const noBrokenImages = settles(() => brokenImages.current.length > 0);

// MVLCTV-1212 (undated events), 941, 447: raw values shown to the visitor.
const leakedValues = extract((state) => {
  const text = state.document.body?.innerText ?? "";
  const hits = text.match(/.{0,30}(\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date|01\/01\/1970).{0,30}/g);
  return (hits ?? []).slice(0, 5);
});
export const noLeakedValues = settles(() => leakedValues.current.length > 0);

// MVLCTV-1206 (long breadcrumb, 4px), 856, 735.
const overflowPx = extract((state) => state.document.documentElement.scrollWidth - state.window.innerWidth);
export const noHorizontalOverflow = settles(() => overflowPx.current > 1);

// MVLCTV-874.
const title = extract((state) => state.document.title || "");
export const hasTitle = settles(() => title.current.trim() === "");

// MVLCTV-1202 (API 429), 1130 (unknown CMS block), 727 (search then page 2), 454, 686:
// neither the error boundary nor an inline "could not load the list" message.
const errorScreen = extract((state) => {
  const text = state.document.body?.innerText ?? "";
  const hits = text.match(/Đã có lỗi xảy ra|Chưa tải được (danh sách|bảng hàng)[^.\n]{0,40}/gi);
  return (hits ?? []).slice(0, 3);
});
export const noErrorScreen = settles(() => errorScreen.current.length > 0);

// Route-specific checks. Each entry is a list of human-readable problems, empty when the page is fine.
const routes = extract((state) => {
  const doc = state.document;
  const { pathname, search } = state.window.location;
  const params = new URLSearchParams(search);
  const text = doc.body?.innerText ?? "";
  const h1 = (doc.querySelector("h1")?.textContent ?? "").trim();
  const out = {
    projectFilters: [] as string[],
    notFound: [] as string[],
    subdivision: [] as string[],
    building: [] as string[],
    mapPage: [] as string[],
    unitModal: [] as string[],
    a11y: [] as string[],
  };

  if (pathname === "/du-an") {
    const bar = doc.querySelector('form[aria-label="Lọc danh sách dự án"]');
    const field = (prefix: string) => !!bar?.querySelector(`[role="button"][aria-label^="${prefix}: "]`);
    const filterKeys = ["loai-hinh", "trang-thai", "chu-dau-tu", "tinh", "phuong-xa", "tien-ich", "gia-tu", "gia-den"];
    const filtered = filterKeys.some((key) => params.has(key));
    // MVLCTV-541: a type filter from the URL is shown as selected.
    if (params.has("loai-hinh") && !field("Loại hình")) out.projectFilters.push("541: loai-hinh in URL, field not selected");
    // MVLCTV-728: the investor filter survives the jump from the home page.
    if (params.has("chu-dau-tu") && !field("Chủ đầu tư")) out.projectFilters.push("728: chu-dau-tu in URL, field not selected");
    // MVLCTV-726: a filtered list is not headed "all open projects".
    const heading = (doc.querySelector('h2[aria-live="polite"]')?.textContent ?? "").trim();
    if (filtered && heading.startsWith("Tất cả dự án đang mở bán")) out.projectFilters.push(`726: filtered list headed "${heading}"`);
    // MVLCTV-454: the "coming soon" list does not carry the "open for sale" title.
    if (params.get("trang-thai") === "sap-mo-ban" && !params.has("loai-hinh") && h1.toUpperCase() === "DỰ ÁN ĐANG MỞ BÁN") {
      out.projectFilters.push("454: sap-mo-ban list titled DỰ ÁN ĐANG MỞ BÁN");
    }
    // MVLCTV-686: clearing every filter does not leave an empty list.
    if (!filtered && !params.has("tu-khoa") && !params.has("trang") && text.includes("Không tìm thấy dự án nào phù hợp với bộ lọc")) {
      out.projectFilters.push("686: unfiltered list is empty");
    }
  }

  // MVLCTV-1166, 582: every 404 page has a matching tab title and both ways out.
  if (/^Không tìm thấy (trang|dự án|phân khu|tòa nhà|sự kiện|bài viết)$/.test(h1)) {
    if (!doc.title.startsWith(h1)) out.notFound.push(`1166: title "${doc.title}" does not start with "${h1}"`);
    const main = doc.querySelector("main") ?? doc.body;
    const hrefs = Array.from(main.querySelectorAll("a[href]")).map((a) => a.getAttribute("href"));
    if (!hrefs.includes("/")) out.notFound.push("1166: no link to home");
    if (!hrefs.some((href) => href !== "/" && !!href?.startsWith("/"))) out.notFound.push("1166: no link to a list page");
  }

  // MVLCTV-830: a subdivision page never lists the project's other subdivisions as "project products".
  if (/^\/du-an\/[^/]+\/phan-khu\/[^/]+$/.test(pathname)) {
    const headings = Array.from(doc.querySelectorAll("h2, h3")).map((h) => (h.textContent ?? "").trim());
    if (headings.includes("Sản phẩm dự án")) out.subdivision.push('830: heading "Sản phẩm dự án" on a subdivision page');
    if (doc.querySelector("#san-pham") && !doc.querySelector('a[href="#san-pham"]')) out.subdivision.push("830: #san-pham section without its tab");
  }

  // MVLCTV-990: a building page shows the building locator, not the project one.
  if (/^\/du-an\/[^/]+\/toa\/[^/]+$/.test(pathname) && text.includes("Chỉ căn dự án")) {
    out.building.push('990: "Chỉ căn dự án" on a building page');
  }

  // MVLCTV-897: the full-screen map has no sample image or fake pin.
  if (/^\/du-an\/[^/]+\/ban-do$/.test(pathname)) {
    if (doc.querySelector('img[src*="project-1.webp"]')) out.mapPage.push("897: sample image project-1.webp");
    if (text.includes("R4_15A")) out.mapPage.push("897: fake pin R4_15A");
  }

  // MVLCTV-555: a unit opened from a public list is public.
  if (params.has("can") && text.includes("Căn này hiện không còn công khai")) out.unitModal.push(`555: unit ${params.get("can")} reported as not public`);

  // MVLCTV-874: the mobile drawer is a labelled dialog.
  const drawer = doc.querySelector("#mobile-nav-drawer");
  if (drawer && (drawer.getAttribute("role") !== "dialog" || !drawer.getAttribute("aria-label"))) out.a11y.push("874: mobile drawer is not a labelled dialog");
  // MVLCTV-1206: the breadcrumb stays inside the viewport.
  const crumb = doc.querySelector('nav[aria-label="Breadcrumb"]');
  if (crumb && crumb.getBoundingClientRect().right > state.window.innerWidth + 1) out.a11y.push("1206: breadcrumb wider than the viewport");

  return out;
});

export const projectListFiltersMatchUrl = settles(() => routes.current.projectFilters.length > 0);
export const notFoundPagesAreConsistent = settles(() => routes.current.notFound.length > 0);
export const subdivisionShowsOwnProducts = settles(() => routes.current.subdivision.length > 0);
export const buildingShowsOwnLocator = settles(() => routes.current.building.length > 0);
export const mapPageHasNoFixtures = settles(() => routes.current.mapPage.length > 0);
export const listedUnitIsPublic = settles(() => routes.current.unitModal.length > 0);
export const landmarksAreValid = settles(() => routes.current.a11y.length > 0);
