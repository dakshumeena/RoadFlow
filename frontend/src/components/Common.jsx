
import { useEffect, useState } from "react";
import api from "../api/axios";
import toast from "react-hot-toast";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  TriangleAlert,
  Clock,
  Inbox,
} from "lucide-react";

export const errorText = (e) =>
  e.response?.data?.message || e.message;

export function RiskBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950">
      <TriangleAlert size={14} aria-hidden="true" />
      At risk
    </span>
  );
}

export function WaitingApprovalBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400 bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-950">
      <Clock size={14} aria-hidden="true" />
      Waiting for lower-layer approval
    </span>
  );
}

// Fetch API data
export function useData(url) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    if (!url) {
      setData(null);
      setError("");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      setData((await api.get(url)).data);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, [url]);

  return { data, error, loading, reload };
}

// Extract array from API response
export function rows(data, key) {
  return Array.isArray(data)
    ? data
    : Array.isArray(data?.[key])
      ? data[key]
      : Array.isArray(data?.data)
        ? data.data
        : [];
}

// Format status and field names
export function formatLabel(value) {
  return String(value ?? "—")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// Format date
export function formatDate(value) {
  if (!value) return "—";

  // Preserve date-only fields
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true
  }) + " IST";
}

// Format chainage: 1600 -> 1+600
export function formatChainage(value) {
  if (value === null || value === undefined) return "—";

  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return `${Math.floor(number / 1000)}+${String(
    number % 1000
  ).padStart(3, "0")}`;
}

// Status badge
const statusColors = {
  DRAFT: "bg-slate-100 text-slate-700",
  SUBMITTED: "bg-blue-100 text-blue-700",
  SCHEDULED: "bg-purple-100 text-purple-700",
  INSPECTED: "bg-indigo-100 text-indigo-700",
  APPROVED: "bg-emerald-100 text-emerald-700",
  PARTIALLY_APPROVED: "bg-amber-100 text-amber-800",
  REJECTED: "bg-red-100 text-red-700",
  PENDING: "bg-yellow-100 text-yellow-800",
  ACTIVE: "bg-green-100 text-green-700",
  INACTIVE: "bg-slate-100 text-slate-600",
};

export function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full
      px-3 py-1 text-xs font-semibold whitespace-nowrap
      ${statusColors[status] || "bg-slate-100 text-slate-700"}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {formatLabel(status)}
    </span>
  );
}

// Page heading
export function PageHeader({ title, description, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {title}
        </h1>

        {description && (
          <p className="text-sm text-slate-500 mt-1">
            {description}
          </p>
        )}
      </div>

      {children}
    </div>
  );
}

// Loading and error states
export function State({ query }) {
  if (query.loading) {
    return (
      <div className="flex items-center justify-center gap-2 p-8 text-slate-500">
        <Loader2 size={20} className="animate-spin" />
        Loading records...
      </div>
    );
  }

  if (query.error) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 p-4 text-red-700">
        <AlertCircle size={20} />

        <span>{query.error}</span>

        <button
          className="underline ml-auto"
          onClick={query.reload}
        >
          Retry
        </button>
      </div>
    );
  }

  return null;
}

// Empty state
export function EmptyState({
  message = "No records found.",
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-slate-500">
      <Inbox size={36} className="mb-3 text-slate-300" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

// Search input
export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
}) {
  return (
    <div className="relative w-full">
      <Search
        size={18}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
      />

      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-500"
      />
    </div>
  );
}

// Filter dropdown
export function FilterSelect({
  value,
  onChange,
  options = [],
  placeholder = "All",
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
    >
      <option value="">{placeholder}</option>

      {options.map((o) => (
        <option
          key={o.value ?? o}
          value={o.value ?? o}
        >
          {o.label ?? formatLabel(o)}
        </option>
      ))}
    </select>
  );
}

