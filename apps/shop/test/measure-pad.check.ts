/**
 * Self-check for the measurement number pad. Run from apps/shop:
 * npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' test/measure-pad.check.ts
 */
import assert from "node:assert/strict";
import { applyKey, PadKey } from "../lib/measure-pad";

const type = (keys: PadKey[], start = "") => keys.reduce(applyKey, start);
assert.equal(type(["3", "8", { fraction: 0.5 }]), "38.5");
assert.equal(type([{ fraction: 0.25 }], "38.75"), "38.25");
assert.equal(type([{ fraction: 0.75 }]), "0.75");
assert.equal(type([{ step: 0.5 }], "38"), "38.5");
assert.equal(type([{ step: -0.5 }, { step: -0.5 }], "0.5"), "0");
assert.equal(type([{ step: 0.5 }], "abc"), "0.5");
assert.equal(type([".", ".", "5"]), "0.5");
assert.equal(type(["0", "7"]), "7");
assert.equal(type(["4", "0", ".", "2", "5", "9"]), "40.25");
assert.equal(type(["1", "2", "3", "4", "5", "6", "7"]), "123456");
assert.equal(type(["back"], "38.5"), "38.");
assert.equal(type(["clear"], "38.5"), "");
console.log("measure-pad.check: all passed");
