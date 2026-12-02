import { useState, useRef } from "react";
import { toPng } from "html-to-image";
import { Clock, Download, TriangleAlert } from "lucide-react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import {
  useData,
  State,
  rows,
  Table,
  StatusBadge,
  formatChainage,
  RiskBadge,
  WaitingApprovalBadge,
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
export default function Dashboard() {
  const role = useSelector((s) => s.auth.user?.role);

  const [pkg, setPkg] = useState("");
  const [stretch, setStretch] = useState(null);
  const [selectedLayer, setSelectedLayer] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  const [historicalDate, setHistoricalDate] = useState(today);
  const [downloadingPDF, setDownloadingPDF] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const chainageRef = useRef(null);
  const [exportingPNG, setExportingPNG] = useState(false);
  const [pngError, setPngError] = useState("");

  const packages = useData(E.packages);

  const suffix = pkg ? `?packageId=${pkg}` : "";

  const q = useData(E.dashboard + suffix);
  const historical = useData(
    pkg && historicalDate ? E.historicalProgress(pkg, historicalDate) : null,
  );

  const historicalData = historical.data;

  const p = useData(
    pkg && role !== "CONTRACTOR" ? E.monthlyProgress(pkg) : null,
  );

  const c = useData(pkg ? E.chainage(pkg) : null);
  const rfisQuery = useData(pkg ? E.rfis : null);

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

  const s = useData(role !== "CONTRACTOR" ? E.stuck + suffix : null);

  const d = useData(
    ["ADMIN", "MANAGER"].includes(role) ? E.delay + suffix : null,
  );
  const summary = q.data?.summary || q.data?.stats || q.data || {};
  const progressLayers = rows(p.data, "progress");

  const activeLayer =
    progressLayers.find((l) => String(l.layerId) === String(selectedLayer)) ||
    progressLayers[0];

  const chart = (activeLayer?.series || [])
    .map((item) => ({
      month: item.month,
      planned: item.plannedLength,
      actual: item.actualLength,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
  const layers = rows(c.data, "layers");
  const selected = rows(packages.data, "packages").find(
    (x) => String(x.id) === pkg,
  );
  const start = Number(selected?.startChainage ?? c.data?.startChainage),
    end = Number(selected?.endChainage ?? c.data?.endChainage);
  const colors = {
    DRAFT: "#e1e807",
    APPROVED: "#07ba0a",
    SUBMITTED: "#074cba",
    UNDER_INSPECTION: "#ba5e07",
    REJECTED: "#ba0707",
    REVOKED: "#475569",
    NOT_STARTED: "#cbd5e1",
  };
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
      <h1>Progress dashboard</h1>
      <select
        className="mb-4 max-w-sm"
        value={pkg}
        onChange={(e) => {
          setPkg(e.target.value);
          setStretch(null);
        }}
      >
        <option value="">All packages</option>
        {rows(packages.data, "packages").map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <State query={q} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {Object.entries(summary)
          .filter(([, v]) => typeof v === "number")
          .map(([k, v]) => (
            <div className="panel" key={k}>
              <p className="text-slate-500">{k}</p>
              <p className="text-3xl font-bold">{v}</p>
            </div>
          ))}
      </div>
      <section className="panel mb-4">
        <h2>Planned vs actual progress</h2>
        {progressLayers.length > 0 && (
          <select
            className="border rounded-lg p-2 my-3"
            value={activeLayer?.layerId || ""}
            onChange={(e) => setSelectedLayer(e.target.value)}
          >
            {progressLayers.map((layer) => (
              <option key={layer.layerId} value={layer.layerId}>
                {layer.layerName}
              </option>
            ))}
          </select>
        )}
        <State query={p} />
        {chart.length ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chart}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line dataKey="planned" stroke="#2563eb" />
              <Line dataKey="actual" stroke="#16a34a" />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p>No progress series available.</p>
        )}
      </section>
      <section className="panel mb-4">
        <h2>Historical Progress</h2>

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
                  className="rounded-lg bg-green-600 px-4 py-2
                       text-sm font-semibold text-white
                       hover:bg-green-700
                       disabled:opacity-50
                       disabled:cursor-not-allowed"
                >
                  {downloadingPDF ? "Downloading..." : "Download Weekly PDF"}
                </button>
              </div>

              <p className="mt-2 text-xs text-slate-500">
                Download the progress report for the seven days ending on the
                selected date.
              </p>

              {pdfError && (
                <p className="mt-2 text-sm text-red-600">{pdfError}</p>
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
                    <div className="rounded-lg bg-blue-50 p-4">
                      <p className="text-sm text-slate-500">Package Length</p>

                      <p className="text-2xl font-bold text-blue-700">
                        {historicalData.packageLengthKm} km
                      </p>
                    </div>

                    <div className="rounded-lg bg-green-50 p-4">
                      <p className="text-sm text-slate-500">
                        Approved Layer-wise Work
                      </p>

                      <p className="text-2xl font-bold text-green-700">
                        {historicalData.totalApprovedKm.toFixed(3)} km
                      </p>
                    </div>

                    <div className="rounded-lg bg-purple-50 p-4">
                      <p className="text-sm text-slate-500">Overall Progress</p>

                      <p className="text-2xl font-bold text-purple-700">
                        {historicalData.progressPercentage}%
                      </p>
                    </div>
                  </div>

                  <h3 className="font-semibold mb-4">Layer-wise Progress</h3>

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
     <section className="panel mb-4">

    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">

        <h2>Chainage strip</h2>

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
            className="flex items-center gap-2 rounded-lg
                       bg-blue-600 px-4 py-2 text-sm
                       font-semibold text-white
                       hover:bg-blue-700
                       disabled:opacity-50
                       disabled:cursor-not-allowed"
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
    className="bg-white p-4 rounded-lg"
>
    {pkg && (
        <div className="mb-5">
            <h3 className="text-lg font-semibold">
                {selected?.name}
            </h3>

            <p className="text-sm text-slate-500">
                Layer-wise Chainage Progress
            </p>
        </div>
    )}
        <div className="flex flex-wrap gap-3 text-xs mb-4">
          {Object.entries(colors).map(([k, v]) => (
            <span key={k}>
              <span
                style={{ background: v }}
                className="inline-block w-3 h-3 mr-1"
              />
              {k}
            </span>
          ))}
          <RiskBadge />
          <WaitingApprovalBadge />
        </div>
        {end > start && layers.length ? (
          layers.map((l, i) => (
            <div key={l.id ?? i} className="flex items-center gap-3 mb-3">
              <span className="w-24 text-sm" title={l.name || l.layerName}>
                {shortLayerNames[l.name || l.layerName] || l.name || l.layerName}
              </span>
              <div className="relative bg-slate-300 h-8 flex-1 rounded">
                {(l.segments || []).map((x, j) => (
                  <button
                    key={j}
                    type="button"
                    title={`${formatChainage(x.startChainage)}–${formatChainage(x.endChainage)} · ${x.length} m · ${x.status.replaceAll("_", " ")}${x.atRisk ? " · At risk" : ""}${x.waitingForApproval ? " · Waiting for lower-layer approval" : ""}`}
                    onClick={() =>
                      setStretch({
                        ...x,
                        layerId: l.layerId ?? l.id,
                        layerName: l.layerName || l.name,
                      })
                    }
                    className={`absolute grid h-full place-items-center border border-white
cursor-pointer hover:brightness-110
hover:ring-2 hover:ring-blue-600 hover:z-10 ${x.atRisk ? "z-[1] ring-2 ring-inset ring-amber-400" : x.waitingForApproval ? "z-[1] ring-2 ring-inset ring-sky-400" : ""}`}
                    style={{
                      left: `${(100 * (x.startChainage - start)) / (end - start)}%`,
                      width: `${(100 * (x.endChainage - x.startChainage)) / (end - start)}%`,
                      background: colors[x.status] || colors.NOT_STARTED,
                    }}
                  >
                    {x.atRisk && (
                      <span className="pointer-events-none grid h-5 w-5 place-items-center rounded-full bg-amber-300 text-amber-950 shadow-sm">
                        <TriangleAlert size={14} aria-hidden="true" />
                      </span>
                    )}
                    {!x.atRisk && x.waitingForApproval && (
                      <span className="pointer-events-none grid h-5 w-5 place-items-center rounded-full bg-sky-200 text-sky-950 shadow-sm">
                        <Clock size={14} aria-hidden="true" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))
        ) : (
          <p>Select a package with chainage data.</p>
        )}
        {end > start && (
          <div className="flex justify-between text-xs">
            <span>{formatChainage(start)}</span>
            <span>{formatChainage(end)}</span>
          </div>
        )}
        </div>
        {stretch && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">Stretch Details</h3>

                <p className="text-sm text-slate-500">
                  {selected?.name} · {stretch.layerName}
                </p>
              </div>

              <button
                onClick={() => setStretch(null)}
                className="rounded-lg border bg-white px-3 py-2 text-sm hover:bg-slate-100"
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
                  backgroundColor: colors[stretch.status] || colors.NOT_STARTED,
                }}
              >
                {stretch.status.replaceAll("_", " ")}
              </span>
              {stretch.atRisk && <RiskBadge />}
              {stretch.waitingForApproval && <WaitingApprovalBadge />}
            </div>
            {stretch.atRisk && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                An approval on a lower layer was revoked and coverage has yet to be restored on this stretch.
              </p>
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
                      <h3 className="font-semibold text-blue-600">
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
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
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
      {role !== "CONTRACTOR" && (
        <section className="panel mb-4">
          <h2>Stuck stretches</h2>

          <p className="text-sm text-slate-500 mb-4">
            Next-layer delays over 30 days and pending inspections over 48
            hours.
          </p>

          <State query={s} />

          {s.data &&
            (rows(s.data, "stretches").length === 0 ? (
              <div className="bg-green-50 text-green-700 p-4 rounded-lg">
                No stuck stretches found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100">
                    <tr>
                      {[
                        "Package",
                        "Layer",
                        "Chainage (m)",
                        "Length (m)",
                        "Delay",
                        "Reason",
                      ].map((heading) => (
                        <th key={heading} className="p-3">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {rows(s.data, "stretches").map((item, index) => (
                      <tr key={index} className="border-b">
                        <td className="p-3">{item.packageName}</td>

                        <td className="p-3">
                          {item.layerName}

                          {item.nextLayerName && (
                            <p className="text-xs text-slate-500">
                              Next: {item.nextLayerName}
                            </p>
                          )}
                        </td>

                        <td className="p-3">
                          {item.startChainage} - {item.endChainage}
                        </td>

                        <td className="p-3">{item.length}</td>

                        <td className="p-3">
                          <span className="bg-red-100 text-red-700 px-2 py-1 rounded-full">
                            {item.type === "PENDING_RFI"
                              ? `${item.ageHours} hours`
                              : `${item.ageDays} days`}
                          </span>
                        </td>

                        <td className="p-3">
                          {item.reason}

                          {item.rfiNumber && (
                            <p className="text-xs text-slate-500">
                              {item.rfiNumber}
                            </p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </section>
      )}
      <section className="panel">
        <h2>Schedule delays</h2>
        <State query={d} />
        <Table
          items={rows(d.data, "report").flatMap((pkg) =>
            pkg.layers.map((layer) => ({
              packageId: pkg.packageId,
              packageName: pkg.packageName,
              ...layer,
            })),
          )}
          columns={[
            "packageName",
            "layerName",
            "oldestMissedDeadline",
            "delayDays",
            "status",
          ]}
        />
      </section>
    </>
  );
}
