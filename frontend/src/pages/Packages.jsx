import { useState } from "react";
import { CalendarDays, Folder, Pencil, Plus, Route, Users } from "lucide-react";
import FormDialog from "../components/FormDialog";
import { endpoints as E } from "../api/endpoints";
import {
  EmptyState, Notice, PageHeader, State, errorText, formatChainage,
  formatLabel, mutate, rows, useData,
} from "../components/Common";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export default function Packages({ editable }) {
  const query = useData(E.packages);
  const packages = rows(query.data, "packages");
  const [action, setAction] = useState(null);
  const close = () => setAction(null);

  return (
    <>
      <PageHeader title="Packages">
        {editable && <button type="button" className="btn" onClick={() => setAction({ type: "create" })}>
          <Plus size={16} /> Create package
        </button>}
      </PageHeader>
      <section aria-label="Package directory" className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <State query={query} />
        {packages.length > 0 ? (
          <ul className="divide-y divide-stone-200">
            {packages.map((pkg) => (
              <li key={pkg.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-4 py-5 sm:px-6">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="hidden size-10 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-600 sm:flex">
                    <Folder size={19} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <h2 className="m-0 break-words [overflow-wrap:anywhere]">{pkg.name}</h2>
                      <span className="break-all text-xs font-medium text-stone-500">{pkg.code} · ID {pkg.id}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-stone-600">
                      <span className="inline-flex items-center gap-1.5"><Route size={14} aria-label="Chainage" />{formatChainage(pkg.startChainage)} – {formatChainage(pkg.endChainage)}</span>
                      <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} aria-label="Schedule" />{dateFormat.format(new Date(pkg.startDate))} – {dateFormat.format(new Date(pkg.endDate))}</span>
                    </div>
                  </div>
                </div>
                {editable && <div className="flex w-full items-center gap-2 sm:w-auto">
                  <button type="button" className="btn-secondary" aria-label={`Members of ${pkg.name}`} onClick={() => setAction({ type: "members", pkg })}><Users size={15} /> Members</button>
                  <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 font-medium text-stone-600 hover:bg-stone-100" aria-label={`Edit ${pkg.name}`} onClick={() => setAction({ type: "edit", pkg })}><Pencil size={14} /> Edit</button>
                </div>}
              </li>
            ))}
          </ul>
        ) : !query.loading && !query.error && <EmptyState message="No packages yet." />}
      </section>
      {editable && action && (action.type === "members"
        ? <PackageMembers pkg={action.pkg} close={close} />
        : <PackageEditor pkg={action.pkg} close={close} reload={query.reload} />)}
    </>
  );
}

