import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { ConnectionStatusBadge } from "../components/ConnectionStatusBadge";
import { useBackendHealth } from "../hooks/useBackendHealth";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/cases", label: "My Investigations", icon: FolderKanban },
  { to: "/how-it-works", label: "How It Works", icon: HelpCircle },
];

export function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const health = useBackendHealth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Light, friendly SaaS Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200/80 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <NavLink
            to="/"
            onClick={() => setMobileNavOpen(false)}
            className="flex items-center gap-2.5"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-teal-500 text-white shadow-sm">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900">
                CaseChronicle
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Timeline Workspace
              </div>
            </div>
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-gradient-to-r from-blue-50 to-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200/80"
                      : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="m-3 rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50/70 to-blue-50/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-900">
            <ShieldCheck className="h-4 w-4 text-teal-600" />
            <span>Your Files Stay Safe</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Original files are preserved untouched and every record stays
            traceable back to its source.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="hidden text-sm font-medium text-slate-500 sm:inline">
              Understand your digital evidence. One clear story at a time.
            </span>
          </div>

          <ConnectionStatusBadge
            state={health.state}
            onRefresh={() => void health.refresh()}
          />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6">
          <Outlet context={health} />
        </main>
      </div>
    </div>
  );
}