// Pagination
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}) {
  const totalPages = Math.max(
    1,
    Math.ceil(total / pageSize)
  );

  const currentPage = Math.min(page, totalPages);

  const start = total
    ? (currentPage - 1) * pageSize + 1
    : 0;

  const end = Math.min(currentPage * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 px-4 py-4">
      <p className="text-sm text-slate-500">
        Showing {start}–{end} of {total} records
      </p>

      <div className="flex flex-wrap items-center gap-3">
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) =>
              onPageSizeChange(Number(e.target.value))
            }
            className="rounded-lg border border-slate-200 px-2 py-2 text-sm"
          >
            {[5, 10, 20, 50].map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
        >
          <ChevronLeft size={18} />
        </button>

        <span className="text-sm font-medium">
          {currentPage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}

// Reusable table
export function Table({ items, columns, actions }) {
  const normalized = columns.map((c) =>
    typeof c === "string"
      ? { key: c, label: formatLabel(c) }
      : c
  );

  const renderValue = (value, key) => {
    if (key === "status") {
      return <StatusBadge status={value} />;
    }
    if (
  [
    "createdAt",
    "updatedAt",
    "submittedAt",
    "scheduledAt",
    "inspectedAt"
  ].includes(key)
) {
  return formatDate(value);
}

    if (value === null || value === undefined) {
      return "—";
    }

    if (Array.isArray(value)) {
      return value
        .map((v) =>
          typeof v === "object"
            ? v?.name || v?.rfiNumber || v?.code || "Record"
            : String(v)
        )
        .join(", ") || "—";
    }

    if (typeof value === "object") {
      return value.name || value.rfiNumber || value.code || "—";
    }

    return String(value);
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            {normalized.map((c) => (
              <th
                key={c.key}
                className="px-4 py-3 font-semibold whitespace-nowrap"
              >
                {c.label}
              </th>
            ))}

            {actions && (
              <th className="px-4 py-3">Actions</th>
            )}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {items.map((r, i) => (
            <tr
              key={r.id ?? i}
              className="hover:bg-slate-50 transition-colors"
            >
              {normalized.map((c) => (
                <td key={c.key} className="px-4 py-4">
                  {c.render
                    ? c.render(r)
                    : renderValue(r[c.key], c.key)}
                </td>
              ))}

              {actions && (
                <td className="px-4 py-4">
                  {actions(r)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {!items.length && <EmptyState />}
    </div>
  );
}

// Reusable form
export function Form({
  fields,
  onSubmit,
  label = "Save",
  initial = {},
}) {
  const [busy, setBusy] = useState(false);

  const inputClass =
    "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500";

  return (
    <form
      className="grid gap-4 md:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();

        const values = Object.fromEntries(
          new FormData(e.currentTarget)
        );

        for (const f of fields) {
          if (values[f.name] === "") {
            delete values[f.name];
          } else if (
            (f.type === "number" || f.numeric) &&
            values[f.name] !== undefined
          ) {
            values[f.name] = Number(values[f.name]);
          }
        }

        setBusy(true);

        try {
          await onSubmit(values);
        } catch (e) {
          toast.error(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {fields.map((f) => (
        <label
          key={f.name}
          className={`text-sm font-medium text-slate-700 ${
            f.fullWidth ? "md:col-span-2" : ""
          }`}
        >
          {f.label || formatLabel(f.name)}

          {!f.optional && (
            <span className="text-red-500"> *</span>
          )}

          {f.options ? (
            <select
              className={inputClass}
              name={f.name}
              defaultValue={initial[f.name] ?? ""}
              required={!f.optional}
              disabled={f.disabled || busy}
            >
              <option value="">Select an option</option>

              {f.options.map((o) => (
                <option
                  key={o.value ?? o}
                  value={o.value ?? o}
                >
                  {o.label ?? o}
                </option>
              ))}
            </select>
          ) : f.type === "textarea" ? (
            <textarea
              className={inputClass}
              name={f.name}
              rows={4}
              defaultValue={initial[f.name] ?? ""}
              required={!f.optional}
              placeholder={f.placeholder}
              disabled={busy}
            />
          ) : (
            <input
              className={inputClass}
              name={f.name}
              type={f.type || "text"}
              defaultValue={initial[f.name] ?? ""}
              required={!f.optional}
              step={f.step || "any"}
              min={f.min}
              max={f.max}
              placeholder={f.placeholder}
              disabled={busy}
            />
          )}
        </label>
      ))}

      <div className="md:col-span-2">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy && (
            <Loader2 size={16} className="animate-spin" />
          )}

          {busy ? "Saving..." : label}
        </button>
      </div>
    </form>
  );
}

// API mutation
export async function mutate(method, url, body, reload) {
  const response = await api[method](url, body);

  toast.success("Saved successfully");

  await reload?.();

  return response.data;
}
