import { describe, expect, it } from "vitest";
import { suggestSku } from "../../src/app/admin/products/_components/variant-fields";
import { suggestSlug } from "../../src/app/admin/categories/slug-suggestion";
import { normalizeSku, slugify } from "../../src/modules/catalogue/rules";

// The SKU suggestion on the new-variant form: only a starting point, but always in the stored form.
describe("suggestSku", () => {
  it("joins the product's web address, size and colour in capitals", () => {
    expect(suggestSku("grey-button-romper", "0-3M", "Navy")).toBe("GREY-BUTTON-ROMPER-0-3M-NAVY");
    expect(suggestSku("cloud-bodysuit", "6-12 m", "")).toBe("CLOUD-BODYSUIT-6-12-M");
  });
  it("drops what a SKU cannot hold and stays a valid SKU of at most 64 characters", () => {
    const long = suggestSku("a-very-long-product-web-address-for-a-fictional-romper-set", "Size 12–18 months", "Café crème / ivory");
    expect(long.length).toBeLessThanOrEqual(64);
    expect(normalizeSku(long)).toBe(long);
    expect(suggestSku("romper", "নীল", "সাদা")).toBe("ROMPER");
  });
});

describe("suggestSlug (category web address in the browser)", () => {
  it("agrees with the server's slugify for Latin names and suggests nothing for a Bangla-only name", () => {
    for (const name of ["Baby Sets", "  Rompers & Bodysuits ", "Café crème", "Winter 2026 / Knitwear"]) expect(suggestSlug(name)).toBe(slugify(name));
    expect(suggestSlug("শিশুদের সেট")).toBe("");
  });
});
