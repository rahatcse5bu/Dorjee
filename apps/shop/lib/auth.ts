export const SHOP_TOKEN_KEY = "dorjee_shop_token";
export const SHOP_USER_KEY = "dorjee_shop_user";

export interface AuthUser {
  sub: string;
  role: string;
  shopId?: string;
  name?: string;
  email?: string;
}

export function getShopToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem(SHOP_TOKEN_KEY);
}

export function getShopUser(): AuthUser | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.localStorage.getItem(SHOP_USER_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function setShopAuth(accessToken: string, user: AuthUser): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(SHOP_TOKEN_KEY, accessToken);
  window.localStorage.setItem(SHOP_USER_KEY, JSON.stringify(user));
}

export function clearShopAuth(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.removeItem(SHOP_TOKEN_KEY);
  window.localStorage.removeItem(SHOP_USER_KEY);
  // Cached permissions and subscription state belong to the signed-out user.
  window.localStorage.removeItem("dorjee_perm_cache");
  window.localStorage.removeItem("dorjee_access_cache");
}

/** Last answer saved for this signed-in user, so the app can open before the API replies. */
export function readUserCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const user = getShopUser();
    const saved = JSON.parse(window.localStorage.getItem(key) ?? "null") as { owner?: string; value?: T } | null;
    return user && saved?.owner === `${user.shopId}:${user.sub}` ? (saved.value ?? null) : null;
  } catch {
    return null;
  }
}

export function writeUserCache<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  const user = getShopUser();
  if (!user) return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ owner: `${user.shopId}:${user.sub}`, value }));
  } catch {
    // Storage full or blocked; the app just waits for the API next time.
  }
}
