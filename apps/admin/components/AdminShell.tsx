"use client";

import { usePathname } from "next/navigation";
import SidebarNav from "./SidebarNav";
import { AdminUser, getAdminToken, setAdminAuth } from "../lib/auth";
import { useSessionRefresh } from "../lib/session-refresh";

/** Renews the admin sign-in in the background so an active admin isn't logged out. */
function KeepSignedIn() {
  useSessionRefresh<{ accessToken: string; user: AdminUser }>({
    getToken: getAdminToken,
    path: "/auth/refresh",
    save: (result) => setAdminAuth(result.accessToken, result.user),
  });
  return null;
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLogin = pathname === "/login";

  if (isLogin) {
    return <div className="min-h-screen bg-slate-50">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <KeepSignedIn />
      <SidebarNav />
      <main className="flex-1 ml-64 min-h-screen">
        <div className="p-8 fade-in-up">{children}</div>
      </main>
    </div>
  );
}
