/**
 * Self-check for the shop's stock and fabric lists (lib/orders.ts, lib/inventory.ts). From apps/shop:
 *   npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' test/stock-lists.check.ts
 */
import assert from "node:assert/strict";
import { MATERIAL_CATEGORIES, MATERIAL_UNITS, stockLabel } from "../lib/inventory";
import { EMPTY_CATALOG, FABRIC_SUGGESTIONS, normalizeCatalog } from "../lib/orders";

// A shop that never edited its lists gets the built-in ones.
const fresh = normalizeCatalog({ clothTypes: ["Shirt"] });
assert.deepEqual(fresh.stockCategories, MATERIAL_CATEGORIES);
assert.deepEqual(fresh.stockUnits, MATERIAL_UNITS);
assert.deepEqual(fresh.fabricNames, FABRIC_SUGGESTIONS);
assert.deepEqual(normalizeCatalog(null), EMPTY_CATALOG);

// Its own lists are kept, in its order; an empty fabric list means no suggestions.
const own = normalizeCatalog({ stockCategories: ["থান", "fabric"], stockUnits: ["গজ"], fabricNames: [] });
assert.deepEqual(own.stockCategories, ["থান", "fabric"]);
assert.deepEqual(own.stockUnits, ["গজ"]);
assert.deepEqual(own.fabricNames, []);

// Types and units are never empty: an empty one falls back to the built-in list.
const empty = normalizeCatalog({ stockCategories: [], stockUnits: [] });
assert.deepEqual([empty.stockCategories, empty.stockUnits], [MATERIAL_CATEGORIES, MATERIAL_UNITS]);

// Built-in keys are translated; the shop's own words show as typed.
const t = (key: string) => `<${key}>`;
assert.equal(stockLabel(t, "cat", "fabric"), "<stock.cat.fabric>");
assert.equal(stockLabel(t, "unit", "yard"), "<stock.unit.yard>");
assert.equal(stockLabel(t, "unit", "গজ"), "গজ");
assert.equal(stockLabel(t, "cat", "yard"), "yard"); // a unit key isn't a type

// Each catalog gets its own copies: editing one shop's list can't change the defaults.
fresh.stockCategories.push("x");
fresh.fabricNames.push("x");
assert.ok(!MATERIAL_CATEGORIES.includes("x") && !FABRIC_SUGGESTIONS.includes("x") && !EMPTY_CATALOG.fabricNames.includes("x"));

console.log("stock-lists.check: all passed");
