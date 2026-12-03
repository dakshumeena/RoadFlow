import { useEffect, useState, useRef } from "react";
import { toPng } from "html-to-image";
import { Map, ChartNoAxesCombined, Bell, Activity, ClipboardList, Route, ArrowUpRight, BarChart3, Clock, Download, Hourglass, ShieldAlert, TriangleAlert } from "lucide-react";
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
  DRAFT: "#facc15",
  SUBMITTED: "#1d4ed8",
  SCHEDULED: "#7e22ce",
  INSPECTED: "#0e7490",
  APPROVED: "#15803d",
  REJECTED: "#b91c1c",
  REVOKED: "#292524",
  NOT_STARTED: "#e7e5e4",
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
    ["overview", "Overview", Map],
    ["reports", "Reports", ChartNoAxesCombined],
    ...(role === "CONTRACTOR" ? [] : [["alerts", "Alerts", Bell]]),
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
  function selectPackage(id) {
    setPackageChoice(id);
    setStretch(null);
    setSelectedLayer("");
    setPdfError("");
    setPngError("");
  }
  const metricIcons = { totalRFIs: ClipboardList, pendingRFIs: Clock, totalApprovedLength: Route, progressPercentage: Activity };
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
    } catch {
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

    } catch {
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
            onChange={(event) => selectPackage(event.target.value)}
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
      <div className="overview-tabs mb-5" role="group" aria-label="Dashboard views">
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
      <div className="space-y-5">
        {numericMetrics.length > 0 && (
          <section aria-label="Progress summary" className="overflow-hidden rounded-xl border border-stone-200 bg-white">
            <dl className="grid grid-cols-2 md:grid-cols-4">
              {primaryMetrics.map(([key, value]) => {
                const Icon = metricIcons[key];
                const progress = key === "progressPercentage";
                return (
                  <div key={key} className={`min-w-0 p-4 sm:p-5 ${progress ? "bg-stone-900 text-white" : "text-stone-900"}`}>
                    <dt className="flex items-center gap-2 text-xs font-medium"><Icon size={15} aria-hidden="true" />{metricLabels[key]}</dt>
                    <dd className="mt-3 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{formatMetric(key, value)}</dd>
                    {progress && <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-stone-700"><div className="h-full bg-amber-300" style={{width: `${Math.min(100, Math.max(0, value))}%`}} /></div>}
                  </div>
                );
              })}
            </dl>
            {secondaryMetrics.length > 0 && <details className="border-t border-stone-200 px-4 py-3 sm:px-5">
              <summary className="w-fit cursor-pointer text-sm font-medium text-stone-600">More project metrics</summary>
              <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                {secondaryMetrics.map(([key, value]) => <div className="metric" key={key}><dt className="metric-label">{metricLabels[key] || formatLabel(key)}</dt><dd className="mt-1 font-semibold">{formatMetric(key, value)}</dd></div>)}
              </dl>
            </details>}
          </section>
        )}
        {!pkg ? <section className="panel">
          <h2>Packages</h2>
          {!packages.loading && !packages.error && (packageOptions.length ? <ul className="divide-y divide-stone-100">
            {packageOptions.map((item) => <li key={item.id}>
              <button type="button" onClick={() => selectPackage(String(item.id))} className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-stone-50">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-stone-100"><Route size={16} /></span>
                <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{item.name}</span><span className="text-xs text-stone-600">{item.code} · {formatChainage(item.startChainage)}–{formatChainage(item.endChainage)}</span></span>
                <span className="hidden text-xs font-medium text-stone-600 sm:block">View stretches</span><ArrowUpRight size={15} />
              </button>
            </li>)}
          </ul> : <p className="text-sm text-stone-600">No packages available.</p>)}
        </section> : <section className="panel">

    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">

        <div>
          <h2 className="mb-0">Stretch map</h2>
          {pkg && <p className="mt-1 text-xs text-stone-600">Select a stretch to see its RFIs.</p>}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {layers.length > 0 && <select aria-label="Find a stretch" className="min-w-0 flex-1 sm:w-52 sm:flex-none"
            value="" onChange={event => {
              if (!event.target.value) return;
              const [layerIndex, segmentIndex] = event.target.value.split(":").map(Number);
              const layer = layers[layerIndex];
              stretchTrigger.current = event.currentTarget;
              setStretch({ ...layer.segments[segmentIndex], layerId: layer.layerId ?? layer.id, layerName: layer.layerName || layer.name });
            }}>
            <option value="">Find a stretch</option>
            {layers.map((layer, layerIndex) => <optgroup key={layer.layerId ?? layer.id} label={layer.layerName || layer.name}>
              {(layer.segments || []).map((segment, segmentIndex) => <option key={segmentIndex} value={`${layerIndex}:${segmentIndex}`}>
                {formatChainage(segment.startChainage)} to {formatChainage(segment.endChainage)} ({formatLabel(segment.status)})
              </option>)}
            </optgroup>)}
          </select>}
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
          <div className="space-y-3">
            {layers.map((layer, index) => {
              const layerId = layer.layerId ?? layer.id;
              const name = layer.layerName || layer.name;
              const segments = layer.segments || [];
              const active = stretch?.layerId === layerId;
              function openSegment(segment, trigger) {
                stretchTrigger.current = trigger;
                setStretch({ ...segment, layerId, layerName: name });
              }
              return (
                <div key={layerId ?? index} className="rounded-xl bg-stone-50 p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <h3 className="text-sm font-semibold" title={name}>{shortLayerNames[name] || name}</h3>

                  </div>
                  <div className="stretch-lane relative h-14">
                    {segments.map((segment, i) => {
                      const width = 100 * (segment.endChainage - segment.startChainage) / (end - start);
                      const label = `${formatChainage(segment.startChainage)} to ${formatChainage(segment.endChainage)}, ${formatLabel(segment.status)}${segment.atRisk ? ", at risk" : ""}${segment.waitingForApproval ? ", waiting for approval" : ""}`;
                      return <button key={i} type="button" title={label} aria-label={label}
                        aria-pressed={active && stretch.startChainage === segment.startChainage && stretch.endChainage === segment.endChainage}
                        onClick={event => openSegment(segment, event.currentTarget)}
                        className="stretch-segment absolute top-1 bottom-1 flex items-center justify-center gap-1"
                        data-status={segment.status}
                        style={{left: `${100 * (segment.startChainage - start) / (end - start)}%`, width: `${width}%`, "--segment-color": chainageColors[segment.status] || chainageColors.NOT_STARTED}}>
                        {width >= 14 && <span aria-hidden="true" className="hidden truncate px-1 text-[11px] font-semibold sm:block">{formatLabel(segment.status)}</span>}
                        {(segment.atRisk || segment.waitingForApproval) && <span aria-hidden="true" className="absolute -top-2 right-0 flex gap-0.5">
                          {segment.atRisk && <span className="rounded bg-amber-200 p-1 text-amber-950"><ShieldAlert size={12} /></span>}
                          {segment.waitingForApproval && <span className="rounded bg-violet-100 p-1 text-violet-950"><Hourglass size={12} /></span>}
                        </span>}
                      </button>;
                    })}
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] text-stone-500 tabular-nums">
                    {[0, 0.25, 0.5, 0.75, 1].map(fraction => <span key={fraction}>{formatChainage(Math.round(start + (end - start) * fraction))}</span>)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : !c.loading && !c.error && <p className="text-stone-600">No stretch data for this package.</p>}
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
                      <StatusBadge status={rfi.displayStatus || rfi.status} />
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
      </section>}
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
                    className="max-w-xs"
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
                          {formatChainage(item.startChainage)}–{formatChainage(item.endChainage)} · {item.length} m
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
