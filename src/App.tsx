import { useEffect, useState } from "react";
import { api, type Profile } from "./lib/api";
import { applyTheme } from "./lib/settings";
import { AppProvider, useApp, type Page } from "./store";
import { Sidebar } from "./components/Sidebar";
import { Immersive } from "./components/Immersive";
import { MobileNav, MobileTopBar } from "./components/MobileNav";
import { Auth } from "./pages/Auth";
import { Dashboard } from "./pages/Dashboard";
import { BrainDump } from "./pages/BrainDump";
import { Assistant } from "./pages/Assistant";
import { FocusPage } from "./pages/FocusPage";
import { Tasks } from "./pages/Tasks";
import { SettingsPage } from "./pages/Settings";
import { Planner } from "./pages/Planner";
import { Review } from "./pages/Review";
import { PremiumPage } from "./pages/Premium";
import { Admin } from "./pages/Admin";

const SHORTCUTS: Page[] = ["dashboard", "dump", "assistant", "focus", "tasks"];

function Shell() {
  const { page, go, immersive } = useApp();

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.ctrlKey && /^[1-5]$/.test(e.key)) {
        e.preventDefault();
        go(SHORTCUTS[Number(e.key) - 1]);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [go]);

  return (
    <div className="flex h-full">
      <div className="hidden md:flex">
        <Sidebar />
      </div>
      <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
        <MobileTopBar />
        <div key={page} className="mx-auto max-w-[1180px] px-4 pt-5 pb-28 md:px-10 md:pt-10 md:pb-12">
          {page === "dashboard" && <Dashboard />}
          {page === "dump" && <BrainDump />}
          {page === "assistant" && <Assistant />}
          {page === "focus" && <FocusPage />}
          {page === "tasks" && <Tasks />}
          {page === "settings" && <SettingsPage />}
          {page === "planner" && <Planner />}
          {page === "review" && <Review />}
          {page === "premium" && <PremiumPage />}
          {page === "admin" && <Admin />}
        </div>
      </main>
      <MobileNav />
      {immersive && <Immersive />}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<Profile | null | undefined>(undefined);

  useEffect(() => {
    api
      .currentUser()
      .then(setUser)
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (user === null) {
      // Fuori dall'account si usa l'ultimo tema scelto su questo PC
      applyTheme((localStorage.getItem("focus-theme") as "light" | "dark" | "system") ?? "system");
    }
  }, [user]);

  if (user === undefined) return null;
  if (user === null) return <Auth onAuth={setUser} />;
  return (
    <AppProvider key={user.id} user={user} setUser={setUser}>
      <Shell />
    </AppProvider>
  );
}
