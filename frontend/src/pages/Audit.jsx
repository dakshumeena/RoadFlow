import { useData, State, Table, rows } from "../components/Common";
import { endpoints as E } from "../api/endpoints";
export default function Audit() {
  const q = useData(E.audit);
  return (
    <>
      <h1>Audit history</h1>
      <section className="panel">
        <State query={q} />
        <Table
          items={rows(q.data, "logs")}
          columns={[
            "id",
            "userId",
            "action",
            "entityType",
            "entityId",
            "createdAt",
          ]}
        />
      </section>
    </>
  );
}
