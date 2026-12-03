
import { useState, useMemo } from "react";
import { useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import {
  Plus,
  X,
  RotateCcw,
  ArrowUpRight,
} from "lucide-react";

import {
  Form,
  Table,
  State,
  useData,
  rows,
  mutate,
  StatusBadge,
  PageHeader,
  SearchInput,
  FilterSelect,
  Pagination,
  formatChainage,
  RiskBadge,
  WaitingApprovalBadge,
} from "../components/Common";

import { endpoints as E } from "../api/endpoints";

const statuses = [
  "DRAFT",
  "SUBMITTED",
  "SCHEDULED",
  "INSPECTED",
  "APPROVED",
  "PARTIALLY_APPROVED",
  "REJECTED",
];

const queues = [
  { key: "all", label: "All RFIs" },
  { key: "pending", label: "Pending", statuses: ["SUBMITTED", "SCHEDULED", "INSPECTED"] },
  { key: "approved", label: "Approved", statuses: ["APPROVED"] },
  { key: "revision", label: "Needs revision", statuses: ["REJECTED", "PARTIALLY_APPROVED"] },
];

export default function Rfis() {
  const role = useSelector((s) => s.auth.user?.role);

  const q = useData(E.rfis);
  const packagesQuery = useData(E.packages);
  const layersQuery = useData(E.layers);

  const [showCreate, setShowCreate] = useState(false);
  const [params, setParams] = useSearchParams();
  const search = params.get("q") || "";
  const status = statuses.includes(params.get("status")) ? params.get("status") : "";
  const queue = queues.find((item) => item.key === params.get("queue"))?.key ?? "all";
  const packageId = params.get("package") || "";
  const layerId = params.get("layer") || "";
  const page = Math.max(1, Math.trunc(Number(params.get("page"))) || 1);
  const requestedSize = Number(params.get("size"));
  const pageSize = [5, 10, 20, 50].includes(requestedSize) ? requestedSize : 10;
  const listLocation = { pathname: "/rfis", search: params.size ? `?${params}` : "" };

  const rfis = rows(q.data, "rfis");
  const packages = rows(packagesQuery.data, "packages");
  const layers = rows(layersQuery.data, "layers");

  const packageName = (r) =>
    r.Package?.name ||
    packages.find((p) => p.id === r.packageId)?.name ||
    "Unavailable";

  const layerName = (r) =>
    r.Layer?.name ||
    layers.find((l) => l.id === r.layerId)?.name ||
    "Unavailable";

  // Include names already available in RFI responses
  const packageOptions = Array.from(
    new Map([
      ...packages.map((p) => [
        p.id,
        { value: p.id, label: p.name },
      ]),
      ...rfis
        .filter((r) => r.Package?.name)
        .map((r) => [
          r.packageId,
          { value: r.packageId, label: r.Package.name },
        ]),
    ]).values()
  );

  const layerOptions = Array.from(
    new Map([
      ...layers.map((l) => [
        l.id,
        { value: l.id, label: l.name },
      ]),
      ...rfis
        .filter((r) => r.Layer?.name)
        .map((r) => [
          r.layerId,
          { value: r.layerId, label: r.Layer.name },
        ]),
    ]).values()
  );

  // Search and filters
  const filtered = useMemo(() => {
    const queueStatuses = queues.find((item) => item.key === queue)?.statuses;
    const term = search.trim().toLowerCase();

    return rfis
      .filter((r) => {
        const searchable = [
          r.rfiNumber,
          packageName(r),
          layerName(r),
          r.contractor?.name,
          r.engineer?.name,
          r.status,
          r.remarks,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return (
          searchable.includes(term) &&
          (!queueStatuses || queueStatuses.includes(r.status)) &&
          (!status || r.status === status) &&
          (!packageId ||
            String(r.packageId) === packageId) &&
          (!layerId ||
            String(r.layerId) === layerId)
        );
      })
      .sort((a, b) => b.id - a.id);
  }, [rfis, packages, layers, search, status, queue, packageId, layerId]);

  // Pagination
  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / pageSize)
  );

  const currentPage = Math.min(page, totalPages);

  const visibleRfis = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  function updateParams(changes, replace = false) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, String(value));
        else next.delete(key);
      }
      return next;
    }, { replace });
  }

  const resetFilters = () => updateParams({ q: null, status: null, queue: null, package: null, layer: null, page: null });
  const hasFilters = Boolean(search || status || queue !== "all" || packageId || layerId);

  const createRfi = async (values) => {
    if (values.endChainage <= values.startChainage) {
      throw new Error(
        "End chainage must be greater than start chainage"
      );
    }

    await mutate("post", E.rfis, values, q.reload);

    setShowCreate(false);
    resetFilters();
  };

  const columns = [
    {
      key: "rfiNumber",
      label: "RFI Number",
      render: (r) => (
        <div>
          <Link
            to={`/rfis/${r.id}`}
            state={{ from: listLocation }}
            className="font-semibold text-stone-900 underline-offset-4 hover:underline"
          >
            {r.rfiNumber}
          </Link>

          <p className="mt-1 text-xs text-slate-400">
            Revision {r.revision ?? 0}
          </p>
        </div>
      ),
    },
    {
      key: "package",
      label: "Package / Layer",
      render: (r) => (
        <div>
          <p className="font-medium">{packageName(r)}</p>
          <p className="mt-1 text-xs text-slate-500">
            {layerName(r)}
          </p>
        </div>
      ),
    },
    {
      key: "chainage",
      label: "Chainage Range",
      render: (r) => (
        <div className="whitespace-nowrap">
          <p>
            {formatChainage(r.startChainage)} –{" "}
            {formatChainage(r.endChainage)}
          </p>

          <p className="mt-1 text-xs text-slate-500">
            {r.endChainage - r.startChainage} metres
          </p>
        </div>
      ),
    },
    {
      key: "contractor",
      label: "Contractor",
      render: (r) => r.contractor?.name || "—",
    },
    {
      key: "engineer",
      label: "Engineer",
      render: (r) => r.engineer?.name || "Not assigned",
    },
    {
      key: "status",
      label: "Status",
      render: (r) => <>
        <StatusBadge status={r.displayStatus || r.status} />
        {r.atRisk && <span className="ml-2"><RiskBadge /></span>}
        {r.missingPreviousLayer && <span className="ml-2"><WaitingApprovalBadge /></span>}
      </>,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Requests for inspection"
      >
        {role === "CONTRACTOR" && (
          <button
            onClick={() => setShowCreate(!showCreate)}
            className={showCreate ? "btn-secondary" : "btn"}
          >
            {showCreate ? <X size={18} /> : <Plus size={18} />}

            {showCreate ? "Cancel" : "Create RFI"}
          </button>
        )}
      </PageHeader>

      {/* Create RFI */}
      {role === "CONTRACTOR" && showCreate && (
        <section className="panel mb-5 border-amber-300">
          <h2 className="text-lg font-semibold">
            Create RFI Draft
          </h2>

          <p className="mb-5 mt-1 text-sm text-slate-500">
            Select the package and layer, then enter the start and end chainage in metres.
          </p>

          <State query={packagesQuery} />
          <State query={layersQuery} />

          {!packagesQuery.loading &&
            !layersQuery.loading &&
            !packagesQuery.error &&
            !layersQuery.error && (
              <Form
                fields={[
                  {
                    name: "packageId",
                    label: "Road Package",
                    numeric: true,
                    options: packages.map((p) => ({
                      value: p.id,
                      label: p.code
                        ? `${p.name} (${p.code})`
                        : p.name,
                    })),
                  },
                  {
                    name: "layerId",
                    label: "Construction Layer",
                    numeric: true,
                    options: layers.map((l) => ({
                      value: l.id,
                      label: l.name,
                    })),
                  },
                  {
                    name: "startChainage",
                    label: "Start Chainage (metres)",
                    type: "number",
                    min: 0,
                    step: 1,
                  },
                  {
                    name: "endChainage",
                    label: "End Chainage (metres)",
                    type: "number",
                    min: 0,
                    step: 1,
                  },
                  {
                    name: "remarks",
                    label: "Remarks",
                    type: "textarea",
                    optional: true,
                    fullWidth: true,
                    placeholder: "Additional inspection information...",
                  },
                ]}
                label="Create Draft"
                onSubmit={createRfi}
              />
            )}
        </section>
      )}

      {/* RFI list */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="workspace-tabs px-3" role="group" aria-label="RFI queues">
          {queues.map((item) => (
            <button key={item.key} type="button" aria-pressed={queue === item.key} onClick={() => {
              updateParams({ queue: item.key === "all" ? null : item.key, status: null, page: null });
            }}>
              {item.label}
              <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600 tabular-nums">
                {item.statuses ? rfis.filter((rfi) => item.statuses.includes(rfi.status)).length : rfis.length}
              </span>
            </button>
          ))}
        </div>
        <div className="border-b border-slate-200 p-3 sm:p-4">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1.5fr)_repeat(3,minmax(0,1fr))_auto]">
            <SearchInput
              value={search}
              onChange={(v) => updateParams({ q: v, page: null }, true)}
              placeholder="Search RFIs..."
            />

            <FilterSelect
              value={status}
              onChange={(v) => updateParams({ status: v, queue: null, page: null })}
              options={statuses}
              placeholder="All statuses"
            />

            <FilterSelect
              value={packageId}
              onChange={(v) => updateParams({ package: v, page: null })}
              options={packageOptions}
              placeholder="All packages"
            />

            <FilterSelect
              value={layerId}
              onChange={(v) => updateParams({ layer: v, page: null })}
              options={layerOptions}
              placeholder="All layers"
            />
            <button type="button" onClick={resetFilters} disabled={!hasFilters} className="btn-secondary">
              <RotateCcw size={14} aria-hidden="true" /> Reset
            </button>
          </div>
        </div>

        <State query={q} />

        {!q.loading && !q.error && (
          <>
            <Table
              items={visibleRfis}
              emptyMessage={hasFilters ? "No RFIs match these filters." : "No RFIs yet."}
              columns={columns}
              actions={(r) => (
                <Link
                  to={`/rfis/${r.id}`}
            state={{ from: listLocation }}
                  className="btn-secondary"
                >
                  Open <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              )}
            />

            <Pagination
              page={currentPage}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={(nextPage) => updateParams({ page: nextPage === 1 ? null : nextPage })}
              onPageSizeChange={(size) => updateParams({ size: size === 10 ? null : size, page: null })}
            />
          </>
        )}
      </section>
    </div>
  );
}
