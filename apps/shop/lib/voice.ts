/**
 * Voice (or typed) order entry: turns one spoken line into changes for the new-order
 * form. Pure, so test/voice.check.ts can run it without a browser.
 *
 * Knows the shop's own cloth types and measurement names, common names for them in
 * the other language (বুক = Chest), numbers in digits or words in Bangla and English
 * (আটত্রিশ, সাড়ে ৩৮, দেড় হাজার, thirty eight and a half), delivery dates (২৫ তারিখ,
 * ৭ দিন পর, শুক্রবার) and Bangladeshi mobile numbers.
 */

export type VoiceAction =
  | { kind: "clothType"; type: string; newItem: boolean }
  /** value: a number as text, or "true" / "false" for yes/no measurements. */
  | { kind: "measure"; label: string; value: string }
  /** A measurement name that belongs to another cloth type. */
  | { kind: "otherType"; label: string }
  | { kind: "making" | "fabricPrice" | "discount" | "advance" | "qty"; value: number }
  /** yyyy-mm-dd */
  | { kind: "delivery"; date: string }
  | { kind: "priority"; value: "normal" | "urgent" }
  | { kind: "mtype"; value: "taken" | "ready" }
  | { kind: "fabricSource"; value: "customer" | "shop" }
  | { kind: "method"; value: "cash" | "bkash" | "nagad" | "card" }
  /** 01XXXXXXXXX */
  | { kind: "phone"; value: string }
  | { kind: "name" | "note" | "fabric" | "color" | "style" | "tailor"; text: string }
  | { kind: "undo" }
  | { kind: "unknown"; text: string }
  /** A name said without its value ("বুক", then a pause): the next line can finish it. */
  | { kind: "pending"; text: string };

export interface VoiceContext {
  clothTypes: string[];
  /** Measurement names for a cloth type. */
  labelsFor: (clothType: string) => string[];
  /** Measurement names answered yes/no. */
  booleanLabels: string[];
  /** The cloth type of the item being filled. */
  currentType: string;
  today: Date;
}

// ---------------------------------------------------------------------------
// Words

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** A word in a form that ignores case, digit script and common Bangla spelling variants. */
export function normWord(word: string) {
  return word
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d\u0981]/g, "") // zero-width joiners; chandrabindu (পাঁচ = পাচ)
    .replace(/\u09c0/g, "\u09bf") // ী → ি
    .replace(/\u09c2/g, "\u09c1") // ূ → ু
    .replace(/\u0988/g, "\u0987") // ঈ → ই
    .replace(/\u098a/g, "\u0989") // ঊ → উ
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

interface Token {
  raw: string;
  norm: string;
  phone?: string;
}

