import { useState } from "react";
import {
  Form,
  Table,
  State,
  useData,
  rows,
  mutate,
} from "../components/Common";
import { endpoints as E } from "../api/endpoints";
const n = (name) => ({ name, type: "number" }),
  t = (name) => ({ name }),
  d = (name) => ({ name, type: "date" });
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
    cols: ["id", "name", "email", "role", "isActive"],
  },
  packages: {
    url: E.packages,
    fields: [
      t("name"),
      t("code"),
      n("startChainage"),
      n("endChainage"),
      d("startDate"),
      d("endDate"),
    ],
    cols: [
      "id",
      "name",
      "code",
      "startChainage",
      "endChainage",
      "startDate",
      "endDate",
    ],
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
    [member, setMember] = useState(null);
  const fields = edit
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
      <h1 className="capitalize">{kind}</h1>
      {editable && (
        <section className="panel mb-4">
          <h2>
            {edit && kind === "layers" ? `Curing time for ${edit.name}` : `${edit ? "Edit" : "Create"} ${kind}`}
          </h2>
          <Form
            key={edit?.id ?? "new"}
            fields={fields}
            initial={edit || (kind === "layers" ? { curingHours: 0 } : {})}
            onSubmit={async (v) => {
              await mutate(
                edit ? "patch" : "post",
                edit
                  ? `${c.url}/${edit.id}${kind === "layers" ? "/curing-time" : ""}`
                  : c.url,
                v,
                q.reload,
              );
              setEdit(null);
            }}
          />
          {edit && <button onClick={() => setEdit(null)}>Cancel edit</button>}
        </section>
      )}
      <section className="panel">
        <State query={q} />
        <Table
          items={rows(q.data, kind)}
          columns={c.cols}
          actions={
            editable
              ? (r) => (
                  <div className="flex items-center gap-3">
  <button
    className="text-blue-600 font-medium"
    onClick={() => setEdit(r)}
  >
    {kind === "layers" ? "Edit curing time" : "Edit"}
  </button>

  {kind === "users" && (
    <button
      className={`px-3 py-1 rounded-md text-sm font-medium ${
        r.isActive
          ? "bg-red-100 text-red-700 hover:bg-red-200"
          : "bg-green-100 text-green-700 hover:bg-green-200"
      }`}
      onClick={() => changeUserStatus(r)}
    >
      {r.isActive ? "Disable" : "Enable"}
    </button>
  )}

  {kind === "packages" && (
    <button onClick={() => setMember(r)}>
      Members
    </button>
  )}
</div>
                )
              : null
          }
        />
      </section>
      {member && <Members pkg={member} close={() => setMember(null)} />}
    </>
  );
}
function Members({ pkg, close }) {
  const q = useData(E.members(pkg.id));

  const removeMember = async (member) => {
    const confirmed = window.confirm(
      `Are you sure you want to remove ${member.name} from ${pkg.name}?`
    );

    if (!confirmed) return;

    await mutate(
      "delete",
      `${E.members(pkg.id)}/${member.id}`,
      undefined,
      q.reload
    );
  };

  return (
    <section className="panel mt-4">
      <h2>Members — {pkg.name}</h2>

      <button onClick={close}>Close</button>

      <Form
        fields={[n("userId")]}
        label="Add member"
        onSubmit={(v) =>
          mutate("post", E.members(pkg.id), v, q.reload)
        }
      />

      <State query={q} />

      <Table
        items={rows(q.data, "members")}
        columns={["id", "name", "email", "role"]}
        actions={(member) => (
          <button
            className="px-3 py-1 rounded-md text-sm font-medium
                       bg-red-100 text-red-700 hover:bg-red-200"
            onClick={() => removeMember(member)}
          >
            Remove
          </button>
        )}
      />
    </section>
  );
}
