/**
 * Self-check for the customer message language. Run from apps/shop:
 * npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node","jsx":"react-jsx"}' test/messages.check.ts
 */
import assert from "node:assert/strict";
import { dictionaries, formatters } from "../lib/i18n";
import { messageWording, ownWording } from "../lib/messages";

const bn = dictionaries.bn["wa.msg.ready"];
const en = dictionaries.en["wa.msg.ready"];
const ownBn = "স্যার, {shop} থেকে অর্ডার {no} তৈরি।";
const ownEn = "Sir, {no} is ready";

// No own wording: the app language until one is picked.
assert.deepEqual(messageWording("ready", undefined, null, "en"), { lang: "en", text: en });
assert.deepEqual(messageWording("ready", {}, "bn", "en"), { lang: "bn", text: bn });
// Each language has its own wording; a language without any uses its default.
const both = { bn: { ready: ownBn }, en: { ready: ownEn } };
assert.deepEqual(messageWording("ready", both, "bn", "en"), { lang: "bn", text: ownBn });
assert.deepEqual(messageWording("ready", both, "en", "bn"), { lang: "en", text: ownEn });
assert.deepEqual(messageWording("ready", both, null, "en"), { lang: "en", text: ownEn });
assert.deepEqual(messageWording("ready", { bn: { ready: ownBn } }, "en", "bn"), { lang: "en", text: en });
// Older one-language wording counts for the language it's written in.
assert.equal(ownWording({ ready: ownBn }, "ready", "bn"), ownBn);
assert.equal(ownWording({ ready: ownBn }, "ready", "en"), undefined);
assert.equal(ownWording({ ready: ownEn, bn: { ready: ownBn } }, "ready", "en"), ownEn);
// Digits follow the message language.
assert.deepEqual([formatters("bn").money(445), formatters("en").money(445)], ["৳৪৪৫", "৳445"]);
// Typed measurement text shows the language's digits either way.
assert.equal(formatters("bn").digits("38½ / 40.5-1/2"), "৩৮½ / ৪০.৫-১/২");
assert.equal(formatters("en").digits("৩৮.৫ x 12"), "38.5 x 12");
console.log("messages.check: all passed");
