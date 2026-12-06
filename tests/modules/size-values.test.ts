import { describe, expect, it } from "vitest";
import { newRow, plainNumber, rowErrors, skuOf, toRequest, units } from "../../src/app/admin/products/_components/size-values";

const row = (over = {}) => newRow({ choice: "3-6M", colour: "Beige", price: "790", quantity: "5", ...over });
const check = (over = {}, saved: { sku: string; size: string | null; colour: string | null; status: string }[] = []) => rowErrors([row(over)], 0, saved, "little-cloud", true);

describe("the sizes editor's own checks", () => {
  it("reads whole pieces only, and tells empty apart from zero", () => {
    expect(units("")).toBe("empty");
    expect(units("0")).toBe(0);
    expect(units("৫")).toBe(5);
    expect(units("1,200")).toBe(1200);
    for (const bad of ["-1", "1.5", "abc", "1e3", "2147483648"]) expect(units(bad), bad).toBe("invalid");
  });

  it("accepts a complete row and Bangla digits in the price", () => {
    expect(check()).toEqual({});
    expect(check({ price: "৭৯০.৫০" })).toEqual({});
    expect(plainNumber("৭৯০.৫০")).toBe("790.50");
  });

  it("never invents a quantity: an empty one is asked for, unless the person cannot receive stock", () => {
    expect(check({ quantity: "" }).quantity).toMatch(/Enter 0/);
    expect(rowErrors([row({ quantity: "" })], 0, [], "s", false)).toEqual({});
    expect(toRequest(row({ quantity: "9" }), "s", false).quantity).toBe("");
  });

  it("names the field that is wrong", () => {
    expect(check({ choice: "" })).toHaveProperty("size");
    expect(check({ choice: "other", other: " " })).toHaveProperty("size");
    for (const price of ["", "0", "-5", "7.999", "free"]) expect(check({ price }), price).toHaveProperty("price");
    for (const colour of ["790", "৳ 790", "৭৯০"]) expect(check({ colour }), colour).toHaveProperty("colour");
    expect(check({ sku: "bad sku!" })).toHaveProperty("sku");
  });

  it("finds a duplicate against saved sizes on sale and earlier rows, not against deactivated ones", () => {
    const saved = { sku: "OLD", size: "3-6m", colour: " beige ", status: "active" };
    expect(check({}, [saved]).duplicate).toMatch(/OLD/);
    expect(check({}, [{ ...saved, status: "inactive" }])).toEqual({});
    const rows = [row(), row({ colour: "BEIGE" }), row({ colour: "Rose" })];
    expect(rowErrors(rows, 0, [], "s", true)).toEqual({});
    expect(rowErrors(rows, 1, [], "s", true).duplicate).toMatch(/new row 1/);
    expect(rowErrors(rows, 2, [], "s", true)).toEqual({});
    const none = [row({ choice: "none", colour: "" }), row({ choice: "none", colour: "" })];
    expect(rowErrors(none, 1, [], "s", true)).toHaveProperty("duplicate");
  });

  it("uses the suggested SKU until one is typed, and sends the same request and keys every time", () => {
    const r = row();
    expect(skuOf(r, "little-cloud")).toBe("LITTLE-CLOUD-3-6M-BEIGE");
    expect(skuOf({ ...r, sku: "mine-1" }, "little-cloud")).toBe("MINE-1");
    expect(toRequest(r, "little-cloud", true)).toEqual(toRequest(r, "little-cloud", true));
    expect(r.variantKey).not.toBe(r.receiptKey);
  });
});
