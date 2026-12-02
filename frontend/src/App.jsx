import { useEffect, useRef, useState } from "react";
import {
  Routes,
  Route,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
} from "react-router-dom";

import { useSelector, useDispatch } from "react-redux";
import { logout } from "./features/authSlice";

import { CalendarRange, ChevronDown, ClipboardCheck, FolderKanban, Logs, Layers3, PanelsTopLeft, LogOut, Menu, Users, X, PanelLeft, PanelLeftClose, Waypoints as RoadIcon } from "lucide-react";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Management from "./pages/Management";
import Packages from "./pages/Packages";
import Rfis from "./pages/Rfis";
import RfiDetails from "./pages/RfiDetails";
import Plans from "./pages/Plans";
import Audit from "./pages/Audit";

const links = [
  ["/", "Overview", PanelsTopLeft],
  ["/rfis", "RFIs", ClipboardCheck],
  ["/packages", "Packages", FolderKanban],
  ["/plans", "Plans", CalendarRange, ["ADMIN", "MANAGER"]],
  ["/layers", "Layers", Layers3, ["ADMIN"]],
  ["/users", "Users", Users, ["ADMIN"]],
  ["/audit", "Audit", Logs, ["ADMIN"]],
];

function Shell() {
  const { user, token } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const { pathname } = useLocation();
  const [expanded, setExpanded] = useState(true);
  const mobileMenu = useRef(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => { if (desktop.matches) mobileMenu.current?.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [mobileOpen]);
  const accountMenu = useRef(null);
  const accountToggle = useRef(null);

  useEffect(() => {
    if (!token || !user) return;

    function dismissOnOutsidePress(event) {
      const menu = accountMenu.current;
      if (menu?.open && !menu.contains(event.target)) menu.open = false;
    }

    function dismissOnEscape(event) {
      const menu = accountMenu.current;
      if (event.key === "Escape" && menu?.open) {
        menu.open = false;
        accountToggle.current?.focus();
      }
    }

    document.addEventListener("pointerdown", dismissOnOutsidePress);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOnOutsidePress);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [token, user]);

  if (!token || !user) return <Navigate to="/login" replace />;

  const visibleLinks = links.filter(([, , , roles]) => !roles || roles.includes(user.role));
  const section = visibleLinks.find(([path]) => path === pathname || (path !== "/" && pathname.startsWith(path + "/")))?.[1];

  function navigation(compact, mobile = false) {
    return <nav aria-label="Main navigation" className="space-y-1">
      {visibleLinks.map(([path, label, Icon]) => (
        <div key={path} className={path === "/layers" ? "mt-4 border-t border-stone-700 pt-4" : ""}>
          <NavLink to={path} end={path === "/"} aria-label={label} title={compact ? label : undefined}
            onClick={() => { if (mobile) mobileMenu.current.close(); }}
            className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-lg text-[13px] font-medium transition-colors ${compact ? "justify-center" : "px-3"} ${isActive ? "bg-amber-300 text-stone-950" : "text-stone-300 hover:bg-stone-800 hover:text-white"}`}>
            <Icon size={17} aria-hidden="true" />{!compact && label}
          </NavLink>
        </div>
      ))}
    </nav>;
  }
  function handleLogout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    dispatch(logout());
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={mobileOpen}
              className="grid size-9 place-items-center rounded-lg hover:bg-stone-100 lg:hidden"
              onClick={() => { mobileMenu.current.showModal(); setMobileOpen(true); }}><Menu size={19} /></button>
            <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight text-stone-950">
              <span className="grid size-8 place-items-center rounded-lg bg-amber-300 text-stone-950">
                <RoadIcon size={19} aria-hidden="true" />
              </span>
              RoadFlow
            </NavLink>
            <span className="hidden border-l border-stone-200 pl-3 text-sm text-stone-600 sm:block">{section}{section === "RFIs" && pathname.startsWith("/rfis/") ? " / Details" : ""}</span>
          </div>

          <details ref={accountMenu} className="group relative">
            <summary ref={accountToggle} aria-label="Account menu" className="flex cursor-pointer list-none items-center gap-2 rounded-lg p-1.5 text-stone-700 hover:bg-stone-100 [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-stone-900 text-xs font-semibold text-white">
                {user.name?.charAt(0).toUpperCase() || "U"}
              </span>
              <ChevronDown size={14} aria-hidden="true" className="group-open:rotate-180" />
            </summary>
            <div className="absolute right-0 z-40 mt-2 w-48 rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
              <div className="border-b border-stone-100 px-2.5 py-2">
                <p className="truncate font-semibold text-stone-900">{user.name}</p>
                <p className="text-xs capitalize text-stone-600">{user.role?.toLowerCase()}</p>
              </div>
              <button type="button" onClick={handleLogout} className="mt-1 flex w-full items-center gap-2 rounded-md px-2.5 py-2 hover:bg-stone-100">
                <LogOut size={15} aria-hidden="true" /> Sign out
              </button>
            </div>
          </details>
        </div>
      </header>
      <aside id="roadflow-sidebar" className={`fixed inset-y-0 left-0 top-14 hidden flex-col bg-stone-950 px-2 py-3 lg:flex ${expanded ? "w-44" : "w-16"}`}>
        <div className="min-h-0 flex-1 overflow-y-auto">{navigation(!expanded)}</div>
        <button type="button" aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"} aria-expanded={expanded}
          title={expanded ? "Collapse sidebar" : "Expand sidebar"} onClick={() => setExpanded(!expanded)}
          className={`mt-3 flex min-h-10 items-center gap-3 rounded-lg text-xs font-medium text-stone-300 hover:bg-stone-800 ${expanded ? "px-3" : "justify-center"}`}>
          {expanded ? <PanelLeftClose size={17} /> : <PanelLeft size={17} />}
          {expanded && "Collapse sidebar"}
        </button>
      </aside>
      <dialog ref={mobileMenu} aria-label="Navigation" onClose={() => setMobileOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget && event.clientX >= event.currentTarget.getBoundingClientRect().right) event.currentTarget.close(); }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-64 max-w-[85vw] bg-stone-950 p-3 text-white backdrop:bg-stone-950/40">
        <div className="mb-4 flex items-center justify-between border-b border-stone-700 pb-3 pl-2">
          <span className="font-semibold">RoadFlow</span>
          <button type="button" aria-label="Close navigation" className="grid size-9 place-items-center rounded-lg hover:bg-stone-800" onClick={() => mobileMenu.current.close()}><X size={18} /></button>
        </div>
        {navigation(false, true)}
      </dialog>
      <div className={expanded ? "lg:pl-44" : "lg:pl-16"}>
        <main className="mx-auto min-w-0 max-w-[86rem] px-4 py-6 sm:px-7 lg:py-9">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

// Role-based route protection
function Guard({ roles, children }) {
  const role = useSelector((s) => s.auth.user?.role);

  return roles.includes(role)
    ? children
    : <Navigate to="/" replace />;
}

export default function App() {
  const role = useSelector((s) => s.auth.user?.role);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<Shell />}>
        <Route index element={<Dashboard />} />

        <Route
          path="packages"
          element={<Packages editable={role === "ADMIN"} />}
        />

        {/* RFI listing */}
        <Route path="rfis" element={<Rfis />} />

        {/* Dedicated RFI details page */}
        <Route
          path="rfis/:id"
          element={<RfiDetails />}
        />

        <Route
          path="plans"
          element={
            <Guard roles={["ADMIN", "MANAGER"]}>
              <Plans />
            </Guard>
          }
        />

        <Route
          path="users"
          element={
            <Guard roles={["ADMIN"]}>
              <Management
                key="users"
                kind="users"
                editable
              />
            </Guard>
          }
        />

        <Route
          path="layers"
          element={
            <Guard roles={["ADMIN"]}>
              <Management
                key="layers"
                kind="layers"
                editable
              />
            </Guard>
          }
        />

        <Route
          path="audit"
          element={
            <Guard roles={["ADMIN"]}>
              <Audit />
            </Guard>
          }
        />
      </Route>

      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />
    </Routes>
  );
}
