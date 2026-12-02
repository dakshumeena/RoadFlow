
import { useState } from "react";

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

import {
  LayoutDashboard,
  Users,
  Layers,
  Folder,
  ClipboardList,
  Calendar,
  History,
  LogOut,
  Menu,
  X,
  Construction,
  ChevronRight,
} from "lucide-react";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Management from "./pages/Management";
import Rfis from "./pages/Rfis";
import RfiDetails from "./pages/RfiDetails";
import Plans from "./pages/Plans";
import Audit from "./pages/Audit";

const links = [
  ["/", "Dashboard", LayoutDashboard],
  ["/packages", "Packages", Folder],
  ["/rfis", "RFIs", ClipboardList],
  ["/plans", "Monthly Plans", Calendar, ["ADMIN", "MANAGER"]],
  ["/users", "Users", Users, ["ADMIN"]],
  ["/layers", "Layers", Layers, ["ADMIN"]],
  ["/audit", "Audit History", History, ["ADMIN"]],
];

const roleColors = {
  ADMIN: "bg-purple-100 text-purple-700",
  CONTRACTOR: "bg-orange-100 text-orange-700",
  ENGINEER: "bg-blue-100 text-blue-700",
  MANAGER: "bg-emerald-100 text-emerald-700",
};

function Shell() {
  const { user, token } = useSelector((s) => s.auth);

  const dispatch = useDispatch();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  const visibleLinks = links.filter(
    (link) => !link[3] || link[3].includes(user.role)
  );

  const currentPage =
    links.find(([url]) =>
      url === "/"
        ? location.pathname === "/"
        : location.pathname === url ||
          location.pathname.startsWith(`${url}/`)
    )?.[1] || "Dashboard";

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");

    dispatch(logout());
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-900 text-white transition-transform duration-200 md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Logo */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-blue-600 p-2.5">
              <Construction size={24} />
            </div>

            <div>
              <p className="text-xl font-bold tracking-tight">
                RoadFlow
              </p>

              <p className="text-xs text-slate-400">
                Construction Management
              </p>
            </div>
          </div>

          <button
            onClick={() => setMobileOpen(false)}
            className="md:hidden"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-6">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>

          <div className="space-y-1">
            {visibleLinks.map(([url, label, Icon]) => (
              <NavLink
                end={url === "/"}
                key={url}
                to={url}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-blue-600 text-white"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`
                }
              >
                <Icon size={19} />

                <span className="flex-1">{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>

        {/* Sidebar user information */}
        <div className="border-t border-slate-800 p-4">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-700 font-bold">
              {user.name?.charAt(0).toUpperCase() || "U"}
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {user.name}
              </p>

              <p className="text-xs capitalize text-slate-400">
                {user.role?.toLowerCase()}
              </p>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-300 hover:bg-red-500/10 hover:text-red-400"
          >
            <LogOut size={18} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main application */}
      <div className="min-h-screen min-w-0 md:ml-64">
        {/* Top header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 md:px-7">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="text-slate-600 md:hidden"
            >
              <Menu size={24} />
            </button>

            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">
                RoadFlow
              </span>

              <ChevronRight
                size={15}
                className="hidden text-slate-400 sm:block"
              />

              <span className="font-semibold text-slate-700">
                {currentPage}
              </span>

              {location.pathname.startsWith("/rfis/") && (
                <>
                  <ChevronRight
                    size={15}
                    className="text-slate-400"
                  />

                  <span className="text-slate-500">
                    Details
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Header profile */}
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">
                {user.name}
              </p>

              <p className="text-xs text-slate-500">
                RoadFlow Workspace
              </p>
            </div>

            <span
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                roleColors[user.role] ||
                "bg-slate-100 text-slate-600"
              }`}
            >
              {user.role}
            </span>
          </div>
        </header>

        {/* Page content */}
        <main className="min-w-0 p-4 md:p-7">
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
