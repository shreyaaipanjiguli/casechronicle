import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Briefcase,
  Compass,
  LayoutDashboard,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { ConnectionStatusBadge } from "../components/ConnectionStatusBadge";
import { useBackendHealth } from "../hooks/useBackendHealth";
import { apiBaseUrl } from "../services/apiClient";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: Compass, end: true },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: false },
  { to: "/cases", label: "Cases", icon: Briefcase, end: false },
];

export function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const health = useBackendHealth();

  return (
    <div className="min-h-screen bg-forensic-50 text-slate-900 lg:flex">
      {/* Mobile overlay */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-navy-950/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-navy-800 bg-navy-950 text-slate-100 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-navy-800/80 px-5">
          <NavLink
            to="/"
            onClick={() => setMobileNavOpen(false)}
            className="flex items-center gap-2.5"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 text-white shadow-sm">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-white">
                CaseChronicle
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                FOR02 Workspace
              </div>
            </div>
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-md p-1 text-slate-400 hover:bg-navy-800 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary">
          <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Navigation
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-blue-600/20 text-white ring-1 ring-inset ring-blue-500/40"
                      : "text-slate-300 hover:bg-navy-900 hover:text-white"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0 text-blue-400" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-navy-800/80 p-4 text-xs text-slate-400">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-300">Forensic Workspace</span>
            <span className="rounded bg-navy-800 px-1.5 py-0.5 font-mono text-[10px] text-blue-300">
              v0.1.0
            </span>
          </div>
          <p className="mt-2 truncate font-mono text-[11px] text-slate-500" title={apiBaseUrl}>
            {apiBaseUrl}
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-forensic-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-md border border-forensic-200 p-1.5 text-slate-700 hover:bg-forensic-50 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden text-xs text-slate-500 sm:block">
              Digital Crime Timeline Reconstructor &middot; Evidence-Integrity Workspace
            </div>
          </div>

          <ConnectionStatusBadge
            state={health.state}
            onRefresh={() => void health.refresh()}
          />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          <Outlet context={health} />
        </main>
      </div>
    </div>
  );
}
