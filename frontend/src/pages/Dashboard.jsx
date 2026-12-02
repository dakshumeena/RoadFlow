import { useEffect, useState, useRef } from "react";
import { toPng } from "html-to-image";
import { Activity, ArrowUpRight, BarChart3, Clock, Download, Hourglass, ShieldAlert, TriangleAlert } from "lucide-react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import {
  useData,
  State,
  rows,
  Table,
  StatusBadge,
  PageHeader,
  formatLabel,
  formatChainage,
  RiskBadge,
  WaitingApprovalBadge,
  Notice,
  formatDate,
} from "../components/Common";
import { endpoints as E } from "../api/endpoints";
import api from "../api/axios";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
const metricLabels = {
  totalPackages: "Packages",
  totalRFIs: "Total RFIs",
  pendingRFIs: "Pending RFIs",
  totalWorkLength: "Total work",
  totalApprovedLength: "Approved work",
  totalPlannedToDate: "Planned to date",
  totalApprovedToDate: "Approved to date",
  progressPercentage: "Overall progress",
  scheduleVariance: "Schedule variance",
};
const chainageColors = {
  DRAFT: "#a24b22",
  SUBMITTED: "#2356a4",
  SCHEDULED: "#7544a5",
  INSPECTED: "#137689",
  APPROVED: "#18834f",
  REJECTED: "#b63743",
  REVOKED: "#4c4944",
  NOT_STARTED: "#dedbd3",
};

function formatMetric(key, value) {
  const display = value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (key === "progressPercentage") return `${display}%`;
  if (["totalWorkLength", "totalApprovedLength", "totalPlannedToDate", "totalApprovedToDate", "scheduleVariance"].includes(key)) {
    return `${display} m`;
  }
  return display;
}

