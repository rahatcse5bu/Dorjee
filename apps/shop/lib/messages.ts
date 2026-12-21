import { apiRequest } from "./api";
import { dictionaries, Lang } from "./i18n";
import { dueAmount, formatOrderNo, Order, orderItems, payable } from "./orders";

/** The kinds of message a shop sends a customer about an order. */
export const MESSAGE_KINDS = ["received", "ready", "delivered", "due"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export type MessageTemplates = Partial<Record<MessageKind, string>>;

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

/**
 * The wording to send. The shop's own text is in one language only, so it is used
 * unless the other language was picked; then that language's default is.
 */
export function messageWording(kind: MessageKind, own: string | undefined, picked: Lang | null, appLang: Lang): { lang: Lang; text: string } {
  const ownLang: Lang | null = own ? (/[\u0980-\u09FF]/.test(own) ? "bn" : "en") : null;
  const lang = picked ?? ownLang ?? appLang;
  return { lang, text: own && ownLang === lang ? own : dictionaries[lang][`wa.msg.${kind}`] };
}

export interface ShopMessagingInfo {
  name: string;
  phone: string;
  ownerPhone?: string;
  messageTemplates?: MessageTemplates;
  defaultDeliveryDays?: number;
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
