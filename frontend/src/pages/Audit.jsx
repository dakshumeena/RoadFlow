import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader, Pagination, useData, State, Table, rows, formatLabel, formatDate, formatChainage } from "../components/Common";
import { endpoints as E } from "../api/endpoints";

const actionLabels = {
  CREATE_RFI: "Created an RFI draft",
  UPDATE_RFI: "Edited an RFI draft",
  DELETE_RFI: "Deleted an RFI draft",
  SUBMIT_RFI: "Submitted an RFI",
  SCHEDULE_RFI: "Scheduled an inspection",
  INSPECT_RFI: "Completed an inspection",
  APPROVE_RFI: "Approved an RFI",
  REJECT_RFI: "Rejected an RFI",
  PARTIAL_APPROVE_RFI: "Partially approved an RFI",
  CREATE_REVISION: "Created a revision draft",
  REVOKE_APPROVAL: "Revoked a stretch approval",
  CREATE_PACKAGE: "Created a package",
  UPDATE_PACKAGE: "Updated a package",
  DELETE_PACKAGE: "Deleted a package",
  ADD_PACKAGE_MEMBER: "Added a package member",
  REMOVE_PACKAGE_MEMBER: "Removed a package member",
  CREATE_LAYER: "Created a layer",
  UPDATE_LAYER_CURING_TIME: "Changed the curing time",
  CREATE_MONTHLY_PLAN: "Created a monthly plan",
  UPDATE_MONTHLY_PLAN: "Updated a monthly plan",
  DELETE_MONTHLY_PLAN: "Deleted a monthly plan",
  CREATE_USER: "Created a user",
  UPDATE_USER: "Updated a user",
  ENABLE_USER: "Enabled a user",
  DISABLE_USER: "Disabled a user",
};

const snapshot = (entry) => ({ ...entry.oldValue, ...entry.newValue });
const byId = (items) => new Map(items.map((item) => [String(item.id), item]));

export default function Audit() {
  const [params, setParams] = useSearchParams();
  const requestedPage = Number(params.get("page"));
  const requestedSize = Number(params.get("size"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize = [5, 10, 20, 50].includes(requestedSize) ? requestedSize : 20;
  const q = useData(`${E.audit}?page=${page}&limit=${pageSize}`);
  const lastPage = q.data ? Math.max(1, q.data.totalPages) : null;
  const logs = rows(q.data, "logs");
  const memberChange = (entry) => entry.entityType === "PACKAGE" && snapshot(entry).userId != null;
  const rfiQuery = useData(logs.some((entry) => entry.entityType === "RFI" && !snapshot(entry).rfiNumber) ? E.rfis : null);
  const packageQuery = useData(logs.some((entry) => entry.entityType === "MONTHLY_PLAN" || memberChange(entry)) ? E.packages : null);
  const layerQuery = useData(logs.some((entry) => entry.entityType === "MONTHLY_PLAN") ? E.layers : null);
  const userQuery = useData(logs.some(memberChange) ? E.users : null);
  const rfis = byId(rows(rfiQuery.data, "rfis"));
  const packages = byId(rows(packageQuery.data, "packages"));
  const layers = byId(rows(layerQuery.data, "layers"));
  const users = byId(rows(userQuery.data, "users"));

  function renderRecord(entry) {
    const value = snapshot(entry);
    const id = String(entry.entityId);
    if (entry.entityType === "RFI") {
      const name = value.rfiNumber || rfis.get(id)?.rfiNumber;
      return name && entry.action !== "DELETE_RFI" ? (
        <Link className="font-semibold text-stone-900 underline decoration-stone-300 underline-offset-4 hover:decoration-amber-600" to={`/rfis/${id}`}>
          {name}
        </Link>
      ) : name || `RFI #${id}`;
    }
    if (entry.entityType === "PACKAGE") {
      const pkg = packages.get(id);
      return value.name || pkg?.name || value.code || pkg?.code || `Package #${id}`;
    }
    if (entry.entityType === "MONTHLY_PLAN") {
      const pkg = packages.get(String(value.packageId));
      const layer = layers.get(String(value.layerId));
      return [pkg?.name, layer?.name, value.month?.slice(0, 7)].filter(Boolean).join(" · ") || `Monthly plan #${id}`;
    }
    return value.name || value.email || `${formatLabel(entry.entityType)} #${id}`;
  }

  function renderDetails(entry) {
    const value = snapshot(entry);
    if (memberChange(entry)) {
      return users.get(String(value.userId))?.name || `Member #${value.userId}`;
    }
    if (entry.action === "REVOKE_APPROVAL") {
      return [`${formatChainage(value.startChainage)}–${formatChainage(value.endChainage)}`, value.revocation?.reason]
        .filter(Boolean).join(" · ");
    }
    if (entry.action === "UPDATE_LAYER_CURING_TIME") {
      return `${entry.oldValue?.curingHours ?? 0} h → ${value.curingHours} h`;
    }
    if (value.plannedLength != null) return `Target: ${Number(value.plannedLength).toLocaleString()} m`;
    return null;
  }

  useEffect(() => {
    if (lastPage !== null && page > lastPage) {
      setParams({ page: String(lastPage), size: String(pageSize) }, { replace: true });
    }
  }, [lastPage, page, pageSize, setParams]);

  return (
    <>
      <PageHeader title="Audit history" />
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <State query={q} />
        {!q.loading && !q.error && q.data && page <= lastPage && (
          <>
            <Table
              items={logs}
              columns={[
                { key: "action", label: "Activity", render: (entry) => {
                  const detail = renderDetails(entry);
                  return <div className="max-w-sm whitespace-normal">
                    <p className="font-semibold text-stone-950">{actionLabels[entry.action] || formatLabel(entry.action)}</p>
                    {detail && <p className="mt-1 break-words text-xs text-stone-600">{detail}</p>}
                  </div>;
                } },
                { key: "entity", label: "Affected record", render: renderRecord },
                { key: "user", label: "Performed by", render: (entry) => (
                  <div>
                    <p className="font-medium">{entry.user?.name || (entry.userId ? `User #${entry.userId}` : "Unknown user")}</p>
                    {entry.user?.role && <p className="mt-0.5 text-xs text-stone-600">{formatLabel(entry.user.role)}</p>}
                  </div>
                ) },
                { key: "createdAt", label: "Date and time", render: (entry) => formatDate(entry.createdAt) },
              ]}
              emptyMessage="No audit entries yet."
            />
            <Pagination
              page={page}
              pageSize={pageSize}
              total={q.data.total}
              onPageChange={(nextPage) => setParams({ page: String(nextPage), size: String(pageSize) })}
              onPageSizeChange={(size) => setParams({ page: "1", size: String(size) })}
            />
          </>
        )}
      </section>
    </>
  );
}
