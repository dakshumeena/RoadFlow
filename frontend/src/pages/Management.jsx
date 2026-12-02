import { useState } from "react";
import {
  Form,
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
      { name: "password", type: "password" },
      { name: "role", options: ["ADMIN", "CONTRACTOR", "ENGINEER", "MANAGER"] },
    ],
    cols: ["id", "name", "email", "role", { key: "isActive", label: "Status", render: (user) => user.isActive ? "Active" : "Disabled" }],
  },
  layers: {
    url: E.layers,
    fields: [t("name"), n("sequence"), curingHoursField],
    cols: ["id", "name", "sequence", "curingHours"],
  },
};
export default function Management({ kind, editable }) {
  const c = configs[kind],
    q = useData(c.url),
    [edit, setEdit] = useState(null),
    [busy, setBusy] = useState(false);
  const singular = kind === "users" ? "user" : "layer";
  const fields = edit?.id
    ? kind === "layers"
      ? [curingHoursField]
      : c.fields.filter((f) => f.name !== "password")
    : c.fields;

    const changeUserStatus = async (user) => {
  const isActive = !user.isActive;

  const confirmed = window.confirm(
    `Are you sure you want to ${
      isActive ? "enable" : "disable"
    } ${user.name}?`
  );

  if (!confirmed) return;

  await mutate(
    "patch",
    `${E.users}/${user.id}/status`,
    { isActive },
    q.reload
  );
};
  return (
    <>
      <PageHeader title={kind === "users" ? "Users" : "Layers"}>
        {editable && <button className="btn" onClick={() => setEdit({})}><Plus size={16} /> Create {singular}</button>}
      </PageHeader>
      {editable && edit && (
        <FormDialog title={edit.id ? (kind === "layers" ? `Curing time for ${edit.name}` : "Edit user") : `Create ${singular}`}
          close={() => setEdit(null)} busy={busy}>
          <div className="p-5 sm:p-6">
          <Form
            key={edit?.id ?? "new"}
            fields={fields}
            onCancel={() => setEdit(null)}
            label={edit.id ? "Save changes" : `Create ${singular}`}
            initial={edit.id ? edit : (kind === "layers" ? { curingHours: 0 } : {})}
            onSubmit={async (v) => {
              setBusy(true);
              try {
                await mutate(
                edit.id ? "patch" : "post",
                edit.id
                  ? `${c.url}/${edit.id}${kind === "layers" ? "/curing-time" : ""}`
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
    {kind === "layers" ? "Edit curing time" : "Edit"}
  </button>

  {kind === "users" && (
    <button
      type="button" className={r.isActive ? "btn-danger-soft" : "btn-secondary"}
      onClick={() => changeUserStatus(r)}
    >
      {r.isActive ? "Disable" : "Enable"}
    </button>
  )}

</div>
                )
              : null
          }
        />}
      </section>
    </>
  );
}
