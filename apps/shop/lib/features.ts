import type { TranslationKey } from "./i18n";

/**
 * Features a shop can switch off (Settings), or Dorjee can switch off for it.
 * Keys match the API's shops/features.ts. Everything is on unless switched off.
 */
export const FEATURE_GROUPS = [
  {
    title: "features.group.modules",
    items: [
      { key: "inventory", label: "nav.stock", hint: "features.hint.inventory" },
      { key: "reports", label: "nav.reports", hint: "features.hint.reports" },
      { key: "staff", label: "nav.staff", hint: "features.hint.staff" },
      { key: "customerApp", label: "features.customerApp", hint: "features.hint.customerApp" },
      { key: "messages", label: "features.messages", hint: "features.hint.messages" },
      { key: "whatsapp", label: "wa.button", hint: "features.hint.whatsapp", parent: "messages" },
      { key: "sms", label: "features.sms", hint: "features.hint.sms", parent: "messages" },
    ],
  },
  {
    title: "features.group.orderForm",
    items: [
      { key: "orderPriority", label: "order.priority", hint: "features.hint.orderPriority" },
      { key: "orderDeliveryDate", label: "orderForm.deliveryDate", hint: "features.hint.orderDeliveryDate" },
      { key: "orderAssignTailor", label: "orderForm.assignTailor", hint: "features.hint.orderAssignTailor" },
      { key: "orderNotes", label: "common.notes", hint: "features.hint.orderNotes" },
      { key: "orderDiscount", label: "features.orderDiscount", hint: "features.hint.orderDiscount" },
      { key: "orderAdvance", label: "features.orderAdvance", hint: "features.hint.orderAdvance" },
      { key: "orderQuantity", label: "orderForm.qty", hint: "features.hint.orderQuantity" },
      { key: "orderFabricPrice", label: "price.fabric", hint: "features.hint.orderFabricPrice" },
      { key: "orderFabricYards", label: "features.orderFabricYards", hint: "features.hint.orderFabricYards", parent: "orderFabricPrice" },
      { key: "orderFabricPerPiece", label: "features.orderFabricPerPiece", hint: "features.hint.orderFabricPerPiece", parent: "orderFabricPrice" },
      { key: "orderFabricPriceTabs", label: "features.orderFabricPriceTabs", hint: "features.hint.orderFabricPriceTabs", parent: "orderFabricPrice" },
      { key: "orderMeasurementType", label: "mtype.label", hint: "features.hint.orderMeasurementType" },
      { key: "orderFabricDetails", label: "item.fabricStyle", hint: "features.hint.orderFabricDetails" },
      { key: "orderFabricSource", label: "item.fabricSource", hint: "features.hint.notAsked", parent: "orderFabricDetails" },
      { key: "orderFabricName", label: "item.fabric", hint: "features.hint.notAsked", parent: "orderFabricDetails" },
      { key: "orderFabricColor", label: "item.color", hint: "features.hint.notAsked", parent: "orderFabricDetails" },
      { key: "orderStyleNotes", label: "item.styleNotes", hint: "features.hint.notAsked", parent: "orderFabricDetails" },
      { key: "orderSaveToProfile", label: "features.orderSaveToProfile", hint: "features.hint.orderSaveToProfile" },
      { key: "orderVoice", label: "features.orderVoice", hint: "features.hint.orderVoice" },
      { key: "customerAddress", label: "features.customerAddress", hint: "features.hint.customerAddress" },
    ],
  },
] as const satisfies ReadonlyArray<{ title: TranslationKey; items: ReadonlyArray<{ key: string; label: TranslationKey; hint: TranslationKey; parent?: string }> }>;

export type Feature = (typeof FEATURE_GROUPS)[number]["items"][number]["key"];
export const FEATURES: Feature[] = FEATURE_GROUPS.flatMap((g) => g.items.map((i) => i.key));
/** Which way the shop messages customers: WhatsApp when it's on, else SMS; null when both or messages are off. */
export function messageChannel(on: (feature: Feature) => boolean): "whatsapp" | "sms" | null {
  if (!on("messages")) return null;
  return on("whatsapp") ? "whatsapp" : on("sms") ? "sms" : null;
}

/** Only what is off is stored: { orderDiscount: false }. */
export type FeatureSwitches = Partial<Record<Feature, boolean>>;
