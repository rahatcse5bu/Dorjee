/**
 * Self-check for lib/voice.ts. From apps/shop:
 *   npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' test/voice.check.ts
 */
import assert from "node:assert/strict";
import { numberValue, parseVoice, VoiceAction, VoiceContext } from "../lib/voice";

// Monday 21 December 2026
const today = new Date(2026, 11, 21);

const bnLabels: Record<string, string[]> = {
  শার্ট: ["লম্বা", "বুক", "কোমর", "হাতা", "কাঁধ", "গলা", "পকেট"],
  প্যান্ট: ["লম্বা", "কোমর", "হিপ", "মুহুরী"],
};
const bn: VoiceContext = {
  clothTypes: ["শার্ট", "প্যান্ট"],
  labelsFor: (type) => bnLabels[type] ?? [],
  booleanLabels: ["পকেট"],
  currentType: "শার্ট",
  today,
};
const enLabels: Record<string, string[]> = {
  Shirt: ["Length", "Chest size", "Waist", "Sleeve", "Pocket"],
  Pant: ["Length", "Waist", "Hip"],
};
const en: VoiceContext = {
  clothTypes: ["Shirt", "Pant"],
  labelsFor: (type) => enLabels[type] ?? [],
  booleanLabels: ["Pocket"],
  currentType: "Shirt",
  today,
};

const check = (text: string, expected: VoiceAction[], ctx = bn) => assert.deepEqual(parseVoice(text, ctx), expected, text);
const type = (t: string, newItem = false): VoiceAction => ({ kind: "clothType", type: t, newItem });
const m = (label: string, value: string): VoiceAction => ({ kind: "measure", label, value });

// Numbers, in digits or words, Bangla or English
const numbers: Array<[string, number]> = [
  ["৩৮", 38], ["38.5", 38.5], ["৩৮.৫", 38.5], ["১,৫০০", 1500], ["1,50,000", 150000], ["১,২০,৫০০", 120500], ["1,000,000", 1000000],
  ["শূন্য", 0], ["এগারো", 11], ["উনিশ", 19], ["একুশ", 21], ["উনত্রিশ", 29], ["আটত্রিশ", 38], ["পঁয়তাল্লিশ", 45],
  ["বাহান্ন", 52], ["উনষাট", 59], ["তেষট্টি", 63], ["উনসত্তর", 69], ["চুয়াত্তর", 74], ["উনআশি", 79], ["অষ্টাশি", 88],
  ["বিরানব্বই", 92], ["নিরানব্বই", 99],
  ["সাড়ে ৩৮", 38.5], ["সোয়া ৩৮", 38.25], ["পৌনে ৩৮", 37.75], ["৩৮ হাফ", 38.5], ["৩৮ দশমিক ৫", 38.5],
  ["পাঁচশো", 500], ["পাঁচশো পঞ্চাশ", 550], ["দেড় হাজার", 1500], ["আড়াইশো", 250], ["এক হাজার দুইশো", 1200],
  ["দুই হাজার পাঁচশো", 2500], ["সাড়ে তিনশো", 350], ["সাড়ে তিন হাজার", 3500],
  ["thirty eight", 38], ["thirty-eight and a half", 38.5], ["38 1/2", 38.5], ["38½", 38.5], ["38 point 5", 38.5],
  ["a hundred", 100], ["one hundred twenty", 120], ["two thousand five hundred", 2500],
];
for (const [text, value] of numbers) assert.equal(numberValue(text), value, text);
assert.equal(numberValue("৩৮ ৪০"), null, "two numbers stay two numbers");

