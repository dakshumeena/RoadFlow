
import { useState, useMemo } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import {
  Plus,
  ClipboardList,
  Clock,
  CheckCircle,
  XCircle,
  Eye,
  X,
  RotateCcw,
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

function SummaryCard({ label, value, Icon, color }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {value}
          </p>
        </div>

        <div className={`rounded-xl p-3 ${color}`}>
          <Icon size={23} />
        </div>
      </div>
    </div>
  );
}

export default function Rfis() {
  const role = useSelector((s) => s.auth.user?.role);

  const q = useData(E.rfis);
  const packagesQuery = useData(E.packages);
  const layersQuery = useData(E.layers);

  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [packageId, setPackageId] = useState("");
  const [layerId, setLayerId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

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
          (!status || r.status === status) &&
          (!packageId ||
            String(r.packageId) === packageId) &&
          (!layerId ||
            String(r.layerId) === layerId)
        );
      })
      .sort((a, b) => b.id - a.id);
  }, [rfis, packages, layers, search, status, packageId, layerId]);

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

  const updateFilter = (setter, value) => {
    setter(value);
    setPage(1);
  };

  const resetFilters = () => {
    setSearch("");
    setStatus("");
    setPackageId("");
    setLayerId("");
    setPage(1);
  };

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
            className="font-semibold text-blue-600 hover:underline"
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
        <StatusBadge status={r.status} />
        {r.atRisk && <span className="ml-2"><RiskBadge /></span>}
        {r.missingPreviousLayer && <span className="ml-2"><WaitingApprovalBadge /></span>}
      </>,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Requests for Inspection"
        description="Manage, monitor and track road construction inspections."
      >
        {role === "CONTRACTOR" && (
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            {showCreate ? <X size={18} /> : <Plus size={18} />}

            {showCreate ? "Cancel" : "Create RFI"}
          </button>
        )}
      </PageHeader>

      {/* Summary cards */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Total RFIs"
          value={rfis.length}
          Icon={ClipboardList}
          color="bg-blue-50 text-blue-600"
        />

        <SummaryCard
          label="Pending Inspections"
          value={
            rfis.filter((r) =>
              ["SUBMITTED", "SCHEDULED", "INSPECTED"].includes(
                r.status
              )
            ).length
          }
          Icon={Clock}
          color="bg-amber-50 text-amber-600"
        />

        <SummaryCard
          label="Approved"
          value={
            rfis.filter((r) => r.status === "APPROVED").length
          }
          Icon={CheckCircle}
          color="bg-green-50 text-green-600"
        />

        <SummaryCard
          label="Needs Revision"
          value={
            rfis.filter((r) =>
              ["REJECTED", "PARTIALLY_APPROVED"].includes(
                r.status
              )
            ).length
          }
          Icon={XCircle}
          color="bg-red-50 text-red-600"
        />
      </div>

      {/* Create RFI */}
      {role === "CONTRACTOR" && showCreate && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-6">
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
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">All RFIs</h2>

            <button
              onClick={resetFilters}
              className="flex items-center gap-2 text-sm text-slate-500 hover:text-blue-600"
            >
              <RotateCcw size={15} />
              Reset filters
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <SearchInput
              value={search}
              onChange={(v) => updateFilter(setSearch, v)}
              placeholder="Search RFIs..."
            />

            <FilterSelect
              value={status}
              onChange={(v) => updateFilter(setStatus, v)}
              options={statuses}
              placeholder="All statuses"
            />

            <FilterSelect
              value={packageId}
              onChange={(v) => updateFilter(setPackageId, v)}
              options={packageOptions}
              placeholder="All packages"
            />

            <FilterSelect
              value={layerId}
              onChange={(v) => updateFilter(setLayerId, v)}
              options={layerOptions}
              placeholder="All layers"
            />
          </div>
        </div>

        <State query={q} />

        {!q.loading && !q.error && (
          <>
            <Table
              items={visibleRfis}
              columns={columns}
              actions={(r) => (
                <Link
                  to={`/rfis/${r.id}`}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                >
                  <Eye size={16} />
                  View Details
                </Link>
              )}
            />

            <Pagination
              page={currentPage}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </>
        )}
      </section>
    </div>
  );
}
