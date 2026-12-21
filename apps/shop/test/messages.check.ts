/**
 * Self-check for the customer message language. Run from apps/shop:
 * npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node","jsx":"react-jsx"}' test/messages.check.ts
 */
import assert from "node:assert/strict";
import { dictionaries, formatters } from "../lib/i18n";
import { messageWording } from "../lib/messages";

const bn = dictionaries.bn["wa.msg.ready"];
const en = dictionaries.en["wa.msg.ready"];
const own = "স্যার, {shop} থেকে অর্ডার {no} তৈরি।";

// No own wording: the app language until one is picked.
assert.deepEqual(messageWording("ready", undefined, null, "en"), { lang: "en", text: en });
assert.deepEqual(messageWording("ready", "", "bn", "en"), { lang: "bn", text: bn });
// Own wording wins by default, and for its own language; the other language uses the default text.
assert.deepEqual(messageWording("ready", own, null, "en"), { lang: "bn", text: own });
assert.deepEqual(messageWording("ready", own, "bn", "en"), { lang: "bn", text: own });
assert.deepEqual(messageWording("ready", own, "en", "bn"), { lang: "en", text: en });
assert.deepEqual(messageWording("ready", "Sir, {no} is ready", "bn", "en"), { lang: "bn", text: bn });
// Digits follow the message language.
assert.deepEqual([formatters("bn").money(445), formatters("en").money(445)], ["৳৪৪৫", "৳445"]);
console.log("messages.check: all passed");
