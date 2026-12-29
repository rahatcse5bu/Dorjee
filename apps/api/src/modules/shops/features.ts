/**
 * Features a shop can do without. Dorjee admins can switch any of them off for a
 * shop (`adminFeatures`); the shop can switch off what is left on (`features`).
 * Both store only what is off, so every shop starts with everything on.
 */
export const FEATURES = [
  // Modules
  "inventory",
  "reports",
  "staff",
  "customerApp",
  "messages",
  "whatsapp",
  "sms",
  // Order fields
  "orderPriority",
  "orderDeliveryDate",
  "orderAssignTailor",
  "orderNotes",
  "orderDiscount",
  "orderAdvance",
  "orderQuantity",
  "orderFabricPrice",
  "orderFabricYards",
  "orderFabricPerPiece",
  "orderFabricPriceTabs",
  "orderMeasurementType",
  "orderFabricDetails",
  "orderFabricSource",
  "orderFabricName",
  "orderFabricColor",
  "orderStyleNotes",
  "orderSaveToProfile",
  "orderVoice",
  "customerAddress",
] as const;

export type Feature = (typeof FEATURES)[number];

/** Modules that are also permission modules: off means no one in the shop can open them. */
export const PERMISSION_FEATURES = ["inventory", "reports", "staff"] as const;

/** Fields inside "Fabric & style": off with it, whatever their own switch says. */
const PARENTS: Partial<Record<Feature, Feature>> = {
  orderFabricYards: "orderFabricPrice",
  orderFabricPerPiece: "orderFabricPrice",
  orderFabricPriceTabs: "orderFabricPrice",
  orderFabricSource: "orderFabricDetails",
  orderFabricName: "orderFabricDetails",
  orderFabricColor: "orderFabricDetails",
  orderStyleNotes: "orderFabricDetails",
};

type WithFeatures = { features?: Record<string, boolean> | null; adminFeatures?: Record<string, boolean> | null } | null | undefined;

export function isFeatureOn(shop: WithFeatures, feature: Feature): boolean {
  const parent = PARENTS[feature];
  if (parent && !isFeatureOn(shop, parent)) return false;
  return shop?.adminFeatures?.[feature] !== false && shop?.features?.[feature] !== false;
}

/** Every feature with whether this shop has it. */
export function effectiveFeatures(shop: WithFeatures): Record<Feature, boolean> {
  return Object.fromEntries(FEATURES.map((f) => [f, isFeatureOn(shop, f)])) as Record<Feature, boolean>;
}

/** What to store from a client's { feature: on/off } map: only known features that are off. */
export function offFeatures(input: Record<string, unknown>): Partial<Record<Feature, false>> {
  return Object.fromEntries(FEATURES.filter((f) => input[f] === false).map((f) => [f, false]));
}
