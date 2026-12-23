import { apiRequest } from "./api";
import { dictionaries, Lang } from "./i18n";
import { dueAmount, formatOrderNo, Order, orderItems, payable } from "./orders";

/** The kinds of message a shop sends a customer about an order. */
export const MESSAGE_KINDS = ["received", "ready", "delivered", "due"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export type MessageTexts = Partial<Record<MessageKind, string>>;
/** Wording per language; top-level kinds are older one-language wording, kept for the language it's written in. */
export type MessageTemplates = MessageTexts & Partial<Record<Lang, MessageTexts>>;

const MESSAGE_LANG_KEY = "dorjee_message_lang";
const MESSAGE_LANG_EVENT = "dorjee:message-lang";

/** The message language this device last picked, shared by Settings and the message dialog. */
export function savedMessageLang(): Lang | null {
  try {
    const stored = window.localStorage.getItem(MESSAGE_LANG_KEY);
    return stored === "en" || stored === "bn" ? stored : null;
  } catch {
    return null;
  }
}

export function saveMessageLang(lang: Lang) {
  try {
    window.localStorage.setItem(MESSAGE_LANG_KEY, lang);
    window.dispatchEvent(new Event(MESSAGE_LANG_EVENT));
  } catch {
    // Storage unavailable; the choice lasts while the screen is open.
  }
}

/** Calls back when the message language is picked elsewhere in the app. */
export function onMessageLang(callback: () => void) {
  window.addEventListener(MESSAGE_LANG_EVENT, callback);
  return () => window.removeEventListener(MESSAGE_LANG_EVENT, callback);
}

const writtenIn = (text: string): Lang => (/[\u0980-\u09FF]/.test(text) ? "bn" : "en");

/** The shop's own wording for one kind in one language, if it has any. */
export function ownWording(templates: MessageTemplates | undefined, kind: MessageKind, lang: Lang): string | undefined {
  const own = templates?.[lang]?.[kind];
  if (own) return own;
  const older = templates?.[kind];
  return older && writtenIn(older) === lang ? older : undefined;
}

/** Words a template can use, written in braces: {shop}, {due}… */
export const MESSAGE_VARIABLES = ["name", "shop", "no", "items", "total", "advance", "paid", "due", "date", "hotline", "link"] as const;
export type MessageVariable = (typeof MESSAGE_VARIABLES)[number];

/**
 * Fills a template. A line whose words have no value here (no delivery date,
 * amounts this staff member may not see…) is left out instead of printed half-empty.
 */
export function fillTemplate(template: string, values: Partial<Record<MessageVariable, string>>) {
  return template
    .split("\n")
    .filter((line) => {
      const used = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      return used.every((key) => !(MESSAGE_VARIABLES as readonly string[]).includes(key) || values[key as MessageVariable]);
    })
    .map((line) => line.replace(/\{(\w+)\}/g, (whole, key: string) => ((MESSAGE_VARIABLES as readonly string[]).includes(key) ? values[key as MessageVariable] ?? "" : whole)))
    .join("\n")
    .trim();
}

/** The wording to send: the shop's own for the chosen language (the app's until one is picked), else that language's default. */
export function messageWording(kind: MessageKind, templates: MessageTemplates | undefined, picked: Lang | null, appLang: Lang): { lang: Lang; text: string } {
  const lang = picked ?? appLang;
  return { lang, text: ownWording(templates, kind, lang) ?? dictionaries[lang][`wa.msg.${kind}`] };
}

export interface ShopMessagingInfo {
  name: string;
  phone: string;
  ownerPhone?: string;
  messageTemplates?: MessageTemplates;
  defaultDeliveryDays?: number;
  orderNumbering?: "auto" | "custom";
}

// Read once per page load; Settings clears it after saving new wording.
let cache: Promise<ShopMessagingInfo | null> | null = null;

export function loadShopMessagingInfo(shopId: string, token: string | null) {
  cache ??= apiRequest<ShopMessagingInfo>(`/shops/${shopId}`, {}, token).catch(() => {
    cache = null;
    return null;
  });
  return cache;
}

export function clearShopMessagingInfo() {
  cache = null;
}

/** An SMS link with the text filled in; "?&body=" works on both Android and iPhone. */
export function smsLink(phone: string, text: string) {
  return `sms:${phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(text)}`;
}

/** The values an order gives a template; amounts only for staff who may see payments. */
export function orderMessageValues(
  order: Order,
  customerName: string,
  shop: ShopMessagingInfo | null,
  fmt: { money: (v: number) => string; date: (v?: string | null) => string; num: (v: number) => string },
  opts: { canSeeAmounts: boolean; link?: string },
): Partial<Record<MessageVariable, string>> {
  const items = orderItems(order)
    .map((item) => (item.quantity > 1 ? `${item.clothType} ×${fmt.num(item.quantity)}` : item.clothType))
    .join(", ");
  const amounts = opts.canSeeAmounts
    ? { total: fmt.money(payable(order)), advance: fmt.money(order.paidAmount ?? 0), paid: fmt.money(order.paidAmount ?? 0), due: fmt.money(dueAmount(order)) }
    : {};
  return {
    name: customerName,
    shop: shop?.name ?? "",
    no: formatOrderNo(order),
    items,
    date: order.deliveryDate ? fmt.date(order.deliveryDate) : "",
    hotline: shop?.phone || shop?.ownerPhone || "",
    link: opts.link ?? "",
    ...amounts,
  };
}
