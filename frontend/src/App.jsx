import { useEffect, useRef, useState } from "react";
import {
  Routes,
  Route,
  Navigate,
  NavLink,
  Outlet,
} from "react-router-dom";

import { useSelector, useDispatch } from "react-redux";
import { logout } from "./features/authSlice";

import { ChevronDown, LogOut, PanelLeft, PanelLeftClose, Route as RoadIcon } from "lucide-react";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Management from "./pages/Management";
import Rfis from "./pages/Rfis";
import RfiDetails from "./pages/RfiDetails";
import Plans from "./pages/Plans";
import Audit from "./pages/Audit";

const links = [
  ["/", "Overview"],
  ["/rfis", "RFIs"],
  ["/packages", "Packages"],
  ["/plans", "Plans", ["ADMIN", "MANAGER"]],
  ["/layers", "Layers", ["ADMIN"]],
  ["/users", "Users", ["ADMIN"]],
  ["/audit", "Audit", ["ADMIN"]],
];

function Shell() {
  const { user, token } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const [navigationOpen, setNavigationOpen] = useState(
    () => window.matchMedia("(min-width: 64rem)").matches,
  );
  const navigationToggle = useRef(null);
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

  const visibleLinks = links.filter(([, , roles]) => !roles || roles.includes(user.role));
  function closeNavigation() {
    setNavigationOpen(false);
    navigationToggle.current?.focus();
  }
  function handleLogout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    dispatch(logout());
  }

  return (
    <div className="min-h-dvh" onKeyDown={(event) => {
      if (event.key === "Escape" && navigationOpen && !event.defaultPrevented) closeNavigation();
    }}>
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button ref={navigationToggle} type="button" className="grid size-9 place-items-center rounded-lg text-stone-600 hover:bg-stone-100"
              aria-label={navigationOpen ? "Collapse sidebar" : "Expand sidebar"}
              aria-expanded={navigationOpen} aria-controls="roadflow-sidebar"
              onClick={() => setNavigationOpen((open) => !open)}>
              {navigationOpen ? <PanelLeftClose size={19} /> : <PanelLeft size={19} />}
            </button>
            <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight text-stone-950">
              <span className="grid size-8 place-items-center rounded-lg bg-amber-300 text-stone-950">
                <RoadIcon size={19} aria-hidden="true" />
              </span>
              RoadFlow
            </NavLink>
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
      {navigationOpen && (
        <>
          <button type="button" aria-label="Close sidebar" onClick={closeNavigation}
            className="fixed inset-x-0 bottom-0 top-14 z-20 bg-stone-950/35 lg:hidden" />
          <aside id="roadflow-sidebar" className="fixed bottom-0 left-0 top-14 z-20 w-40 overflow-y-auto border-r border-stone-200 bg-white px-2 py-2.5">
            <nav aria-label="Main navigation" className="space-y-0.5">
              {visibleLinks.map(([path, label]) => (
                <NavLink key={path} to={path} end={path === "/"} onClick={() => {
                  if (!window.matchMedia("(min-width: 64rem)").matches) closeNavigation();
                }}
                  className={({ isActive }) =>
                    `block rounded-md px-2.5 py-2 text-[13px] font-medium ${
                      isActive ? "bg-amber-100 text-stone-950" : "text-stone-600 hover:bg-stone-100 hover:text-stone-950"
                    }`
                  }>
                  {label}
                </NavLink>
              ))}
            </nav>
          </aside>
        </>
      )}
      <div className={navigationOpen ? "lg:pl-40" : ""}>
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
          element={
            <Management
              key="packages"
              kind="packages"
              editable={role === "ADMIN"}
            />
          }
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