function tokenize(text: string): Token[] {
  return text
    .replace(/[\u200c\u200d]/g, "")
    // 1,500 and 1,50,000 → plain digits (no lookbehind: older iOS Safari can't parse it)
    .replace(/(^|[^0-9০-৯])([0-9০-৯]{1,3}(?:[,،][0-9০-৯]{2,3})*[,،][0-9০-৯]{3})(?![0-9০-৯])/g, (_, pre: string, n: string) => pre + n.replace(/[,،]/g, ""))
    .replace(/([0-9০-৯])(?=[^\s0-9০-৯./])/g, "$1 ") // ২টা → ২ টা, 25th → 25 th
    .replace(/([^\s0-9০-৯./+])(?=[0-9০-৯])/g, "$1 ") // বুক৩৮ → বুক ৩৮
    .replace(/[^\p{L}\p{M}\p{N}./+'৳]+/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^['./]+|['./+]+$/g, ""))
    .filter(Boolean)
    .map((raw) => ({ raw, norm: normWord(raw) }));
}

/** Joins digit groups that together read as a Bangladeshi mobile number: ০১৭১২ ৩৪৫ ৬৭৮. */
function mergePhones(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    let digits = "";
    let j = i;
    while (j < tokens.length && /^\+?\d+$/.test(tokens[j].norm) && digits.replace(/^\+?88/, "").length < 11) {
      digits += tokens[j].norm;
      j++;
    }
    const local = digits.replace(/^\+?88(?=01)/, "");
    if (/^01[3-9]\d{8}$/.test(local)) {
      out.push({ raw: tokens.slice(i, j).map((t) => t.raw).join(" "), norm: local, phone: local });
      i = j - 1;
    } else out.push(tokens[i]);
  }
  return out;
}

const words = (list: string) => list.split(",").map((w) => normWord(w.trim())).filter(Boolean);
const setOf = (list: string) => new Set(words(list));
function mapOf<T>(entries: Array<[string, T]>) {
  const map = new Map<string, T>();
  for (const [list, value] of entries) for (const w of words(list)) map.set(w, value);
  return map;
}

/** কাপড়ের → কাপড়: a key matches the word with or without the "of" ending. */
const GENITIVE = words("য়ের, ের, এর");
function stem(norm: string) {
  for (const end of GENITIVE) if (norm.endsWith(end) && norm.length - end.length >= 2) return norm.slice(0, -end.length);
  return norm;
}

/** Endings a spoken word may carry and still be the key: বুকের, হাতার, কোমরে, shirts. */
const SUFFIXES = words("য়ের, য়, ের, এর, র, ে, তে, কে, টা, টার, টি, টির, s, es, 's");
function sameWord(word: string, key: string) {
  return word === key || (key.length >= 2 && word.startsWith(key) && SUFFIXES.includes(word.slice(key.length)));
}

const keyTokens = (phrase: string) => tokenize(phrase).map((t) => stem(t.norm));

// ---------------------------------------------------------------------------
// Numbers

// 0–99: Bangla has a separate word for each. Variants are split by "|".
const BN_NUMBERS = (
  "শূন্য|শুন্য এক দুই|দু তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো|এগার বারো|বার তেরো|তের চৌদ্দ|চোদ্দ " +
  "পনেরো|পনের ষোলো|ষোল সতেরো|সতের আঠারো|আঠার উনিশ বিশ|কুড়ি একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ " +
  "উনত্রিশ ত্রিশ|তিরিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ উনচল্লিশ চল্লিশ " +
  "একচল্লিশ বিয়াল্লিশ|বেয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ উনপঞ্চাশ পঞ্চাশ " +
  "একান্ন বাহান্ন|বায়ান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন উনষাট ষাট একষট্টি বাষট্টি তেষট্টি " +
  "চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি উনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর " +
  "সাতাত্তর আটাত্তর উনআশি|উনাশি আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টাশি উননব্বই নব্বই " +
  "একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই"
).split(" ");
const EN_UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const NUMBER_WORDS = new Map<string, number>();
BN_NUMBERS.forEach((variants, n) => variants.split("|").forEach((w) => NUMBER_WORDS.set(normWord(w), n)));
EN_UNITS.forEach((w, n) => NUMBER_WORDS.set(w, n));
for (const [w, n] of Object.entries(EN_TENS)) NUMBER_WORDS.set(w, n);
NUMBER_WORDS.set(normWord("দেড়"), 1.5);
NUMBER_WORDS.set(normWord("আড়াই"), 2.5);

const MULTIPLIERS = mapOf<number>([["শো, শ, শত, hundred", 100], ["হাজার, thousand", 1000], ["লাখ, লক্ষ, lakh, lac", 100000]]);
/** পাঁচশো, দুহাজার: a number word with its multiplier stuck on. Longest first. */
const SCALE_ENDINGS: Array<[string, number]> = [["হাজার", 1000], ["শো", 100], ["শত", 100], ["শ", 100]].map(([w, n]) => [normWord(w as string), n as number]);
/** দুইটা, একটি, দুটো: counting words. */
const CLASSIFIERS = words("টা, টি, টো, খানা, খান");
const FRACTION_BEFORE = mapOf<number>([["সাড়ে", 0.5], ["সোয়া", 0.25], ["পৌনে", -0.25]]);
const FRACTION_AFTER = mapOf<number>([["half, হাফ, আধা, ½", 0.5], ["quarter, কোয়ার্টার, ¼", 0.25], ["¾", 0.75]]);
const POINT = setOf("point, দশমিক, পয়েন্ট, পয়েন্ট, dot");

function numberWord(norm: string): { value: number; scale: number } | null {
  if (/^\d+(\.\d+)?$/.test(norm)) return { value: Number(norm), scale: 1 };
  const direct = NUMBER_WORDS.get(norm);
  if (direct !== undefined) return { value: direct, scale: 1 };
  for (const [ending, scale] of SCALE_ENDINGS) {
    const root = norm.endsWith(ending) ? NUMBER_WORDS.get(norm.slice(0, -ending.length)) : undefined;
    if (root !== undefined) return { value: root * scale, scale };
  }
  return null;
}

function counted(norm: string) {
  for (const ending of CLASSIFIERS) {
    const root = norm.endsWith(ending) ? NUMBER_WORDS.get(norm.slice(0, -ending.length)) : undefined;
    if (root !== undefined && Number.isInteger(root)) return root;
  }
  return null;
}

interface NumberRead {
  value: number;
  next: number;
  /** Said as a count: দুইটা, ২ টা. */
  cls: boolean;
}

function readNumber(t: Token[], i: number): NumberRead | null {
  const w = (k: number) => t[k]?.norm ?? "";
  let j = i;
  const before = FRACTION_BEFORE.get(w(j));
  if (before !== undefined) j++;
  if (before === undefined) {
    const n = counted(w(j));
    if (n !== null) return { value: n, next: j + 1, cls: true };
  }

  let total = 0;
  let group = 0;
  let any = false;
  // A number that follows a multiplier must be smaller than it (হাজার পাঁচশো, hundred twenty).
  let limit = Infinity;
  let fractionScale = 0;
  let afterTens = false;
  if (w(j) === "a" && MULTIPLIERS.has(w(j + 1))) {
    group = 1;
    any = true;
    j++;
  }
  while (j < t.length && !t[j].phone) {
    const mult = MULTIPLIERS.get(w(j));
    if (mult !== undefined) {
      if (!any) break;
      if (mult === 100) group = (group || 1) * 100;
      else {
        total += (group || 1) * mult;
        group = 0;
      }
      if (!fractionScale) fractionScale = mult;
      limit = mult;
      afterTens = false;
      j++;
      continue;
    }
    const word = numberWord(w(j));
    if (!word) break;
    // Two numbers in a row are two numbers, except "thirty eight" and after a multiplier.
    const unit = EN_UNITS.indexOf(w(j));
    if (any && !((limit !== Infinity && word.value < limit) || (afterTens && unit > 0 && unit < 10))) break;
    if (word.scale >= 1000) {
      total += word.value;
      group = 0;
    } else group += word.value;
    if (word.scale > 1) {
      limit = word.scale;
      if (!fractionScale) fractionScale = word.scale;
    }
    afterTens = EN_TENS[w(j)] !== undefined;
    any = true;
    j++;
  }
  if (!any) return null;

  let value = total + group;
  if (before !== undefined) value += before * (fractionScale || 1);
  else {
    // 38 and a half, ৩৮ হাফ, 38 1/2, ৩৮ দশমিক ৫
    let k = j;
    if (w(k) === "and") k++;
    if (w(k) === "a") k++;
    const half = FRACTION_AFTER.get(w(k));
    const slash = /^(\d+)\/(\d+)$/.exec(w(j));
    if (half !== undefined && (k === j || w(j) === "and")) {
      value += half;
      j = k + 1;
    } else if (slash && Number(slash[1]) < Number(slash[2])) {
      value += Number(slash[1]) / Number(slash[2]);
      j++;
    } else if (POINT.has(w(j)) && Number.isInteger(value)) {
      const digits = w(j + 1);
      const digitWord = NUMBER_WORDS.get(digits);
      if (/^\d+$/.test(digits)) {
        value = Number(`${value}.${digits}`);
        j += 2;
      } else if (digitWord !== undefined && Number.isInteger(digitWord) && digitWord < 10) {
        value += digitWord / 10;
        j += 2;
      }
    }
  }
  let cls = false;
  if (CLASSIFIERS.includes(w(j))) {
    cls = true;
    j++;
  }
  return Number.isFinite(value) ? { value, next: j, cls } : null;
}

/** The value of a text that is only a number ("সাড়ে ৩৮" → 38.5), or null. */
export function numberValue(text: string) {
  const t = tokenize(text);
  const n = readNumber(t, 0);
  return n && n.next === t.length ? n.value : null;
}

const format = (n: number) => String(Math.round(n * 100) / 100);

// ---------------------------------------------------------------------------
// Dates

const WEEKDAYS = mapOf<number>([
  ["রবিবার, রোববার, sunday", 0],
  ["সোমবার, monday", 1],
  ["মঙ্গলবার, tuesday", 2],
  ["বুধবার, wednesday", 3],
  ["বৃহস্পতিবার, বিষ্যুদবার, বেস্পতিবার, thursday", 4],
  ["শুক্রবার, friday", 5],
  ["শনিবার, saturday", 6],
]);
const MONTHS = mapOf<number>([
  ["জানুয়ারি, january, jan", 0],
  ["ফেব্রুয়ারি, february, feb", 1],
  ["মার্চ, march", 2],
  ["এপ্রিল, april, apr", 3],
  ["মে, may", 4],
  ["জুন, june, jun", 5],
  ["জুলাই, july, jul", 6],
  ["আগস্ট, আগষ্ট, august, aug", 7],
  ["সেপ্টেম্বর, september, sept, sep", 8],
  ["অক্টোবর, october, oct", 9],
  ["নভেম্বর, november, nov", 10],
  ["ডিসেম্বর, december, dec", 11],
]);
const RELATIVE_DAYS = mapOf<number>([["আজ, আজকে, today", 0], ["কাল, কালকে, আগামীকাল, tomorrow", 1], ["পরশু, পরশুদিন", 2]]);
const DATE_LEADS = setOf("আগামী, সামনের, next, this, on, in, after, by, within");
const ORDINALS = mapOf<true>([["th, st, nd, rd, তারিখ, date", true]]);
const DAY_UNITS = mapOf<number>([["দিন, day, days", 1], ["সপ্তাহ, হপ্তা, week, weeks", 7]]);
const MONTH_UNITS = mapOf<true>([["মাস, month, months", true]]);
const AFTER = mapOf<true>([["পর, পরে, later, after, বাদে, মধ্যে", true]]);

/** Looks a date word up with or without a Bangla ending: শুক্রবারে, তারিখে, দিনের. */
const DATE_ENDINGS = words("ের, এর, ে, তে, এ, র");
function dateWord<T>(map: Map<string, T>, norm: string): T | undefined {
  const direct = map.get(norm);
  if (direct !== undefined) return direct;
  for (const end of DATE_ENDINGS) {
    const value = norm.endsWith(end) ? map.get(norm.slice(0, -end.length)) : undefined;
    if (value !== undefined) return value;
  }
  return undefined;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (today: Date, days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);

/** The next date (today or later) with this day of the month, in `month` if given. */
function onDay(today: Date, day: number, month?: number) {
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const start = addDays(today, 0);
  let d = new Date(start.getFullYear(), month ?? start.getMonth(), day);
  if (d < start) d = month === undefined ? new Date(start.getFullYear(), start.getMonth() + 1, day) : new Date(start.getFullYear() + 1, month, day);
  return d.getDate() === day ? ymd(d) : null;
}

function readDate(t: Token[], i: number, today: Date): { date: string; next: number } | null {
  const w = (k: number) => t[k]?.norm ?? "";
  let j = i;
  while (DATE_LEADS.has(w(j))) j++;
  const relative = dateWord(RELATIVE_DAYS, w(j));
  if (relative !== undefined) return { date: ymd(addDays(today, relative)), next: j + 1 };
  if (w(j) === "day" && w(j + 1) === "after" && w(j + 2) === "tomorrow") return { date: ymd(addDays(today, 2)), next: j + 3 };
  const weekday = dateWord(WEEKDAYS, w(j));
  if (weekday !== undefined) return { date: ymd(addDays(today, (weekday - today.getDay() + 7) % 7 || 7)), next: j + 1 };
  // next week, আগামী সপ্তাহে
  if (j > i && dateWord(DAY_UNITS, w(j)) === 7) return { date: ymd(addDays(today, 7)), next: j + 1 };

  const monthFirst = dateWord(MONTHS, w(j));
  if (monthFirst !== undefined) {
    const n = readNumber(t, j + 1);
    const date = n && onDay(today, n.value, monthFirst);
    if (!n || !date) return null;
    return { date, next: dateWord(ORDINALS, w(n.next)) ? n.next + 1 : n.next };
  }

  const n = readNumber(t, j);
  if (!n || n.cls) return null;
  let k = n.next;
  const ordinal = !!dateWord(ORDINALS, w(k));
  if (ordinal) k++;
  if (w(k) === "of") k++;
  const month = dateWord(MONTHS, w(k));
  if (month !== undefined || ordinal) {
    const date = onDay(today, n.value, month);
    return date ? { date, next: month !== undefined ? k + 1 : k } : null;
  }
  if (!Number.isInteger(n.value) || n.value < 0 || n.value > 365) return null;
  const unit = dateWord(DAY_UNITS, w(k));
  const months = dateWord(MONTH_UNITS, w(k));
  if (!unit && !months) return null;
  k++;
  if (dateWord(AFTER, w(k))) k++;
  const date = unit ? addDays(today, n.value * unit) : new Date(today.getFullYear(), today.getMonth() + n.value, today.getDate());
  return { date: ymd(date), next: k };
}

// ---------------------------------------------------------------------------
// What the shop's words mean

/** Names for the same measurement; used only when one of the shop's labels is among them. */
const MEASURE_SYNONYMS = [
  "length, লম্বা, লম্বাই, লেন্থ, লেংথ, ঝুল",
  "chest, bust, বুক, চেস্ট, ছাতি",
  "waist, কোমর, ওয়েস্ট",
  "hip, hips, seat, হিপ, সিট",
  "shoulder, কাঁধ, শোল্ডার, পুট",
  "sleeve, sleeves, হাতা, স্লিভ",
  "neck, collar, গলা, কলার, নেক",
  "cuff, মুহুরি, মোহরি, মহুরি, কাফ",
  "thigh, রান, থাই, উরু",
  "knee, হাঁটু",
  "armhole, আর্মহোল, বগল",
  "belly, stomach, পেট",
].map((list) => new Set(list.split(",").map((w) => keyTokens(w).join(" "))));

const TYPE_SYNONYMS = [
  "shirt, শার্ট, সার্ট",
  "pant, pants, trouser, trousers, প্যান্ট, ট্রাউজার",
  "panjabi, punjabi, kurta, পাঞ্জাবি, কুর্তা",
  "pajama, pyjama, পায়জামা, পাজামা",
  "salwar, shalwar, সালোয়ার, সেলোয়ার",
  "kameez, kamiz, কামিজ",
  "blouse, ব্লাউজ",
  "coat, blazer, কোট, ব্লেজার",
  "suit, স্যুট",
  "koti, waistcoat, vest, কটি, ওয়েস্টকোট",
  "fotua, ফতুয়া",
  "borka, burqa, বোরকা, বোরখা",
  "gown, গাউন",
  "petticoat, পেটিকোট",
  "frock, ফ্রক",
  "sherwani, শেরওয়ানি",
  "lehenga, লেহেঙ্গা",
].map((list) => new Set(list.split(",").map((w) => keyTokens(w).join(" "))));

type Field =
  | "making" | "fabricPrice" | "fabric" | "qty" | "delivery" | "advance" | "discount" | "urgent" | "normal"
  | "note" | "name" | "color" | "style" | "tailor" | "ready" | "taken" | "ownFabric" | "shopFabric"
  | "cash" | "bkash" | "nagad" | "card" | "another" | "undo";

const FIELD_WORDS: Array<[string, Field]> = [
  ["মজুরি, সেলাই, সেলাই খরচ, সেলাইয়ের দাম, মেকিং, making, making charge, charge, stitching, দাম, price", "making"],
  ["কাপড়ের দাম, fabric price, cloth price, fabric cost", "fabricPrice"],
  ["কাপড়, fabric, ফেব্রিক, ফ্যাব্রিক", "fabric"],
  ["পিস, piece, pieces, pcs, quantity, qty, সংখ্যা, কোয়ান্টিটি", "qty"],
  ["ডেলিভারি, delivery, deliver, ডেলিভারি ডেট, delivery date, date, তারিখ, ডেট", "delivery"],
  ["অগ্রিম, অ্যাডভান্স, এডভান্স, advance, জমা, deposit", "advance"],
  ["ছাড়, ডিসকাউন্ট, discount, কম", "discount"],
  ["জরুরি, আর্জেন্ট, urgent, ইমার্জেন্সি, emergency, express, এক্সপ্রেস", "urgent"],
  ["নরমাল, normal, সাধারণ", "normal"],
  ["নোট, note, notes, মন্তব্য", "note"],
  ["নাম, name, কাস্টমার, customer, কাস্টমারের নাম, customer name", "name"],
  ["রং, রঙ, কালার, color, colour", "color"],
  ["স্টাইল, style, ডিজাইন, design", "style"],
  ["কারিগর, টেইলার, টেইলর, tailor, assign, দর্জি", "tailor"],
  ["তৈরি মাপ, রেডি মাপ, জামার মাপ, নমুনা, স্যাম্পল, sample, ready made, readymade, ready garment", "ready"],
  ["নেওয়া মাপ, নেয়া মাপ, শরীরের মাপ, বডি মাপ, body measurement", "taken"],
  ["কাস্টমারের কাপড়, নিজের কাপড়, own fabric, customer fabric, customer's fabric", "ownFabric"],
  ["দোকানের কাপড়, আমাদের কাপড়, shop fabric, shop's fabric, our fabric", "shopFabric"],
  ["ক্যাশ, cash", "cash"],
  ["বিকাশ, bkash", "bkash"],
  ["nagad", "nagad"],
  ["কার্ড, card", "card"],
  ["আরেকটা, আরেকটি, আরও একটা, আরো একটা, another, one more", "another"],
  ["undo, আনডু, ভুল, ভুল হয়েছে, ভুল হইছে, মুছে ফেলো, মুছে দাও, আগেরটা বাদ", "undo"],
];
const MONEY_FIELDS = new Set<Field>(["making", "fabricPrice", "fabric", "advance", "discount"]);

/** Said around values; ignored. */
const FILLERS = setOf(
  "এবং, আর, ও, and, then, also, তারপর, এরপর, হল, হলো, হচ্ছে, হবে, হয়, is, are, was, be, দাও, দিন, দেন, দিবেন, দেবেন, " +
    "দিয়ে, দিও, লিখ, লিখো, লিখুন, লেখ, লেখো, করো, করুন, করেন, কর, set, put, make, the, a, an, of, to, for, at, তো, যে, " +
    "মাপ, মাপটা, সাইজ, size, measurement, measurements, ইঞ্চি, inch, inches, সেমি, cm, টাকা, টাকার, taka, tk, ৳, " +
    "ok, okay, ওকে, আচ্ছা, জি, জ্বি, please, প্লিজ, একটু, এর, টা, টি, পর, পরে, in, ফোন, phone, মোবাইল, mobile, নম্বর, " +
    "নাম্বার, number, নং, অর্ডার, order, আইটেম, item, উনার, ওনার, তার, এই, এটা, ওটা, it, লাগবে, চাই, আছে, yes, হ্যাঁ, " +
    "না, no, not, sorry, সরি, মানে, বরং, শুধু",
);
const CONNECTORS = setOf("এবং, আর, ও, and, then, তারপর, এরপর");
const UNITS = setOf("ইঞ্চি, inch, inches, সেমি, cm, টাকা, টাকার, taka, tk, ৳");
const MONEY_UNITS = setOf("টাকা, টাকার, taka, tk, ৳");
/** Right before a number, these mean "I meant": বুক ৩৮ না ৩৯. */
const CORRECTIONS = setOf("না, no, sorry, সরি, মানে, বরং");
const YES = setOf("হ্যাঁ, হ্যা, হা, হুম, আছে, লাগবে, চাই, হবে, দিবেন, দিও, দেন, দাও, yes, yeah, yep, yup, with, true, ইয়েস, ok, okay, ওকে");
const NO = setOf("না, নাই, নেই, নয়, no, not, without, false, নো, নাহ");
/** "Chest size" also answers to "Chest". */
const GENERIC = setOf("মাপ, সাইজ, size, measurement, measure");

type Target =
  | { kind: "measure"; label: string; yesNo: boolean }
  | { kind: "otherType"; label: string }
  | { kind: "clothType"; type: string }
  | { kind: "field"; field: Field };

interface Key {
  toks: string[];
  target: Target;
}

/** A label as said in full, and without a trailing মাপ / size. */
function labelForms(label: string) {
  const toks = tokenize(label);
  let n = toks.length;
  while (n > 1 && GENERIC.has(stem(toks[n - 1].norm))) n--;
  return n < toks.length ? [label, toks.slice(0, n).map((t) => t.raw).join(" ")] : [label];
}

function buildKeys(ctx: VoiceContext, type: string): Key[] {
  const keys: Key[] = [];
  const add = (phrase: string, target: Target) => {
    const toks = keyTokens(phrase);
    if (toks.length) keys.push({ toks, target });
  };
  const labels = ctx.labelsFor(type);
  const measure = (label: string): Target => ({ kind: "measure", label, yesNo: ctx.booleanLabels.includes(label) });
  const core = (phrase: string) => keyTokens(phrase).join(" ");

  // In priority order; longer keys still win.
  for (const label of labels) for (const form of labelForms(label)) add(form, measure(label));
  for (const group of MEASURE_SYNONYMS) {
    const owners = labels.filter((label) => labelForms(label).some((form) => group.has(core(form))));
    if (owners.length === 1) for (const w of group) add(w, measure(owners[0]));
  }
  for (const clothType of ctx.clothTypes) add(clothType, { kind: "clothType", type: clothType });
  for (const group of TYPE_SYNONYMS) {
    const owners = ctx.clothTypes.filter((clothType) => group.has(core(clothType)));
    if (owners.length === 1) for (const w of group) add(w, { kind: "clothType", type: owners[0] });
  }
  for (const [list, field] of FIELD_WORDS) for (const phrase of list.split(",")) add(phrase, { kind: "field", field });
  const own = new Set(labels);
  for (const other of ctx.clothTypes) {
    for (const label of ctx.labelsFor(other)) {
      if (!own.has(label)) for (const form of labelForms(label)) add(form, { kind: "otherType", label });
    }
  }
  return keys.sort((a, b) => b.toks.length - a.toks.length);
}

function matchKey(t: Token[], i: number, keys: Key[]) {
  for (const key of keys) {
    const end = i + key.toks.length;
    if (end <= t.length && key.toks.every((k, n) => !t[i + n].phone && sameWord(t[i + n].norm, k))) return { target: key.target, end };
  }
  return null;
}

// ---------------------------------------------------------------------------

/** What one spoken (or typed) line asks for, in the order it was said. */
export function parseVoice(text: string, ctx: VoiceContext): VoiceAction[] {
  const t = mergePhones(tokenize(text));
  const w = (k: number) => t[k]?.norm ?? "";
  const cache = new Map<string, Key[]>();
  const keysFor = (type: string) => {
    if (!cache.has(type)) cache.set(type, buildKeys(ctx, type));
    return cache.get(type)!;
  };
  let keys = keysFor(ctx.currentType);
  const out: VoiceAction[] = [];
  let unknown: string[] = [];
  let wantNew = false;
  // The last number said, so "না, ৩৯" right after it can replace it.
  type Valued = Extract<VoiceAction, { kind: "measure" | "making" | "fabricPrice" | "discount" | "advance" | "qty" }>;
  let last = null as Valued | null;

  const rawOf = (from: number, to: number) => t.slice(from, to).map((x) => x.raw).join(" ");
  const emit = (a: VoiceAction) => {
    if (unknown.length) out.push({ kind: "unknown", text: unknown.join(" ") });
    unknown = [];
    out.push(a);
    if (a.kind === "making" || a.kind === "fabricPrice" || a.kind === "discount" || a.kind === "advance" || a.kind === "qty") last = a;
    if (a.kind === "measure" && a.value !== "true" && a.value !== "false") last = a;
  };
  const skip = (k: number, set: Set<string>) => {
    while (k < t.length && set.has(w(k))) k++;
    return k;
  };
  // A name with nothing after it waits for the next line; anywhere else it wasn't understood.
  const noValue = (from: number, to: number) => {
    if (t.slice(to).every((x) => FILLERS.has(x.norm))) emit({ kind: "pending", text: rawOf(from, to) });
    else unknown.push(rawOf(from, to));
  };
  // Free text up to the next thing we know (names, colours), or to the end (notes).
  const readText = (k: number, toEnd: boolean) => {
    let end = k;
    while (end < t.length && (toEnd || (!t[end].phone && !CONNECTORS.has(w(end)) && !matchKey(t, end, keys) && !readNumber(t, end)))) end++;
    return { text: rawOf(k, end), next: end };
  };

  function onKey(target: Target, i: number, end: number): number {
    let j = end;
    if (target.kind === "clothType") {
      keys = keysFor(target.type);
      emit({ kind: "clothType", type: target.type, newItem: wantNew });
      wantNew = false;
      return j;
    }
    if (target.kind === "otherType") {
      emit({ kind: "otherType", label: target.label });
      const n = readNumber(t, skip(j, FILLERS));
      return n ? skip(n.next, UNITS) : j;
    }
    if (target.kind === "measure") {
      if (target.yesNo) {
        // A bare name means yes: "পকেট", "পকেট লাগবে না", "no pocket"
        let value = !NO.has(w(i - 1));
        while (j < end + 3 && (YES.has(w(j)) || NO.has(w(j)))) {
          if (NO.has(w(j))) value = false;
          j++;
        }
        emit({ kind: "measure", label: target.label, value: String(value) });
        return j;
      }
      const n = readNumber(t, skip(j, FILLERS));
      if (!n) {
        noValue(i, j);
        return j;
      }
      emit({ kind: "measure", label: target.label, value: format(n.value) });
      return skip(n.next, UNITS);
    }
    return onField(target.field, i, j);
  }

  function onField(field: Field, i: number, j: number): number {
    switch (field) {
      case "making":
      case "fabricPrice":
      case "fabric":
      case "advance":
      case "discount":
      case "qty": {
        const at = skip(j, FILLERS);
        const n = readNumber(t, at);
        if (!n && field === "fabric") {
          const text = readText(at, false);
          if (text.text) {
            emit({ kind: "fabric", text: text.text });
            return text.next;
          }
        }
        if (!n) {
          noValue(i, j);
          return j;
        }
        if (field === "qty" && !(Number.isInteger(n.value) && n.value >= 1)) {
          unknown.push(rawOf(i, n.next));
          return n.next;
        }
        emit({ kind: field === "fabric" ? "fabricPrice" : field, value: n.value });
        return skip(n.next, UNITS);
      }
      case "delivery": {
        let at = skip(j, FILLERS);
        while (dateWord(ORDINALS, w(at))) at++;
        const d = readDate(t, at, ctx.today);
        if (d) {
          emit({ kind: "delivery", date: d.date });
          return d.next;
        }
        // ডেলিভারি ২৫: a day of the month
        const n = readNumber(t, at);
        const date = n && onDay(ctx.today, n.value);
        if (n && date) {
          emit({ kind: "delivery", date });
          return n.next;
        }
        noValue(i, j);
        return j;
      }
      case "urgent": {
        const not = NO.has(w(i - 1)) || NO.has(w(j));
        emit({ kind: "priority", value: not ? "normal" : "urgent" });
        return NO.has(w(j)) ? j + 1 : j;
      }
      case "normal":
        emit({ kind: "priority", value: "normal" });
        return j;
      case "note":
      case "style": {
        const text = readText(skip(j, FILLERS), true);
        if (!text.text) noValue(i, j);
        else emit({ kind: field, text: text.text });
        return text.next;
      }
      case "name":
      case "color":
      case "tailor": {
        const text = readText(skip(j, FILLERS), false);
        if (text.text) emit({ kind: field, text: text.text });
        else if (!t[text.next]?.phone) noValue(i, j);
        return text.next;
      }
      case "ready":
      case "taken":
        emit({ kind: "mtype", value: field });
        return j;
      case "ownFabric":
      case "shopFabric":
        emit({ kind: "fabricSource", value: field === "ownFabric" ? "customer" : "shop" });
        return j;
      case "cash":
      case "bkash":
      case "nagad":
      case "card":
        emit({ kind: "method", value: field });
        return j;
      case "another":
        wantNew = true;
        return j;
      case "undo":
        emit({ kind: "undo" });
        return j;
    }
  }

  // A number without a name before it: "৫০০ টাকা মজুরি", "দুইটা শার্ট", "২ পিস".
  function onNumber(n: NumberRead, i: number): number {
    let j = skip(n.next, MONEY_UNITS);
    const money = j > n.next;
    const key = matchKey(t, j, keys);
    const field = key?.target.kind === "field" ? key.target.field : null;
    if (key && field && MONEY_FIELDS.has(field)) {
      emit({ kind: field === "fabric" ? "fabricPrice" : (field as "making" | "fabricPrice" | "advance" | "discount"), value: n.value });
      return key.end;
    }
    if (n.cls || field === "qty" || key?.target.kind === "clothType") {
      if (key && field === "qty") j = key.end;
      const typeKey = field === "qty" ? matchKey(t, j, keys) : key;
      if (typeKey?.target.kind === "clothType") j = onKey(typeKey.target, j, typeKey.end);
      if (Number.isInteger(n.value) && n.value >= 1) emit({ kind: "qty", value: n.value });
      else unknown.push(rawOf(i, n.next));
      return j;
    }
    if (money) {
      emit({ kind: "making", value: n.value });
      return j;
    }
    unknown.push(rawOf(i, n.next));
    return n.next;
  }

  let i = 0;
  while (i < t.length) {
    const phone = t[i].phone;
    if (phone) {
      emit({ kind: "phone", value: phone });
      i++;
      continue;
    }
    const key = matchKey(t, i, keys);
    if (key) {
      i = onKey(key.target, i, key.end);
      continue;
    }
    const date = readDate(t, i, ctx.today);
    if (date) {
      emit({ kind: "delivery", date: date.date });
      i = date.next;
      // "২৫ তারিখ ডেলিভারি": the word after the date is just its name
      const after = matchKey(t, i, keys);
      if (after?.target.kind === "field" && after.target.field === "delivery") i = after.end;
      continue;
    }
    const prev = last;
    const fix = prev && CORRECTIONS.has(w(i)) ? readNumber(t, i + 1) : null;
    if (prev && fix) {
      if (prev.kind === "measure") emit({ ...prev, value: format(fix.value) });
      else if (prev.kind !== "qty" || (Number.isInteger(fix.value) && fix.value >= 1)) emit({ ...prev, value: fix.value });
      i = skip(fix.next, UNITS);
      continue;
    }
    const n = readNumber(t, i);
    if (n) {
      i = onNumber(n, i);
      continue;
    }
    if (!FILLERS.has(w(i))) unknown.push(t[i].raw);
    i++;
  }
  if (unknown.length) out.push({ kind: "unknown", text: unknown.join(" ") });

  // "ভুল" only undoes when it is all that was said.
  if (out.some((a) => a.kind === "undo")) {
    const rest = out.filter((a) => a.kind !== "undo");
    return rest.some((a) => a.kind !== "unknown") ? rest : [{ kind: "undo" }];
  }
  return out;
}
