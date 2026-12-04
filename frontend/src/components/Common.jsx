
import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api/axios";
import toast from "react-hot-toast";
import {
  Eye,
  EyeOff,
  Search,
  ChevronLeft,
  ChevronRight,
  Loader2,
  CircleAlert,
  CircleCheck,
  ShieldAlert,
  Hourglass,
  Inbox,
} from "lucide-react";

export const errorText = (e) =>
  e.response?.data?.message || e.message;

export function RiskBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950">
      <ShieldAlert size={12} aria-hidden="true" />
      At risk
    </span>
  );
}

export function WaitingApprovalBadge() {
  return (
    <span title="Waiting for lower-layer approval" aria-label="Waiting for lower-layer approval" className="inline-flex items-center gap-1.5 rounded-md bg-violet-100 px-2 py-1 text-xs font-semibold text-violet-950">
      <Hourglass size={12} aria-hidden="true" />
      Awaiting approval
    </span>
  );
}

const notices = {
  danger: { Icon: CircleAlert, color: "bg-red-50 text-red-950" },
  risk: { Icon: ShieldAlert, color: "bg-amber-50 text-amber-950" },
  waiting: { Icon: Hourglass, color: "bg-violet-50 text-violet-950" },
  success: { Icon: CircleCheck, color: "bg-emerald-50 text-emerald-950" },
};

export function Notice({ tone, title, children, action }) {
  const { Icon, color } = notices[tone];
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={`flex flex-wrap items-start gap-2.5 rounded-lg px-4 py-3 ${color}`}>
      <Icon size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{title}</p>
        {children && <div className="mt-0.5 leading-relaxed">{children}</div>}
      </div>
      {action}
    </div>
  );
}

// Fetch API data
export function useData(url) {
  const [result, setResult] = useState(null);
  const active = useRef(null);

  const reload = useCallback(async () => {
    const request = active.current;
    if (!url || request?.url !== url) return;
    request.controller?.abort();
    const controller = new AbortController();
    request.controller = controller;
    setResult((previous) => ({
      url,
      data: previous?.url === url ? previous.data : null,
      error: "",
      loading: true,
    }));
    try {
      const response = await api.get(url, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setResult({ url, data: response.data, error: "", loading: false });
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setResult({ url, data: null, error: errorText(failure), loading: false });
      }
    }
  }, [url]);

  useEffect(() => {
    const request = { url, controller: null };
    active.current = request;
    reload();
    return () => {
      request.controller?.abort();
      if (active.current === request) active.current = null;
    };
  }, [url, reload]);

  const current = url && result?.url === url ? result : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? "",
    loading: current?.loading ?? Boolean(url),
    reload,
  };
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
  REVOKED: "bg-stone-800 text-white",
  PARTIALLY_REVOKED: "bg-orange-100 text-orange-900",
  DRAFT: "bg-slate-100 text-slate-700",
  SUBMITTED: "bg-blue-100 text-blue-700",
  SCHEDULED: "bg-purple-100 text-purple-700",
  INSPECTED: "bg-indigo-100 text-indigo-700",
  APPROVED: "bg-emerald-100 text-emerald-700",
  PARTIALLY_APPROVED: "bg-amber-100 text-amber-800",
  REJECTED: "bg-red-100 text-red-700",
  DELAYED: "bg-amber-100 text-amber-950",
  ON_TRACK: "bg-emerald-100 text-emerald-800",
  NO_PLAN: "bg-stone-100 text-stone-700",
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
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="mb-0">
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
      <div role="status" className="flex items-center justify-center gap-2 p-7 text-slate-600">
        <Loader2 size={20} className="animate-spin" />
        Loading records...
      </div>
    );
  }

  if (query.error) {
    return (
      <Notice tone="danger" title="Couldn’t load records" action={
        <button type="button" className="btn-secondary" onClick={query.reload}>Retry</button>
      }>
        {query.error}
      </Notice>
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
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
      />

      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 pl-10"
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
      aria-label={placeholder}
      className="h-10"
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

      <div className="flex flex-wrap items-center gap-2">
        {onPageSizeChange && (
          <select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) =>
              onPageSizeChange(Number(e.target.value))
            }
            className="w-auto"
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
          aria-label="Previous page"
          onClick={() => onPageChange(currentPage - 1)}
          className="btn-secondary"
        >
          <ChevronLeft size={18} />
        </button>

        <span className="text-sm font-medium">
          {currentPage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          aria-label="Next page"
          onClick={() => onPageChange(currentPage + 1)}
          className="btn-secondary"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}

// Reusable table
export function Table({ items, columns, actions, emptyMessage }) {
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
                scope="col"
                className="px-4 py-3 font-semibold whitespace-nowrap"
              >
                {c.label}
              </th>
            ))}

            {actions && (
              <th scope="col" className="px-4 py-3">Actions</th>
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
                <td key={c.key} className="px-4 py-3">
                  {c.render
                    ? c.render(r)
                    : renderValue(r[c.key], c.key)}
                </td>
              ))}

              {actions && (
                <td className="px-4 py-3">
                  {actions(r)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {!items.length && <EmptyState message={emptyMessage} />}
    </div>
  );
}

// Reusable form
export function Form({
  fields,
  onSubmit,
  label = "Save",
  initial = {},
  singleColumn = false,
  onCancel,
  fullWidthSubmit = false,
}) {
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [visiblePasswords, setVisiblePasswords] = useState({});

  const inputClass =
    "mt-1.5 min-h-10";

  return (
    <form
      className={`grid gap-4 ${singleColumn ? "" : "md:grid-cols-2"}`}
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

        setSubmitError("");
        setBusy(true);

        try {
          await onSubmit(values);
        } catch (e) {
          setSubmitError(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {fields.map((f) => (
        <label
          key={f.name}
          className={`min-w-0 text-sm font-medium text-slate-700 ${
            f.fullWidth && !singleColumn ? "md:col-span-2" : ""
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
          ) : f.type === "password" ? (
            <span className="relative mt-1.5 block">
              <input name={f.name} type={visiblePasswords[f.name] ? "text" : "password"}
                className="min-h-10 pr-12" defaultValue={initial[f.name] ?? ""}
                required={!f.optional} minLength={f.minLength} autoComplete={f.autoComplete}
                disabled={busy} />
              <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-stone-600 hover:bg-stone-200"
                aria-label={`${visiblePasswords[f.name] ? "Hide" : "Show"} ${f.label || formatLabel(f.name)}`}
                aria-pressed={Boolean(visiblePasswords[f.name])} disabled={busy}
                onClick={() => setVisiblePasswords(previous => ({ ...previous, [f.name]: !previous[f.name] }))}>
                {visiblePasswords[f.name] ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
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
              autoComplete={f.autoComplete}
              disabled={busy}
            />
          )}
        </label>
      ))}

      <div className={singleColumn ? undefined : "md:col-span-2"}>
        {submitError && (
          <div className="mb-3"><Notice tone="danger" title="Couldn’t submit">{submitError}</Notice></div>
        )}
        <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={busy}
          className={fullWidthSubmit ? "btn w-full" : "btn"}
        >
          {busy && (
            <Loader2 size={16} className="animate-spin" />
          )}

          {busy ? "Saving..." : label}
        </button>
          {onCancel && <button type="button" disabled={busy} className="btn-secondary" onClick={onCancel}>Cancel</button>}
        </div>
      </div>
    </form>
  );
}

// API mutation
export async function mutate(method, url, body, reload) {
  const response = await api[method](url, body);

  toast.success(response.data?.message || "Saved successfully");

  await reload?.();

  return response.data;
}
