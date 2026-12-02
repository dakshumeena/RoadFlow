import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  History,
  ClipboardList,
  CheckCircle2,
  Circle,
  MapPin,
  User,
  CalendarDays,
  TriangleAlert,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../api/axios";
import { endpoints as E } from "../api/endpoints";
import {
  Form,
  Table,
  State,
  useData,
  rows,
  StatusBadge,
  formatDate,
  formatChainage,
  RiskBadge,
  WaitingApprovalBadge,
  errorText,
  formatLabel,
  EmptyState,
} from "../components/Common";

const finalStatuses = ["APPROVED", "REJECTED", "PARTIALLY_APPROVED"];
const labels = {
  submit: "Submit RFI",
  schedule: "Schedule Inspection",
  inspect: "Complete Inspection",
  approve: "Approve RFI",
  reject: "Reject RFI",
  partial: "Partial Approval",
  resubmit: "Generate Missing Revisions",
};
const button =
  "inline-flex rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700";
function Section({ title, Icon, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="mb-5 flex items-center gap-2 text-lg font-semibold">
        <Icon size={20} className="text-blue-600" />
        {title}
      </h2>
      {children}
    </section>
  );
}
function Item({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-50 p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 break-words font-semibold">{value ?? "—"}</p>
    </div>
  );
}
function PartialApprovalForm({ r, onSubmit }) {
  const [intervals, setIntervals] = useState([
    {
      startChainage: r.startChainage,
      endChainage: r.endChainage,
      status: "APPROVED",
      remarks: "",
    },
  ]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const inputClass = "w-full rounded-lg border border-slate-300 p-2.5 text-sm";

  function update(index, field, value) {
    setIntervals((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    );

    setError("");
  }

  function addInterval() {
    setIntervals((prev) => [
      ...prev,
      {
        startChainage: prev[prev.length - 1].endChainage,
        endChainage: r.endChainage,
        status: "REJECTED",
        remarks: "",
      },
    ]);

    setError("");
  }

  function removeInterval(index) {
    setIntervals((prev) => prev.filter((_, i) => i !== index));

    setError("");
  }

  async function submit(event) {
    event.preventDefault();

    if (busy) return;

    setError("");

    if (
      intervals.some(
        (x) =>
          String(x.startChainage).trim() === "" ||
          String(x.endChainage).trim() === "",
      )
    ) {
      setError("Enter both chainages for every interval.");
      return;
    }

    const decisions = intervals
      .map((x) => ({
        startChainage: Number(x.startChainage),
        endChainage: Number(x.endChainage),
        status: x.status,
        remarks: x.remarks.trim(),
      }))
      .sort((a, b) => a.startChainage - b.startChainage);

    let cursor = Number(r.startChainage);

    for (const x of decisions) {
      if (
        !Number.isInteger(x.startChainage) ||
        !Number.isInteger(x.endChainage) ||
        x.startChainage >= x.endChainage ||
        x.startChainage < Number(r.startChainage) ||
        x.endChainage > Number(r.endChainage)
      ) {
        setError(
          "Every interval must have valid integer chainages within the RFI range.",
        );
        return;
      }

      if (x.startChainage > cursor) {
        setError(`Missing interval: ${cursor} to ${x.startChainage}`);
        return;
      }

      if (x.startChainage < cursor) {
        setError("Intervals must not overlap.");
        return;
      }

      if (x.status === "REJECTED" && !x.remarks) {
        setError("Remarks are required for rejected intervals.");
        return;
      }

      cursor = x.endChainage;
    }

    if (cursor !== Number(r.endChainage)) {
      setError(`Missing interval: ${cursor} to ${r.endChainage}`);
      return;
    }

    const hasApproved = decisions.some((x) => x.status === "APPROVED");

    const hasRejected = decisions.some((x) => x.status === "REJECTED");

    if (!hasApproved || !hasRejected) {
      setError(
        "Partial approval requires at least one approved and one rejected interval.",
      );
      return;
    }

    try {
      setBusy(true);

      await onSubmit({ decisions });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Partial approval failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-600">
        Cover the complete chainage range from {r.startChainage} to{" "}
        {r.endChainage} without gaps or overlaps.
      </p>

      {intervals.map((item, index) => (
        <div
          key={index}
          className="space-y-4 rounded-xl border border-slate-200 p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Interval {index + 1}</h3>

            {intervals.length > 1 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => removeInterval(index)}
                className="text-sm font-medium text-red-600"
              >
                Remove
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Start Chainage
              </label>

              <input
                type="number"
                step="1"
                required
                disabled={busy}
                min={r.startChainage}
                max={r.endChainage - 1}
                value={item.startChainage}
                onChange={(e) => update(index, "startChainage", e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                End Chainage
              </label>

              <input
                type="number"
                step="1"
                required
                disabled={busy}
                min={r.startChainage + 1}
                max={r.endChainage}
                value={item.endChainage}
                onChange={(e) => update(index, "endChainage", e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Decision</label>

            <select
              value={item.status}
              disabled={busy}
              onChange={(e) => update(index, "status", e.target.value)}
              className={inputClass}
            >
              <option value="APPROVED">Approved</option>

              <option value="REJECTED">Rejected</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Remarks
              {item.status === "REJECTED" ? " *" : ""}
            </label>

            <textarea
              rows={3}
              disabled={busy}
              required={item.status === "REJECTED"}
              value={item.remarks}
              onChange={(e) => update(index, "remarks", e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      ))}

      <button
        type="button"
        disabled={busy}
        onClick={addInterval}
        className="rounded-lg border border-blue-600 px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
      >
        + Add Interval
      </button>

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {error}
        </div>
      )}

      <div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "Saving..." : "Confirm Partial Approval"}
        </button>
      </div>
    </form>
  );
}
function RevokeApprovalDialog({ approval, onCancel, onConfirm }) {
  const dialog = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="revoke-approval-title"
      aria-describedby="revoke-approval-description"
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <h2 id="revoke-approval-title" className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <TriangleAlert size={20} className="text-red-700" aria-hidden="true" />
        Revoke approval?
      </h2>
      <p id="revoke-approval-description" className="mb-4 mt-2 text-sm text-slate-600">
        This removes {formatChainage(approval.startChainage)}–{formatChainage(approval.endChainage)} from approved progress and can flag overlapping upper-layer RFIs as at risk.
      </p>
      <form onSubmit={async (event) => {
        event.preventDefault();
        const reason = new FormData(event.currentTarget).get("reason").trim();
        if (!reason) {
          setError("Enter a reason for revoking this approval.");
          return;
        }
        setError("");
        setPending(true);
        try {
          await onConfirm(reason);
        } catch (failure) {
          setError(errorText(failure));
          setPending(false);
        }
      }}>
        <label htmlFor="revocation-reason" className="text-sm font-semibold text-slate-800">Reason</label>
        <textarea
          id="revocation-reason"
          name="reason"
          rows={3}
          maxLength={2000}
          required
          autoFocus
          disabled={pending}
          placeholder="For example, the compaction test failed."
          className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
        />
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={pending} onClick={onCancel} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">
            Cancel
          </button>
          <button type="submit" disabled={pending} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">
            {pending ? "Revoking…" : "Revoke approval"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function RfiDetails() {
  const { id } = useParams();
  return <Details key={id} id={id} />;
}
function Details({ id }) {
  const user = useSelector((s) => s.auth.user);
  const detail = useData(`${E.rfis}/${id}`);
  const approvalsQuery = useData(E.approvals(id));
  const revisionsQuery = useData(E.revisions(id));
  const allQuery = useData(E.rfis);
  const [action, setAction] = useState("");
  const [revoking, setRevoking] = useState(null);
  const r = detail.data?.rfi;
  const children = rows(revisionsQuery.data, "revisions");
  const all = rows(allQuery.data, "rfis");
  const approvals = rows(approvalsQuery.data, "approvals");
  const reload = () =>
    Promise.all([
      detail.reload(),
      approvalsQuery.reload(),
      revisionsQuery.reload(),
      allQuery.reload(),
    ]);
  const back = (
    <Link
      to="/rfis"
      className="inline-flex items-center gap-2 text-sm text-slate-500"
    >
      <ArrowLeft size={18} />
      Back to RFIs
    </Link>
  );
  if (detail.loading || detail.error || !r)
    return (
      <div>
        {back}
        <State query={detail} />
        {!detail.loading && !detail.error && !r && (
          <EmptyState message="RFI not found." />
        )}
      </div>
    );
  const records = new Map(
    [...all, ...children, r].map((x) => [String(x.id), x]),
  );
  const related = new Set([String(r.id)]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const x of records.values()) {
      const k = String(x.id),
        p = String(x.parentRfiId);
      if (x.parentRfiId != null && (related.has(k) || related.has(p))) {
        for (const v of [k, p])
          if (!related.has(v)) {
            related.add(v);
            changed = true;
          }
      }
    }
  }
  const history = [...records.values()]
    .filter((x) => related.has(String(x.id)))
    .sort((a, b) => a.revision - b.revision || a.id - b.id);
  const directChildren = [...records.values()].filter(
    (x) => String(x.parentRfiId) === String(r.id),
  );
  const descendants = new Set([String(r.id)]);
  changed = true;
  while (changed) {
    changed = false;
    for (const x of history) {
      if (
        descendants.has(String(x.parentRfiId)) &&
        !descendants.has(String(x.id))
      ) {
        descendants.add(String(x.id));
        changed = true;
      }
    }
  }
  const leaves = history.filter(
    (x) =>
      descendants.has(String(x.id)) &&
      String(x.id) !== String(r.id) &&
      !history.some((y) => String(y.parentRfiId) === String(x.id)),
  );
  const eligible = ["REJECTED", "PARTIALLY_APPROVED"].includes(r.status);
  const ready =
    !revisionsQuery.loading &&
    !revisionsQuery.error &&
    !allQuery.loading &&
    !allQuery.error;
  let actions = [];
  if (
    user?.role === "CONTRACTOR" &&
    String(user.id) === String(r.contractorId)
  ) {
    if (r.status === "DRAFT") actions = ["submit"];
    else if (eligible && ready && !directChildren.length)
      actions = ["resubmit"];
  }
  if (user?.role === "ENGINEER") {
    if (r.status === "SUBMITTED") actions = ["schedule"];
    if (String(user.id) === String(r.engineerId)) {
      if (r.status === "SCHEDULED") actions = ["inspect"];
      if (r.status === "INSPECTED") actions = ["approve", "reject", "partial"];
    }
  }
  const remarks = {
    name: "remarks",
    label: "Remarks",
    type: "textarea",
    fullWidth: true,
    optional: action === "approve",
  };
  const fields =
    action === "schedule"
      ? [
          {
            name: "scheduledAt",
            type: "datetime-local",
            label: "Inspection date and time (IST)",
          },
        ]
      : action === "partial"
        ? [
            {
              name: "splitChainage",
              type: "number",
              step: 1,
              min: r.startChainage + 1,
              max: r.endChainage - 1,
              label: "Approved stretch end chainage",
            },
            remarks,
          ]
        : ["approve", "reject"].includes(action)
          ? [remarks]
          : [];
  async function handle(values) {
    if (!actions.includes(action)) {
      throw new Error("Action is no longer available");
    }

    let url;
    let body = {};

    if (action === "submit") {
      url = E.submit(id);
    }

    if (action === "inspect") {
      url = E.inspect(id);
    }

    if (action === "schedule") {
      url = E.schedule(id);

      body = {
        scheduledAt: new Date(`${values.scheduledAt}+05:30`).toISOString(),
      };
    }

    if (action === "resubmit") {
      url = E.resubmit(id);
    }

    if (["approve", "reject", "partial"].includes(action)) {
      url = E.approve(id);

      if (action === "partial") {
        body = {
          decisions: values.decisions,
        };
      } else {
        body = {
          decisions: [
            {
              startChainage: r.startChainage,
              endChainage: r.endChainage,
              status: action === "approve" ? "APPROVED" : "REJECTED",
              remarks: values.remarks || "",
            },
          ],
        };
      }
    }

    if (!url) return;

    const { data } = await api.post(url, body);

    if (action === "resubmit" && data.count === 0) {
      toast(data.message || "Revision drafts already exist");
    } else {
      toast.success(data.message || "Saved successfully");
    }

    setAction("");

    await reload();
  }
  const length = r.endChainage - r.startChainage;
  const approved = approvals
    .filter((a) => a.status === "APPROVED" && !a.revocation)
    .reduce((s, a) => s + a.endChainage - a.startChainage, 0);
  const rejected = approvals
    .filter((a) => a.status === "REJECTED")
    .reduce((s, a) => s + a.endChainage - a.startChainage, 0);
  const revoked = approvals
    .filter((a) => a.revocation)
    .reduce((s, a) => s + a.endChainage - a.startChainage, 0);
  const decided = finalStatuses.includes(r.status);
  const timeline = [
    ["Draft created", r.createdAt, true],
    ["RFI submitted", r.submittedAt, r.status !== "DRAFT"],
    [
      "Inspection appointment",
      r.scheduledAt,
      ["SCHEDULED", "INSPECTED", ...finalStatuses].includes(r.status),
    ],
    [
      "Inspection completed",
      r.inspectedAt,
      r.status === "INSPECTED" || decided,
    ],
    ["Approval decision", approvals[0]?.createdAt, decided],
  ];
  return (
    <div className="space-y-6">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold">{r.rfiNumber}</h1>
            <StatusBadge status={r.status} />
            {r.atRisk && <RiskBadge />}
            {r.missingPreviousLayer && <WaitingApprovalBadge />}
          </div>
          <p className="mt-2 text-sm text-slate-500">
            Request for Inspection · Revision {r.revision}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <button
              key={a}
              className={`inline-flex rounded-lg px-4 py-2.5
    text-sm font-semibold text-white
    ${
      a === "approve"
        ? "bg-green-600 hover:bg-green-700"
        : a === "reject"
          ? "bg-red-600 hover:bg-red-700"
          : "bg-blue-600 hover:bg-blue-700"
    }`}
              onClick={() => setAction(a)}
            >
              {labels[a]}
            </button>
          ))}
        </div>
      </div>
      {r.missingPreviousLayer && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
          This draft can be saved. To submit it, get {r.missingPreviousLayer.name} approved across{" "}
          {r.missingPreviousLayer.ranges.map(({ startChainage, endChainage }) =>
            `${formatChainage(startChainage)}–${formatChainage(endChainage)}`).join(", ")}.
        </p>
      )}
      {eligible && <State query={revisionsQuery} />}
      {directChildren.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Historical Revision</h2>
          <p className="my-2 text-sm text-slate-600">
            Revision records already exist. Continue with the relevant revision
            below instead of resubmitting this RFI.
          </p>
          <div className="flex flex-wrap gap-3">
            {(leaves.length ? leaves : directChildren).map((x) => (
              <Link
                key={x.id}
                to={`/rfis/${x.id}`}
                className="flex items-center gap-2 rounded-lg border p-3 text-blue-600"
              >
                {x.rfiNumber} <StatusBadge status={x.status} />
                {x.status === "DRAFT" ? "Open draft" : "View revision"}
              </Link>
            ))}
          </div>
        </section>
      )}
      {action && actions.includes(action) && (
        <Section title={labels[action]} Icon={ClipboardList}>
          <p className="mb-4 text-sm text-slate-600">
            {action === "resubmit"
              ? "Generate missing revision drafts. Drafts must be submitted separately."
              : `Confirm ${labels[action].toLowerCase()}.`}
          </p>
          {action === "partial" ? (
            <PartialApprovalForm key={r.id} r={r} onSubmit={handle} />
          ) : (
            <Form
              key={action}
              fields={fields}
              label={`Confirm ${labels[action]}`}
              onSubmit={handle}
            />
          )}
          <button
            className="mt-3 text-sm text-slate-500"
            onClick={() => setAction("")}
          >
            Cancel
          </button>
        </Section>
      )}
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Section title="Inspection Overview" Icon={ClipboardList}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Item label="RFI ID" value={r.id} />

              <Item
                label="Parent RFI ID"
                value={r.parentRfiId ?? "Original RFI"}
              />
              <Item label="Road Package" value={r.Package?.name} />
              <Item label="Package Code" value={r.Package?.code} />
              <Item label="Construction Layer" value={r.Layer?.name} />
              <Item label="RFI Number" value={r.rfiNumber} />
              <Item label="Revision" value={r.revision} />
              <Item label="Created At" value={formatDate(r.createdAt)} />
              <Item label="Last Updated" value={formatDate(r.updatedAt)} />
            </div>
            <div className="mt-4">
              <Item
                label="Contractor Remarks"
                value={r.remarks || "No remarks provided."}
              />
            </div>
          </Section>
          <Section title="Chainage Details" Icon={MapPin}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Item
                label="Start Chainage"
                value={formatChainage(r.startChainage)}
              />
              <Item
                label="End Chainage"
                value={formatChainage(r.endChainage)}
              />
              <Item label="Total Length" value={`${length} metres`} />
            </div>
            <State query={approvalsQuery} />
            {!approvalsQuery.loading && !approvalsQuery.error && (
              <>
                <div className="relative mt-5 h-5 overflow-hidden rounded-full bg-slate-200">
                  {length > 0 &&
                    approvals.map((a, i) => (
                      <div
                        key={a.id ?? i}
                        title={`${a.revocation ? "REVOKED" : a.status}: ${formatChainage(a.startChainage)} – ${formatChainage(a.endChainage)}`}
                        className={`absolute h-full ${a.revocation ? "bg-slate-600" : a.status === "APPROVED" ? "bg-emerald-500" : "bg-red-500"}`}
                        style={{
                          left: `${((a.startChainage - r.startChainage) / length) * 100}%`,
                          width: `${((a.endChainage - a.startChainage) / length) * 100}%`,
                        }}
                      />
                    ))}
                </div>
                <p className="mt-3 text-sm text-slate-600">
                  Approved: {approved} m · Rejected: {rejected} m
                  {revoked > 0 && ` · Revoked: ${revoked} m`}
                  {" · Unrecorded: "}{Math.max(0, length - approved - rejected - revoked)} m
                </p>
              </>
            )}
          </Section>
          <Section title="Approval Decisions" Icon={CheckCircle2}>
            <State query={approvalsQuery} />
            {!approvalsQuery.loading && !approvalsQuery.error && (
              <Table
                items={approvals}
                columns={[
                  {
                    key: "startChainage",
                    label: "Start",
                    render: (a) => formatChainage(a.startChainage),
                  },
                  {
                    key: "endChainage",
                    label: "End",
                    render: (a) => formatChainage(a.endChainage),
                  },
                  { key: "status", render: (a) => a.revocation ? "REVOKED" : a.status },
                  "remarks",
                  { key: "revocation", label: "Revocation reason", render: (a) => a.revocation?.reason || "—" },
                ]}
                actions={user?.role === "ENGINEER" ? (a) =>
                  a.status === "APPROVED" && !a.revocation && (
                    <button type="button" onClick={() => setRevoking(a)} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-100">
                      <TriangleAlert size={15} aria-hidden="true" />
                      Revoke approval
                    </button>
                  ) : undefined}
              />
            )}
            {revoking && (
                <RevokeApprovalDialog
                  key={revoking.id}
                  approval={revoking}
                  onCancel={() => setRevoking(null)}
                  onConfirm={async (reason) => {
                    await api.post(`${E.approvals(id)}/${revoking.id}/revoke`, { reason });
                    setRevoking(null);
                    toast.success("Approval revoked");
                    await reload();
                  }}
                />
            )}
          </Section>
          <Section title="Revision History" Icon={History}>
            <State query={allQuery} />
            <State query={revisionsQuery} />
            <div className="space-y-3">
              {history.map((x) => (
                <Link
                  key={x.id}
                  to={`/rfis/${x.id}`}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${String(x.id) === String(id) ? "border-blue-200 bg-blue-50" : "border-slate-200"}`}
                >
                  <div>
                    <p className="font-semibold text-blue-600">{x.rfiNumber}</p>
                    <p className="text-xs text-slate-500">
                      Revision {x.revision} · {formatChainage(x.startChainage)}{" "}
                      – {formatChainage(x.endChainage)}
                    </p>
                    {String(x.id) === String(id) && (
                      <p className="text-xs text-blue-600">Currently viewing</p>
                    )}
                  </div>
                  <StatusBadge status={x.status} />
                </Link>
              ))}
            </div>
            {["ENGINEER", "MANAGER"].includes(user?.role) && (
              <p className="mt-3 text-xs text-slate-500">
                Unsubmitted drafts are hidden by your access permissions.
              </p>
            )}
          </Section>
        </div>
        <div className="space-y-6">
          <Section title="Assigned Personnel" Icon={User}>
            <div className="space-y-3">
              <Item label="Contractor" value={r.contractor?.name} />
              <Item
                label="Inspection Engineer"
                value={r.engineer?.name || "Not assigned"}
              />
            </div>
          </Section>
          <Section title="Inspection Schedule" Icon={CalendarDays}>
            <Item
              label="Scheduled Date and Time"
              value={
                r.scheduledAt ? formatDate(r.scheduledAt) : "Not scheduled"
              }
            />
          </Section>
          <Section title="Inspection Timeline" Icon={History}>
            {timeline.map(([title, date, complete]) => (
              <div key={title} className="mb-5 flex gap-3">
                {complete ? (
                  <CheckCircle2 className="text-emerald-600" size={22} />
                ) : (
                  <Circle className="text-slate-300" size={22} />
                )}
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="text-xs text-slate-500">
                    {date
                      ? formatDate(date)
                      : complete
                        ? "Completed — time unavailable"
                        : "Pending"}
                  </p>
                </div>
              </div>
            ))}
          </Section>
        </div>
      </div>
    </div>
  );
}
