import { useState } from "react";
import {
  Form,
  Notice,
  errorText,
  PageHeader,
  Table,
  State,
  useData,
  rows,
  mutate,
} from "../components/Common";
import FormDialog from "../components/FormDialog";
import { Plus } from "lucide-react";
import { endpoints as E } from "../api/endpoints";
const n = (name) => ({ name, type: "number" }),
  t = (name) => ({ name });
const curingHoursField = {
  ...n("curingHours"),
  label: "Curing time (hours)",
  min: 0,
  max: 2147483647,
  step: 1,
};
const configs = {
  users: {
    url: E.users,
    fields: [
      t("name"),
      { name: "email", type: "email" },
      { name: "password", type: "password", minLength: 8, autoComplete: "new-password" },
      { name: "confirmPassword", label: "Confirm password", type: "password", minLength: 8, autoComplete: "new-password" },
      { name: "role", options: ["ADMIN", "CONTRACTOR", "ENGINEER", "MANAGER"] },
    ],
    cols: ["id", "name", "email", "role", { key: "isActive", label: "Status", render: (user) => user.isActive ? "Active" : "Disabled" }],
  },
  layers: {
    url: E.layers,
    fields: [t("name"), { ...n("sequence"), min: 1, step: 1, label: "Construction sequence" }, curingHoursField],
    cols: ["sequence", "name", "curingHours", { key: "id", label: "Record ID" }],
  },
};
export default function Management({ kind, editable }) {
  const c = configs[kind],
    q = useData(c.url),
    [edit, setEdit] = useState(null),
    [busy, setBusy] = useState(false);
  const singular = kind === "users" ? "user" : "layer";
  const [confirmation, setConfirmation] = useState(null);
  const [actionError, setActionError] = useState("");
  const fields = c.fields.map(field => edit?.id && field.type === "password"
    ? { ...field, optional: true, label: field.name === "password" ? "New password" : "Confirm new password" }
    : field);
  function confirm(record, removing = false) {
    setActionError("");
    setConfirmation({ record, removing });
  }
  async function performAction() {
    setBusy(true);
    setActionError("");
    try {
      const { record, removing } = confirmation;
      await mutate(removing ? "delete" : "patch",
        `${c.url}/${record.id}${removing ? "" : "/status"}`,
        removing ? undefined : { isActive: !record.isActive }, q.reload);
      setConfirmation(null);
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader title={kind === "users" ? "Users" : "Layers"}>
        {editable && <button className="btn" onClick={() => setEdit({})}><Plus size={16} /> Create {singular}</button>}
      </PageHeader>
      {editable && edit && (
        <FormDialog title={edit.id ? `Edit ${singular}` : `Create ${singular}`}
          close={() => setEdit(null)} busy={busy}>
          <div className="p-5 sm:p-6">
          {kind === "users" && edit.id && <p className="mb-4 text-sm text-stone-600">To reset the password, enter the new password twice. Leave both fields empty to keep the current password.</p>}
          <Form
            key={edit?.id ?? "new"}
            fields={fields}
            onCancel={() => setEdit(null)}
            label={edit.id ? "Save changes" : `Create ${singular}`}
            initial={edit.id ? edit : (kind === "layers" ? { curingHours: 0 } : {})}
            onSubmit={async (v) => {
              if (kind === "users") {
                if (v.password !== v.confirmPassword) throw new Error("Passwords do not match.");
                if (v.password && v.password.length < 8) throw new Error("Use at least 8 characters for the password.");
              }
              setBusy(true);
              try {
                await mutate(
                edit.id ? "patch" : "post",
                edit.id
                  ? `${c.url}/${edit.id}`
                  : c.url,
                v,
                q.reload,
              );
                setEdit(null);
              } finally {
                setBusy(false);
              }
            }}
          />
          </div>
        </FormDialog>
      )}
      {confirmation && <FormDialog title={confirmation.removing ? `Remove ${confirmation.record.name}?` : `${confirmation.record.isActive ? "Disable" : "Enable"} ${confirmation.record.name}?`}
        close={() => setConfirmation(null)} busy={busy}>
        <div className="space-y-4 p-5">
          <p className="text-sm text-stone-600">{confirmation.removing
            ? "This permanently removes the record. Records needed by project history cannot be removed."
            : confirmation.record.isActive ? "This user will lose access to RoadFlow." : "This user will be able to sign in again."}</p>
          {actionError && <Notice tone="danger" title="Action could not be completed">{actionError}</Notice>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
            <button type="button" className={confirmation.removing ? "btn-danger" : "btn"} disabled={busy} onClick={performAction}>{busy ? "Saving..." : "Confirm"}</button>
          </div>
        </div>
      </FormDialog>}
      {kind === "layers" && <p className="mb-4 text-xs text-stone-600">Construction sequence controls layer order. Record IDs are permanent references and may contain gaps.</p>}
      <section className="min-w-0 overflow-hidden rounded-xl border border-stone-200 bg-white">
        <State query={q} />
        {!q.error && (!q.loading || q.data) && <Table
          items={rows(q.data, kind)}
          columns={c.cols}
          actions={
            editable
              ? (r) => (
                  <div className="flex items-center gap-3">
  <button
    type="button" className="btn-secondary"
    onClick={() => setEdit(r)}
  >
    Edit
  </button>

  {kind === "users" && (
    <button
      type="button" className={r.isActive ? "btn-danger-soft" : "btn-secondary"}
      onClick={() => confirm(r)}
    >
      {r.isActive ? "Disable" : "Enable"}
    </button>
  )}

<button type="button" className="btn-danger-soft" onClick={() => confirm(r, true)}>{kind === "users" ? "Remove" : "Delete"}</button>
</div>
                )
              : null
          }
        />}
      </section>
    </>
  );
}