// Measurements, in the shop's words, with spelling and ending variants
check("শার্ট লম্বা ৩০ বুক আটত্রিশ কোমর সাড়ে ৩৪ পকেট লাগবে না", [
  type("শার্ট"), m("লম্বা", "30"), m("বুক", "38"), m("কোমর", "34.5"), m("পকেট", "false"),
]);
check("কাধ ১৮, বুকের মাপ ৪০, গলা: ১৫", [m("কাঁধ", "18"), m("বুক", "40"), m("গলা", "15")]);
check("পকেট", [m("পকেট", "true")]);
check("হিপ ৩৬", [{ kind: "otherType", label: "হিপ" }]);
check("শার্ট বুক ৩৮ প্যান্ট হিপ ৪০ মুহুরি ১৬", [type("শার্ট"), m("বুক", "38"), type("প্যান্ট"), m("হিপ", "40"), m("মুহুরী", "16")]);
check("আরেকটা শার্ট", [type("শার্ট", true)]);
check("বুক ৩৮ না ৩৯", [m("বুক", "38"), m("বুক", "39")]);

// The other language's names for the shop's labels
check("চেস্ট ৪০ লেন্থ ২৮", [m("Chest size", "40"), m("Length", "28")], en);
check("shirt chest 40 and a half length 28 making 500 2 pieces", [
  type("Shirt"), m("Chest size", "40.5"), m("Length", "28"), { kind: "making", value: 500 }, { kind: "qty", value: 2 },
], en);
check("no pocket", [m("Pocket", "false")], en);
check("chest 38 no 39", [m("Chest size", "38"), m("Chest size", "39")], en);

// Money, before or after its name
check("৫০০ টাকা মজুরি ২০০ টাকা অগ্রিম ৫০ টাকা ছাড়", [
  { kind: "making", value: 500 }, { kind: "advance", value: 200 }, { kind: "discount", value: 50 },
]);
check("মজুরি পাঁচশো টাকা, কাপড়ের দাম ১২০০", [{ kind: "making", value: 500 }, { kind: "fabricPrice", value: 1200 }]);
check("অগ্রিম ৫০০ বিকাশে", [{ kind: "advance", value: 500 }, { kind: "method", value: "bkash" }]);

// Quantity
check("দুইটা শার্ট", [type("শার্ট"), { kind: "qty", value: 2 }]);
check("৩ পিস", [{ kind: "qty", value: 3 }]);

// Delivery dates
const delivery = (date: string): VoiceAction => ({ kind: "delivery", date });
check("২৫ তারিখ ডেলিভারি", [delivery("2026-12-25")]);
check("১০ তারিখে দিবেন", [delivery("2027-01-10")]);
check("ডেলিভারি ২৫", [delivery("2026-12-25")]);
check("৭ দিন পর", [delivery("2026-12-28")]);
check("শুক্রবার", [delivery("2026-12-25")]);
check("আগামী সোমবার", [delivery("2026-12-28")]);
check("কাল", [delivery("2026-12-22")]);
check("delivery january 5", [delivery("2027-01-05")], en);
check("25th of December", [delivery("2026-12-25")], en);
check("next week", [delivery("2026-12-28")], en);

// Customer, priority, notes and the rest
check("০১৭১২ ৩৪৫৬৭৮", [{ kind: "phone", value: "01712345678" }]);
check("+880 1712-345678", [{ kind: "phone", value: "01712345678" }]);
check("নাম রহিম উদ্দিন ০১৭১২৩৪৫৬৭৮", [{ kind: "name", text: "রহিম উদ্দিন" }, { kind: "phone", value: "01712345678" }]);
check("জরুরি নোট বোতাম কালো হবে", [{ kind: "priority", value: "urgent" }, { kind: "note", text: "বোতাম কালো হবে" }]);
check("not urgent", [{ kind: "priority", value: "normal" }], en);
check("কাস্টমারের কাপড়, রং নীল", [{ kind: "fabricSource", value: "customer" }, { kind: "color", text: "নীল" }]);
check("কাপড় সুতি", [{ kind: "fabric", text: "সুতি" }]);
check("তৈরি মাপ", [{ kind: "mtype", value: "ready" }]);

// What it can't place, a name waiting for its number, and undo
check("হ্যালো বুক ৩৮", [{ kind: "unknown", text: "হ্যালো" }, m("বুক", "38")]);
check("বুক", [{ kind: "pending", text: "বুক" }]);
check("ভুল হয়েছে", [{ kind: "undo" }]);
check("বুক ৩৮ ভুল", [m("বুক", "38")]);

console.log("voice.check: all passed");