function PackageEditor({ pkg, close, reload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [start, setStart] = useState(pkg?.startChainage ?? "");
  const [date, setDate] = useState(pkg?.startDate?.slice(0, 10) ?? "");
  const groups = [
    ["Package details", [
      { name: "name", label: "Package name", placeholder: "e.g. North bypass" },
      { name: "code", label: "Package code", placeholder: "e.g. PKG-01" },
    ]],
    ["Chainage", [
      { name: "startChainage", label: "From (m)", type: "number", min: 0, step: 1, onChange: (e) => setStart(e.target.value) },
      { name: "endChainage", label: "To (m)", type: "number", min: Number(start) + 1, step: 1 },
    ]],
    ["Schedule", [
      { name: "startDate", label: "Start date", type: "date", onChange: (e) => setDate(e.target.value) },
      { name: "endDate", label: "End date", type: "date", min: date || undefined },
    ]],
  ];

  async function save(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.startChainage = Number(data.startChainage);
    data.endChainage = Number(data.endChainage);
    setBusy(true);
    setError("");
    try {
      await mutate(pkg ? "patch" : "post", pkg ? `${E.packages}/${pkg.id}` : E.packages, data, reload);
      close();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog title={pkg ? "Edit package" : "Create package"} close={close} busy={busy}>
      <form onSubmit={save}>
        <div className="space-y-5 px-5 py-5 sm:px-6">
          {groups.map(([title, fields]) => (
            <fieldset key={title} disabled={busy}>
              <legend className="mb-2 text-sm font-semibold text-stone-950">{title}</legend>
              <div className="grid gap-3 min-[420px]:grid-cols-2">
                {fields.map(({ label, name, type = "text", ...props }) => (
                  <label key={name} className="min-w-0 text-xs font-medium text-stone-600">{label}
                    <input name={name} type={type} className="mt-1.5 min-h-10" required
                      defaultValue={type === "date" ? pkg?.[name]?.slice(0, 10) : pkg?.[name]} {...props} />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          {error && <Notice tone="danger" title="Couldn’t save package">{error}</Notice>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-stone-200 px-5 py-4 sm:px-6">
          <button type="button" className="btn-secondary" disabled={busy} onClick={close}>Cancel</button>
          <button className="btn" disabled={busy}>{busy ? "Saving…" : pkg ? "Save changes" : "Create package"}</button>
        </footer>
      </form>
    </FormDialog>
  );
}

function PackageMembers({ pkg, close }) {
  const roster = useData(E.members(pkg.id));
  const directory = useData(E.users);
  const members = rows(roster.data, "members");
  const assigned = new Set(members.map((user) => user.id));
  const available = rows(directory.data, "users")
    .filter((user) => user.isActive && ["CONTRACTOR", "ENGINEER", "MANAGER"].includes(user.role) && !assigned.has(user.id))
    .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = !roster.loading && !directory.loading && !roster.error && !directory.error;

  async function update(member) {
    if (member && !window.confirm(`Remove ${member.name} from ${pkg.name}?`)) return;
    setBusy(true);
    setError("");
    try {
      const url = E.members(pkg.id);
      if (member) await mutate("delete", `${url}/${member.id}`, undefined, roster.reload);
      else {
        await mutate("post", url, { userId: Number(selected) }, roster.reload);
        setSelected("");
      }
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog title="Package members" subtitle={`${pkg.name} · ${pkg.code}`} close={close} busy={busy}>
      <div className="space-y-5 px-5 py-5 sm:px-6">
        <form onSubmit={(event) => { event.preventDefault(); update(); }}>
          <label htmlFor="package-person" className="font-semibold">Assign a member</label>
          <div className="mt-2 flex flex-col gap-2 min-[420px]:flex-row">
            <select id="package-person" className="min-w-0 flex-1" required disabled={!ready || busy || !available.length}
              value={selected} onChange={(e) => setSelected(e.target.value)}>
              <option value="">{!ready ? "Select a person" : available.length ? "Choose a person…" : "No eligible people available"}</option>
              {available.map((user) => <option key={user.id} value={user.id}>{user.name} · {formatLabel(user.role)} (ID {user.id})</option>)}
            </select>
            <button className="btn shrink-0" disabled={!ready || busy || !selected}><Plus size={15} /> Add member</button>
          </div>
        </form>
        {(directory.error || (directory.loading && !roster.loading)) && <State query={directory} />}
        {error && <Notice tone="danger" title="Couldn’t update members">{error}</Notice>}
        <section className="border-t border-stone-200 pt-4">
          <h3 className="mb-2 font-semibold">Assigned members{roster.data && <span className="ml-2 font-normal text-stone-500">{members.length}</span>}</h3>
          <State query={roster} />
          {!roster.loading && !roster.error && (members.length ? (
            <ul className="divide-y divide-stone-100">
              {members.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{member.name}</p>
                    <p className="mt-0.5 break-words text-xs text-stone-600">{formatLabel(member.role)} (ID {member.id}) · {member.email}</p>
                  </div>
                  <button type="button" className="rounded-md px-2 py-2 text-xs font-medium text-red-700 hover:bg-red-50" disabled={busy}
                    aria-label={`Remove ${member.name}`} onClick={() => update(member)}>Remove</button>
                </li>
              ))}
            </ul>
          ) : <p className="py-2 text-sm text-stone-500">No members assigned yet.</p>)}
        </section>
      </div>
    </FormDialog>
  );
}
