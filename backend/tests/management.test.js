
const test = require("node:test");
const assert = require("node:assert/strict");
const { sequelize, Layer, LayerCuringTime, Package, RFI, User, Approval, ApprovalRevocation, MonthlyPlan, AuditLog, PackageMember } = require("../src/models");
const { createLayer, changeLayer } = require("../src/controllers/layer.controller");
const { deleteUser } = require("../src/controllers/user.controller");
const response = () => ({ status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
const tx = { LOCK: { UPDATE: "UPDATE" } };
function setup(t) {
    t.mock.method(sequelize, "transaction", async callback => callback(tx));
    t.mock.method(Package, "findAll", async () => []);
}
test("duplicate layer is rejected before allocating an ID", async t => {
    setup(t);
    t.mock.method(Layer, "findOne", async () => ({ id: 1 }));
    const insert = t.mock.method(Layer, "create", async () => { throw Error("Unexpected insert"); });
    const res = response();
    await createLayer({ body: { name: "GSB", sequence: 3 }, user: { id: 1 } }, res);
    assert.equal(res.code, 409);
    assert.equal(insert.mock.callCount(), 0);
});
test("layer edit cannot change a recorded RFI's predecessor", async t => {
    setup(t);
    const layers = [{ id: 1, name: "Base", sequence: 1, toJSON() { return { id: 1 }; } },
        { id: 2, name: "Upper", sequence: 2 }];
    t.mock.method(Layer, "findAll", async () => layers);
    t.mock.method(Layer, "findOne", async () => null);
    t.mock.method(LayerCuringTime, "findByPk", async () => null);
    t.mock.method(RFI, "findAll", async () => [{ layerId: 2 }]);
    const res = response();
    await changeLayer({ method: "PATCH", params: { id: 1 }, body: { sequence: 3 }, user: { id: 9 } }, res);
    assert.equal(res.code, 409);
});
test("unused layer deletion removes curing rule and audits", async t => {
    setup(t);
    let removed = false;
    t.mock.method(Layer, "findAll", async () => [{ id: 1, name: "Test", sequence: 1, toJSON: () => ({ id: 1 }), destroy: async () => { removed = true; } }]);
    t.mock.method(LayerCuringTime, "findByPk", async () => ({ hours: 0 }));
    t.mock.method(LayerCuringTime, "destroy", async () => 1);
    t.mock.method(RFI, "findAll", async () => []);
    t.mock.method(MonthlyPlan, "count", async () => 0);
    const audit = t.mock.method(AuditLog, "create", async row => row);
    const res = response();
    await changeLayer({ method: "DELETE", params: { id: 1 }, user: { id: 9 } }, res);
    assert.equal(removed, true);
    assert.equal(audit.mock.calls[0].arguments[0].action, "DELETE_LAYER");
    assert.equal(res.body.message, "Layer deleted");
});
test("user deletion blocks self and users with project history", async t => {
    setup(t);
    let res = response();
    await deleteUser({ params: { id: 9 }, user: { id: 9 } }, res);
    assert.equal(res.code, 403);
    t.mock.method(User, "findByPk", async () => ({ id: 1 }));
    t.mock.method(RFI, "count", async () => 1);
    res = response();
    await deleteUser({ params: { id: 1 }, user: { id: 9 } }, res);
    assert.equal(res.code, 409);
});
test("unused user deletion removes memberships and writes audit", async t => {
    setup(t);
    let removed = false;
    t.mock.method(User, "findByPk", async () => ({ id: 1, name: "Test", destroy: async () => { removed = true; } }));
    for (const model of [RFI, Approval, ApprovalRevocation, MonthlyPlan, AuditLog]) t.mock.method(model, "count", async () => 0);
    const members = t.mock.method(PackageMember, "destroy", async () => 1);
    const audit = t.mock.method(AuditLog, "create", async row => row);
    const res = response();
    await deleteUser({ params: { id: 1 }, user: { id: 9 } }, res);
    assert.equal(removed, true);
    assert.equal(members.mock.calls[0].arguments[0].where.userId, 1);
    assert.equal(audit.mock.calls[0].arguments[0].action, "DELETE_USER");
    assert.equal(res.body.message, "User removed");
});

test("admin password reset requires matching confirmation and stores only a hash", async t => {
    setup(t);
    const { updateUser, createUser } = require("../src/controllers/user.controller");
    const bcrypt = require("bcrypt");
    let updates;
    const user = { id: 2, role: "ENGINEER", name: "Test", password: "old",
        reload: async () => {}, update: async values => { updates = values; } };
    t.mock.method(User, "findByPk", async () => user);
    const audit = t.mock.method(AuditLog, "create", async row => row);
    let res = response();
    await updateUser({ params: { id: 2 }, user: { id: 1 }, body: { password: "Example@123", confirmPassword: "Wrong@123" } }, res);
    assert.equal(res.code, 400);
    assert.equal(updates, undefined);
    res = response();
    await updateUser({ params: { id: 2 }, user: { id: 1 }, body: { password: "Example@123", confirmPassword: "Example@123" } }, res);
    assert.ok(await bcrypt.compare("Example@123", updates.password));
    assert.equal(res.body.user.password, undefined);
    const entries = audit.mock.calls.map(call => call.arguments[0]);
    assert.ok(entries.some(entry => entry.action === "RESET_USER_PASSWORD"));
    assert.ok(entries.every(entry => !JSON.stringify(entry).includes(updates.password)));
    assert.ok(entries.every(entry => !JSON.stringify(entry).includes("Example@123")));
    updates = undefined;
    await updateUser({ params: { id: 2 }, user: { id: 1 }, body: { name: "Updated" } }, response());
    assert.equal(updates.password, undefined);
    res = response();
    await createUser({ user: { id: 1 }, body: { name: "Test", email: "a@example.com", role: "ENGINEER", password: "Example@123", confirmPassword: "Wrong@123" } }, res);
    assert.equal(res.code, 400);
});