export default function Dashboard() {
  const role = useSelector((s) => s.auth.user?.role);

  const [packageChoice, setPackageChoice] = useState(null);
  const [view, setView] = useState("overview");
  const [stretch, setStretch] = useState(null);
  const [selectedLayer, setSelectedLayer] = useState("");
  const [seriesMode, setSeriesMode] = useState("cumulative");
  const stretchHeading = useRef(null);
  const stretchTrigger = useRef(null);
  const today = new Date().toISOString().slice(0, 10);

  const [historicalDate, setHistoricalDate] = useState(today);
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const chainageRef = useRef(null);
  const [exportingPNG, setExportingPNG] = useState(false);
  const [pngError, setPngError] = useState("");

  const packages = useData(E.packages);
  const packageOptions = rows(packages.data, "packages");
  const pkg = packageChoice ?? (packageOptions.length === 1 ? String(packageOptions[0].id) : "");
  const views = [
    ["overview", "Overview", Activity],
    ["reports", "Reports", BarChart3],
    ...(role === "CONTRACTOR" ? [] : [["alerts", "Alerts", TriangleAlert]]),
  ];

  const suffix = pkg ? `?packageId=${pkg}` : "";

  const q = useData(view === "overview" ? E.dashboard + suffix : null);
  const historical = useData(
    view === "reports" && pkg && historicalDate ? E.historicalProgress(pkg, historicalDate) : null,
  );

  const historicalData = historical.data;

  const p = useData(
    view === "reports" && pkg && role !== "CONTRACTOR" ? E.monthlyProgress(pkg) : null,
  );

  const c = useData(view === "overview" && pkg ? E.chainage(pkg) : null);
  const rfisQuery = useData(view === "overview" && stretch ? E.rfis : null);

  useEffect(() => {
    if (view === "overview" && stretch) stretchHeading.current?.focus();
  }, [view, stretch]);

  const stretchRFIs = stretch
    ? rows(rfisQuery.data, "rfis")
        .filter(
          (rfi) =>
            String(rfi.packageId) === String(pkg) &&
            String(rfi.layerId) === String(stretch.layerId) &&
            rfi.startChainage < stretch.endChainage &&
            rfi.endChainage > stretch.startChainage,
        )
        .sort((a, b) => b.id - a.id)
    : [];

  const s = useData(view === "alerts" && role !== "CONTRACTOR" ? E.stuck + suffix : null);

  const d = useData(
    view === "alerts" && ["ADMIN", "MANAGER"].includes(role) ? E.delay + suffix : null,
  );
  const stuckStretches = rows(s.data, "stretches");
  const scheduleLayers = rows(d.data, "report").flatMap((item) =>
    item.layers.map((layer) => ({ packageId: item.packageId, packageName: item.packageName, ...layer })),
  ).sort((left, right) => right.delayDays - left.delayDays);

  const summary = q.data?.summary || q.data?.stats || q.data || {};
  const numericMetrics = Object.entries(summary).filter(([, value]) => typeof value === "number");
  const primaryKeys = ["totalRFIs", "pendingRFIs", "totalApprovedLength", "progressPercentage"];
  const primaryMetrics = primaryKeys.flatMap((key) => numericMetrics.filter(([name]) => name === key));
  const secondaryMetrics = numericMetrics.filter(([key]) => !primaryKeys.includes(key));
  const renderMetric = ([key, value]) => (
    <div className="metric" key={key}>
      <dt className="metric-label">{metricLabels[key] || formatLabel(key)}</dt>
      <dd className="metric-value">{formatMetric(key, value)}</dd>
    </div>
  );
  const progressLayers = rows(p.data, "progress");

  const activeLayer =
    progressLayers.find((l) => String(l.layerId) === String(selectedLayer)) ||
    progressLayers[0];

  const chart = (activeLayer?.series || [])
    .map((item) => ({
      month: item.month,
      planned: seriesMode === "cumulative" ? item.cumulativePlanned : item.plannedLength,
      actual: seriesMode === "cumulative" ? item.cumulativeActual : item.actualLength,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
  const layers = rows(c.data, "layers");
  const selected = packageOptions.find(
    (x) => String(x.id) === pkg,
  );
  const start = Number(selected?.startChainage ?? c.data?.startChainage),
    end = Number(selected?.endChainage ?? c.data?.endChainage);
  const shortLayerNames = { Embankment: "Emb.", Subgrade: "Subg." };

  const downloadWeeklyPDF = async () => {
    if (!pkg || !historicalDate) return;

    try {
      setDownloadingPDF(true);
      setPdfError("");

      const response = await api.get(E.weeklyProgressPDF, {
        params: {
          packageId: pkg,
          date: historicalDate,
        },
        responseType: "blob",
      });

      const url = window.URL.createObjectURL(response.data);

      const link = document.createElement("a");

      link.href = url;
      link.download = `weekly-progress-${pkg}-${historicalDate}.pdf`;

      document.body.appendChild(link);

      link.click();

      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error(error);
      setPdfError("Failed to download weekly progress PDF.");
    } finally {
      setDownloadingPDF(false);
    }
  };

  const exportChainagePNG = async () => {
    if (!chainageRef.current || !pkg) return;

    try {
        setExportingPNG(true);
        setPngError("");

        const dataUrl = await toPng(
            chainageRef.current,
            {
                backgroundColor: "#ffffff",
                pixelRatio: 2
            }
        );

        const link = document.createElement("a");

        link.download = `chainage-strip-package-${pkg}.png`;
        link.href = dataUrl;

        document.body.appendChild(link);
        link.click();
        link.remove();

    } catch (error) {
        console.error(error);
        setPngError("Failed to export chainage strip.");

    } finally {
        setExportingPNG(false);
    }
};
  return (
    <>
      <PageHeader title="Project overview">
        <label className="w-full text-xs font-semibold text-slate-600 sm:w-56">
          Package
          <select
            className="mt-1"
            value={pkg}
            onChange={(event) => {
              setPackageChoice(event.target.value);
              setStretch(null);
              setSelectedLayer("");
              setPdfError("");
              setPngError("");
            }}
          >
            <option value="">All packages</option>
            {packageOptions.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
      </PageHeader>
      <State query={packages} />
      <State query={q} />
      <div className="workspace-tabs mb-5" role="group" aria-label="Dashboard views">
        {views.map(([key, label, Icon]) => (
          <button type="button" key={key} aria-pressed={view === key} onClick={() => {
            setStretch(null);
            setView(key);
          }}>
            <Icon size={16} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {view === "overview" && (
      <div className={`grid items-start gap-5 ${numericMetrics.length ? "xl:grid-cols-[minmax(0,1fr)_19rem]" : ""}`}>
     <section className="panel">

    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">

        <div>
          <h2 className="mb-0">Chainage strip</h2>
          {pkg && <p className="mt-1 text-xs text-stone-600">Select a stretch to see its RFIs.</p>}
        </div>

        <button
            type="button"
            onClick={exportChainagePNG}
            disabled={
                !pkg ||
                exportingPNG ||
                c.loading ||
                !!c.error ||
                !layers.length ||
                !(end > start)
            }
            className="btn-secondary"
        >
            <Download size={16} />

            {exportingPNG
                ? "Exporting..."
                : "Export PNG"}
        </button>

    </div>

    {pngError && (
        <p className="mb-3 text-sm text-red-600">
            {pngError}
        </p>
    )}

    <State query={c} />
    <div
    ref={chainageRef}
    className="rounded-md bg-white py-2"
>
    {pkg && (
        <div className="mb-5">
            <h3 className="text-sm font-semibold text-slate-700">
                {selected?.name}
            </h3>

        </div>
    )}
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 pb-3 text-xs text-slate-600">
          {Object.entries(chainageColors).map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span
                style={{ background: v }}
                className="inline-block size-2.5 rounded-sm"
              />
              {formatLabel(k)}
            </span>
          ))}
          <RiskBadge />
          <WaitingApprovalBadge />
        </div>
        {end > start && layers.length ? (
          layers.map((l, i) => (
            <div key={l.id ?? i} className="flex items-center gap-3 mb-3">
              <span className="w-12 shrink-0 text-xs font-semibold text-slate-600 sm:w-16" title={l.name || l.layerName}>
                {shortLayerNames[l.name || l.layerName] || l.name || l.layerName}
              </span>
              <div className="relative h-7 min-w-0 flex-1 rounded bg-slate-200">
                {(l.segments || []).map((x, j) => (
                  <button
                    key={j}
                    type="button"
                    title={`${formatChainage(x.startChainage)}–${formatChainage(x.endChainage)} · ${x.length} m · ${x.status.replaceAll("_", " ")}${x.atRisk ? " · At risk" : ""}${x.waitingForApproval ? " · Waiting for lower-layer approval" : ""}`}
                    onClick={(event) => {
                      stretchTrigger.current = event.currentTarget;
                      setStretch({
                        ...x,
                        layerId: l.layerId ?? l.id,
                        layerName: l.layerName || l.name,
                      });
                    }}
                    aria-pressed={stretch?.layerId === (l.layerId ?? l.id) &&
                      stretch?.startChainage === x.startChainage && stretch?.endChainage === x.endChainage}
                    className={`absolute grid h-full place-items-center border border-white
cursor-pointer hover:brightness-110
hover:ring-2 hover:ring-stone-900 hover:z-10 ${x.atRisk || x.waitingForApproval ? "z-[1]" : ""}`}
                    style={{
                      left: `${(100 * (x.startChainage - start)) / (end - start)}%`,
                      width: `${(100 * (x.endChainage - x.startChainage)) / (end - start)}%`,
                      background: chainageColors[x.status] || chainageColors.NOT_STARTED,
                    }}
                  >
                    {(x.atRisk || x.waitingForApproval) && (
                      <span className="pointer-events-none absolute top-1/2 left-1/2 flex -translate-1/2 gap-0.5" aria-hidden="true">
                        {x.atRisk && (
                          <span className="grid size-4 place-items-center rounded bg-amber-100 text-amber-950">
                            <ShieldAlert size={11} />
                          </span>
                        )}
                        {x.waitingForApproval && (
                          <span className="grid size-4 place-items-center rounded bg-violet-100 text-violet-950">
                            <Hourglass size={11} />
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))
        ) : (
          !c.loading && !c.error && <p className="text-stone-600">{pkg ? "No chainage data for this package." : "Choose a package to view its chainage strip."}</p>
        )}
        {end > start && (
          <div className="ml-[3.75rem] flex justify-between text-xs text-slate-500 tabular-nums sm:ml-[4.75rem]">
            <span>{formatChainage(start)}</span>
            <span>{formatChainage(end)}</span>
          </div>
        )}
        </div>
        {stretch && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 ref={stretchHeading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">Stretch details</h3>

                <p className="text-sm text-slate-500">
                  {selected?.name} · {stretch.layerName}
                </p>
              </div>

              <button
                onClick={() => {
                  setStretch(null);
                  stretchTrigger.current?.focus();
                }}
                type="button" className="btn-secondary"
              >
                Close
              </button>
            </div>

            {/* Stretch overview */}

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ["Start Chainage", formatChainage(stretch.startChainage)],
                ["End Chainage", formatChainage(stretch.endChainage)],
                ["Length", `${stretch.endChainage - stretch.startChainage} m`],
                ["Layer", stretch.layerName],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border bg-white p-4">
                  <p className="text-xs text-slate-500">{label}</p>

                  <p className="mt-1 font-semibold">{value}</p>
                </div>
              ))}
            </div>

            <div className="my-4 flex flex-wrap items-center gap-2">
              <span
                className="rounded-full px-3 py-1 text-xs font-medium text-white"
                style={{
                  backgroundColor: chainageColors[stretch.status] || chainageColors.NOT_STARTED,
                }}
              >
                {stretch.status.replaceAll("_", " ")}
              </span>
              {stretch.atRisk && <RiskBadge />}
              {stretch.waitingForApproval && <WaitingApprovalBadge />}
            </div>
            {stretch.atRisk && (
              <Notice tone="risk" title="Lower-layer approval revoked">
                Approval coverage still needs to be restored on this stretch.
              </Notice>
            )}

            {stretch.waitingForApproval && (
              <div className={stretch.atRisk ? "mt-2" : undefined}>
                <Notice tone="waiting" title="Draft is waiting for approval">
                  The layer below must be fully approved before this draft can be submitted.
                </Notice>
              </div>
            )}

            {/* Related RFIs */}

            <div className="mt-6">
              <h3 className="mb-4 font-semibold">
                Related RFIs ({stretchRFIs.length})
              </h3>

              <State query={rfisQuery} />

              {!rfisQuery.loading &&
                !rfisQuery.error &&
                stretchRFIs.length === 0 && (
                  <div className="rounded-lg border bg-white p-5 text-center text-sm text-slate-500">
                    No accessible RFI records found for this stretch.
                  </div>
                )}

              {stretchRFIs.map((rfi) => (
                <div
                  key={rfi.id}
                  className="mb-4 rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-stone-900">
                        {rfi.rfiNumber}
                      </h3>

                      <p className="text-xs text-slate-500">
                        RFI ID: {rfi.id} · Revision {rfi.revision}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={rfi.status} />
                      {rfi.atRisk && <RiskBadge />}
                      {rfi.missingPreviousLayer && <WaitingApprovalBadge />}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                    {[
                      ["Package", rfi.Package?.name],
                      ["Layer", rfi.Layer?.name],
                      ["Contractor", rfi.contractor?.name],
                      ["Engineer", rfi.engineer?.name || "Not assigned"],
                      ["Start Chainage", formatChainage(rfi.startChainage)],
                      ["End Chainage", formatChainage(rfi.endChainage)],
                      [
                        "Total Length",
                        `${rfi.endChainage - rfi.startChainage} m`,
                      ],
                      ["Created At", formatDate(rfi.createdAt)],
                      [
                        "Submitted At",
                        rfi.submittedAt
                          ? formatDate(rfi.submittedAt)
                          : "Not submitted",
                      ],
                      [
                        "Scheduled At",
                        rfi.scheduledAt
                          ? formatDate(rfi.scheduledAt)
                          : "Not scheduled",
                      ],
                      [
                        "Inspected At",
                        rfi.inspectedAt
                          ? formatDate(rfi.inspectedAt)
                          : "Not inspected",
                      ],
                      ["Parent RFI ID", rfi.parentRfiId ?? "Original RFI"],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <p className="text-xs text-slate-500">{label}</p>

                        <p className="mt-1 break-words text-sm font-medium">
                          {value ?? "—"}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 rounded-lg bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Remarks</p>

                    <p className="mt-1 text-sm">
                      {rfi.remarks || "No remarks provided."}
                    </p>
                  </div>

                  <div className="mt-4 flex justify-end">
                    <Link
                      to={`/rfis/${rfi.id}`}
                      className="btn"
                    >
                      View Complete RFI →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      {numericMetrics.length > 0 && (
        <section aria-label="Progress summary" className="panel self-start">
          <h2>Progress summary</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {primaryMetrics.map(renderMetric)}
          </dl>
          {secondaryMetrics.length > 0 && (
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-200 pt-4">
              {secondaryMetrics.map(([key, value]) => (
                <div key={key}>
                  <dt className="metric-label">{metricLabels[key] || formatLabel(key)}</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">{formatMetric(key, value)}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
      </div>
      )}
      {view === "reports" && (
      <div className={`mb-5 grid gap-5 ${role !== "CONTRACTOR" ? "xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" : ""}`}>
      {role !== "CONTRACTOR" && (
      <section className="panel">
        <h2>Planned vs actual progress</h2>
        {progressLayers.length > 0 && (
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
          <select
            aria-label="Progress layer"
            value={activeLayer?.layerId || ""}
            onChange={(e) => setSelectedLayer(e.target.value)}
          >
            {progressLayers.map((layer) => (
              <option key={layer.layerId} value={layer.layerId}>
                {layer.layerName}
              </option>
            ))}
          </select>
          <select aria-label="Chart totals" value={seriesMode} onChange={(event) => setSeriesMode(event.target.value)}>
            <option value="cumulative">Cumulative progress</option>
            <option value="monthly">Month by month</option>
          </select>
          </div>
        )}
        <State query={p} />
        {chart.length ? (
          <>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chart}>
              <CartesianGrid stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#475569" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#475569" }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(value, name) => [`${Number(value).toLocaleString()} m`, name]} />
              <Legend />
              <Line dataKey="planned" name="Planned" stroke="#a16207" strokeWidth={2} dot={{ r: 2 }} />
              <Line dataKey="actual" name="Actual" stroke="#047857" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
          <details className="mt-2 border-t border-stone-200 pt-3">
            <summary className="cursor-pointer text-sm font-medium text-stone-700">View chart data</summary>
            <Table items={chart} columns={[
              { key: "month", label: "Month" },
              { key: "planned", label: "Planned (m)", render: (row) => row.planned?.toLocaleString() ?? "—" },
              { key: "actual", label: "Actual (m)", render: (row) => row.actual?.toLocaleString() ?? "—" },
            ]} />
          </details>
          </>
        ) : (
          !p.loading && !p.error && <p className="text-sm text-slate-500">{pkg ? "No progress series available." : "Select a package to view monthly progress."}</p>
        )}
      </section>
      )}
      <section className="panel">
        <h2>Historical progress</h2>

        <p className="text-sm text-slate-500 mb-4">
          View approved layer-wise progress as of any past date.
        </p>

        {!pkg ? (
          <p className="text-sm text-slate-500">
            Select a package to view historical progress.
          </p>
        ) : (
          <>
            <div className="mb-5">
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Progress as of
                  </label>

                  <input
                    type="date"
                    value={historicalDate}
                    max={today}
                    onChange={(e) => {
                      setHistoricalDate(e.target.value);
                      setPdfError("");
                    }}
                    className="border rounded-lg p-2 max-w-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={downloadWeeklyPDF}
                  disabled={downloadingPDF || !historicalDate}
                  className="btn-secondary"
                >
                  {downloadingPDF ? "Downloading..." : "Download Weekly PDF"}
                </button>
              </div>

              <p className="mt-2 text-xs text-slate-500">
                Download the progress report for the seven days ending on the
                selected date.
              </p>

              {pdfError && (
                <Notice tone="danger" title="PDF download failed">{pdfError}</Notice>
              )}
            </div>

            <State query={historical} />

            {!historical.loading &&
              !historical.error &&
              historicalData &&
              String(historicalData.packageId) === String(pkg) &&
              historicalData.date === historicalDate && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <p className="text-sm text-slate-500">Package Length</p>

                      <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                        {historicalData.packageLengthKm} km
                      </p>
                    </div>

                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <p className="text-sm text-slate-500">
                        Approved Layer-wise Work
                      </p>

                      <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                        {historicalData.totalApprovedKm.toFixed(3)} km
                      </p>
                    </div>

                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <p className="text-sm text-slate-500">Overall Progress</p>

                      <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                        {historicalData.progressPercentage}%
                      </p>
                    </div>
                  </div>

                  <h3 className="mb-4 font-semibold">Progress by layer</h3>

                  {historicalData.layers.map((layer) => (
                    <div key={layer.layerId} className="mb-4">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-medium">
                          {layer.layerName}
                        </span>

                        <span className="text-sm text-slate-600">
                          {layer.approvedKm.toFixed(3)} / {layer.totalKm} km (
                          {layer.progressPercentage}%)
                        </span>
                      </div>

                      <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                        <div
                          className="bg-green-600 h-3 rounded-full"
                          style={{
                            width: `${Math.min(
                              layer.progressPercentage,
                              100,
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </>
              )}
          </>
        )}
      </section>
      </div>
      )}
      {view === "alerts" && role !== "CONTRACTOR" && (
        <div className="grid items-start gap-5">
          <section className="panel">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="mb-1">Stuck stretches</h2>
                <p className="text-sm text-stone-600">Inspections waiting over 48 hours or next layers waiting over 30 days.</p>
              </div>
              {s.data && (
                <span className="rounded-md bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700 tabular-nums">
                  {stuckStretches.length} {stuckStretches.length === 1 ? "stretch" : "stretches"}
                </span>
              )}
            </div>
            <State query={s} />
            {!s.loading && !s.error && s.data && (stuckStretches.length ? (
              <ul className="grid gap-2">
                {stuckStretches.map((item) => {
                  const inspection = item.type === "PENDING_RFI";
                  const Icon = inspection ? Clock : ShieldAlert;
                  return (
                    <li key={`${item.packageId}-${item.rfiId}-${item.startChainage}-${item.endChainage}-${item.type}`}
                      className="flex flex-wrap items-start gap-3 rounded-lg bg-stone-50 p-3.5 sm:items-center">
                      <span className={`grid size-6 shrink-0 place-items-center rounded-md ${inspection ? "bg-violet-100 text-violet-800" : "bg-amber-100 text-amber-900"}`}>
                        <Icon size={13} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-stone-950">{item.reason}</p>
                        <p className="mt-0.5 text-sm text-stone-600">
                          {item.packageName} ? {item.layerName}{item.nextLayerName ? ` ? ${item.nextLayerName}` : ""}
                        </p>
                        <p className="mt-0.5 text-xs text-stone-600 tabular-nums">
                          {formatChainage(item.startChainage)}?{formatChainage(item.endChainage)} ? {item.length} m
                        </p>
                      </div>
                      <div className="ml-9 flex flex-wrap items-center gap-2 sm:ml-0">
                        <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">
                          Waiting {inspection ? `${item.ageHours} h` : `${item.ageDays} d`}
                        </span>
                        {item.rfiId && (
                          <Link className="btn-secondary" to={`/rfis/${item.rfiId}`}>
                            Open RFI <ArrowUpRight size={14} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Notice tone="success" title="No stuck stretches" />
            ))}
          </section>
          {["ADMIN", "MANAGER"].includes(role) && (
            <section className="panel">
              <h2>Schedule delays</h2>
              <State query={d} />
              {!d.loading && !d.error && d.data && (
                <Table
                  items={scheduleLayers}
                  columns={[
                    "packageName",
                    "layerName",
                    { key: "oldestMissedDeadline", label: "Missed deadline" },
                    { key: "delayDays", label: "Days behind", render: (item) => item.delayDays || "?" },
                    "status",
                  ]}
                  emptyMessage="No schedule data for this selection."
                />
              )}
            </section>
          )}
        </div>
      )}
    </>
  );
}
