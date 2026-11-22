// A web-address suggestion from a typed name, for the browser (client components may not import the catalogue module at
// run time). The same steps as slugify in src/modules/catalogue/rules.ts; only a suggestion: the server validates it
// (validateSlug) and refuses one already taken. A name without Latin letters or digits suggests nothing.
export function suggestSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}
