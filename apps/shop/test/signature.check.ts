/**
 * Self-check for the drawn signature. Run from apps/shop:
 * npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' test/signature.check.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signatureBox, toPath } from "../lib/signature";

// Strokes, a tap (dot), and points outside the pad.
const path = toPath([[[10.4, 20], [30, 40]], [[50, 60]], [[-5, 900], [700, 0]], []]);
assert.equal(path, "M10 20L30 40M50 60L50 60M0 200L600 0");
assert.equal(toPath([]), "");
assert.equal(signatureBox("M10 20L30 40M50 60L50 60"), "4 14 52 52");

// The API's own pattern accepts what the pad makes (and removal), and nothing that isn't a drawing.
const dto = readFileSync("../api/src/modules/shops/dto/update-shop.dto.ts", "utf8");
const api = new RegExp(/SIGNATURE = \/(.+)\/;/.exec(dto)![1]);
for (const ok of [path, ""]) assert.ok(api.test(ok), ok);
for (const bad of ["M10 20", "<script>", 'M1 1L2 2"/><script>', "url(http://x)", "M1 1L2 2\n"]) assert.ok(!api.test(bad), bad);
const started = Date.now();
assert.ok(!api.test("M1 1" + "L1 1".repeat(7400) + "x"));
assert.ok(Date.now() - started < 200, "pattern must stay fast on long bad input");
console.log("signature.check: all passed");
