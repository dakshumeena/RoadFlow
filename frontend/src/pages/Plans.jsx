import { useSelector } from "react-redux";
import { useState } from "react";
import toast from "react-hot-toast";
import {
  CalendarDays,
  Upload,
  ClipboardList,
  RefreshCw,
} from "lucide-react";

import {
  Form,
  Table,
  State,
  useData,
  rows,
  errorText,
  PageHeader,
} from "../components/Common";

import { endpoints as E } from "../api/endpoints";
import api from "../api/axios";

function formatMonth(value) {
  if (!value) return "—";

  const date = new Date(`${String(value).slice(0, 7)}-01T00:00:00`);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

function formatLength(value) {
  return `${Number(value).toLocaleString("en-IN")} m`;
}

export default function Plans() {
  const q = useData(E.plans);
  const packagesQuery = useData(E.packages);
  const layersQuery = useData(E.layers);

  const role = useSelector((s) => s.auth.user?.role);

  const [busy, setBusy] = useState(false);

  const canManage = ["MANAGER", "ADMIN"].includes(role);

  const plans = rows(q.data, "plans");
  const packages = rows(packagesQuery.data, "packages");
  const layers = rows(layersQuery.data, "layers");

  const packageOptions = packages.map((p) => ({
    value: p.id,
    label: p.name,
  }));

  const layerOptions = layers.map((l) => ({
    value: l.id,
    label: l.name,
  }));

  function getPackageName(id) {
    return (
      packages.find((p) => Number(p.id) === Number(id))?.name ||
      `Package #${id}`
    );
  }

  function getLayerName(id) {
    return (
      layers.find((l) => Number(l.id) === Number(id))?.name ||
      `Layer #${id}`
    );
  }

  // Create or update monthly plan
  async function savePlan(values) {
    try {
      const response = await api.post(E.plans, {
        packageId: Number(values.packageId),
        layerId: Number(values.layerId),
        month: values.month,
        plannedLength: Number(values.plannedLength),
      });

      await q.reload();

      toast.success(
        response.data?.message || "Monthly plan saved successfully"
      );
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  // Upload monthly plans through CSV
  async function uploadCSV(e) {
    e.preventDefault();

    if (busy) return;

    const form = e.currentTarget;
    const body = new FormData(form);

    setBusy(true);

    try {
      const response = await api.post(E.upload, body);

      await q.reload();

      toast.success(
        response.data?.message || "CSV uploaded successfully"
      );

      form.reset();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly Plans"
        description="Manage monthly construction targets for packages and layers."
      />

      {canManage && (
        <>
          {/* Save monthly target */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-5">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                <CalendarDays
                  size={21}
                  className="text-blue-600"
                />
                Save Monthly Target
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Create a new monthly target or update an existing one.
              </p>
            </div>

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
                      label: "Package",
                      options: packageOptions,
                      numeric: true,
                    },
                    {
                      name: "layerId",
                      label: "Construction Layer",
                      options: layerOptions,
                      numeric: true,
                    },
                    {
                      name: "month",
                      type: "month",
                      label: "Month",
                    },
                    {
                      name: "plannedLength",
                      type: "number",
                      label: "Planned Length (metres)",
                      min: 0,
                      step: 1,
                      placeholder: "Enter planned length",
                    },
                  ]}
                  label="Save Monthly Target"
                  onSubmit={savePlan}
                />
              )}
          </section>

          {/* CSV upload */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-5">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
                <Upload
                  size={21}
                  className="text-blue-600"
                />
                Upload CSV
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Upload multiple monthly construction targets using a CSV file.
              </p>
            </div>

            <form
              onSubmit={uploadCSV}
              className="flex flex-wrap items-center gap-4"
            >
              <input
                name="file"
                type="file"
                accept=".csv,text/csv"
                required
                disabled={busy}
                className="block w-full max-w-lg rounded-lg border border-slate-300 p-2 text-sm file:mr-4 file:rounded-md file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:font-medium file:text-blue-700"
              />

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Upload size={17} />

                {busy ? "Uploading..." : "Upload CSV"}
              </button>
            </form>
          </section>
        </>
      )}

      {/* Monthly plans table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <ClipboardList
                size={21}
                className="text-blue-600"
              />
              Monthly Targets
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {plans.length} monthly plan records
            </p>
          </div>

          <button
            type="button"
            onClick={() => q.reload()}
            disabled={q.loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={q.loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        <State query={q} />

        {!q.loading && !q.error && (
          <Table
            items={plans}
            columns={[
              {
                key: "packageId",
                label: "Package",
                render: (p) => (
                  <span className="font-medium text-slate-900">
                    {getPackageName(p.packageId)}
                  </span>
                ),
              },
              {
                key: "layerId",
                label: "Construction Layer",
                render: (p) => (
                  <span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                    {getLayerName(p.layerId)}
                  </span>
                ),
              },
              {
                key: "month",
                label: "Month",
                render: (p) => formatMonth(p.month),
              },
              {
                key: "plannedLength",
                label: "Planned Length",
                render: (p) => (
                  <span className="font-semibold text-slate-800">
                    {formatLength(p.plannedLength)}
                  </span>
                ),
              },
            ]}
          />
        )}
      </section>
    </div>
  );
}