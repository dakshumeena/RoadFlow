const test = require("node:test");
const assert = require("node:assert/strict");
const {
    sequelize, Approval, ApprovalRevocation, AuditLog, Layer, MonthlyPlan, Package, PackageMember, RFI
} = require("../src/models");
const { revokeApproval } = require("../src/controllers/rfi.controller");
const { validateMinimumRFILength } = require("../src/services/chainage.service");
const { getChainageStrip, getPackageProgress, getHistoricalProgress } = require("../src/services/progress.service");
const { markRFIRisks } = require("../src/services/approval-risk.service");

const interval = (startChainage, endChainage) => ({ startChainage, endChainage });
const pkg = { id: 1, name: "Test", startChainage: 0, endChainage: 20000 };
const admin = { role: "ADMIN" };
const gsb = { id: 3, name: "GSB", sequence: 3 };
const wmm = { id: 4, name: "WMM", sequence: 4 };

test("B: revocation records the engineer and audit entry, and rejects a second attempt", async t => {
    const transaction = { LOCK: { UPDATE: "UPDATE" } };
    const approval = { id: 20, rfiId: 10, status: "APPROVED", ...interval(1000, 2000) };
    let saved;
    t.mock.method(sequelize, "transaction", callback => callback(transaction));
    t.mock.method(RFI, "findByPk", async () => ({ id: 10, packageId: pkg.id }));
    t.mock.method(Package, "findByPk", async () => pkg);
    t.mock.method(PackageMember, "findOne", async () => ({ userId: 5 }));
    t.mock.method(Approval, "findOne", async () => ({ ...approval, toJSON: () => approval }));
    t.mock.method(ApprovalRevocation, "findByPk", async () => saved);
    t.mock.method(ApprovalRevocation, "create", async value => {
        saved = { ...value, toJSON: () => value };
        return saved;
    });
    const audit = t.mock.method(AuditLog, "create", async value => value);
    const request = { params: { id: 10, approvalId: 20 }, user: { id: 5 }, body: { reason: "Lab test failed" } };
    const response = {
        status(code) { this.statusCode = code; return this; },
        json(value) { this.body = value; }
    };
    await revokeApproval(request, response);
    assert.equal(response.statusCode, 201);
    assert.equal(saved.engineerId, 5);
    assert.equal(saved.reason, "Lab test failed");
    assert.equal(audit.mock.calls[0].arguments[0].action, "REVOKE_APPROVAL");
    assert.equal(audit.mock.calls[0].arguments[1].transaction, transaction);
    await revokeApproval(request, response);
    assert.equal(response.statusCode, 409);
    assert.equal(audit.mock.callCount(), 1);
});

test("B: revocation drops current progress and preserves historical approval", async t => {
    const approval = {
        ...interval(1000, 2000), rfiId: 10, status: "APPROVED",
        createdAt: new Date("2020-01-02T00:00:00Z"),
        revocation: { createdAt: new Date("2020-02-01T00:00:00Z") }
    };
    t.mock.method(RFI, "findAll", async () => [{ id: 10, layerId: gsb.id, status: "APPROVED" }]);
    t.mock.method(Approval, "findAll", async options => options.raw ? [approval] : []);
    t.mock.method(Layer, "findAll", async () => [gsb]);
    t.mock.method(MonthlyPlan, "findAll", async () => []);

    assert.equal((await getPackageProgress(pkg, admin)).totalApprovedLength, 0);
    assert.equal((await getHistoricalProgress(pkg, admin, "2020-01-15")).totalApprovedKm, 1);
    assert.equal((await getHistoricalProgress(pkg, admin, "2020-02-01")).totalApprovedKm, 0);
    const [strip] = await getChainageStrip(pkg, admin);
    assert.equal(strip.segments.find(segment => segment.rfiId === 10).status, "REVOKED");
});

test("B: only overlapping upper-layer RFIs are at risk, until coverage is restored", async t => {
    const data = (layerId, start, end, packageId = 1) => {
        const value = { ...interval(start, end), packageId, layerId };
        return { ...value, toJSON: () => value };
    };
    const rows = [
        data(wmm.id, 1500, 2500), data(wmm.id, 2000, 2500),
        data(gsb.id, 1500, 2500), data(wmm.id, 1500, 2500, 2)
    ];
    t.mock.method(Layer, "findAll", async () => [gsb, wmm]);
    const revoked = { ...interval(1000, 2000), RFI: { packageId: 1, layerId: gsb.id } };
    let restored = [];
    t.mock.method(Approval, "findAll", async options => {
        if (options.raw) return [];
        return options.include[0].as === "revocation" ? [revoked] : restored;
    });
    const risks = await markRFIRisks(rows);
    assert.deepEqual(risks.map(row => row.atRisk), [true, false, false, false]);
    t.mock.method(RFI, "findAll", async () => [{ ...rows[0], id: 11, status: "SUBMITTED" }]);
    t.mock.method(MonthlyPlan, "findAll", async () => []);
    const [strip] = await getChainageStrip(pkg, admin, wmm.id);
    assert.deepEqual(strip.segments.filter(segment => segment.atRisk).map(segment =>
        interval(segment.startChainage, segment.endChainage)), [interval(1500, 2000)]);
    restored = [interval(1000, 2000)];
    assert.deepEqual((await markRFIRisks(rows)).map(row => row.atRisk), [false, false, false, false]);

    restored = [interval(1000, 1500)];
    const draft = { ...rows[0], id: 12, status: "DRAFT", toJSON: undefined };
    const [waiting] = await markRFIRisks([draft]);
    assert.equal(waiting.status, "DRAFT");
    assert.equal(waiting.atRisk, true);
    assert.deepEqual(waiting.riskRanges, [interval(1500, 2000)]);
    assert.deepEqual(waiting.missingPreviousLayer, { name: "GSB", ranges: [interval(1500, 2500)] });
    t.mock.method(RFI, "findAll", async () => [draft]);
    const [draftStrip] = await getChainageStrip(pkg, admin, wmm.id);
    assert.deepEqual(draftStrip.segments.filter(segment => segment.atRisk).map(segment =>
        interval(segment.startChainage, segment.endChainage)), [interval(1500, 2000)]);
    assert.deepEqual(draftStrip.segments.filter(segment => segment.waitingForApproval).map(segment =>
        interval(segment.startChainage, segment.endChainage)), [interval(1500, 2000), interval(2000, 2500)]);

    restored = [interval(1000, 2000)];
    const [restoredDraft] = await markRFIRisks([draft]);
    assert.equal(restoredDraft.atRisk, false);
    assert.deepEqual(restoredDraft.missingPreviousLayer, { name: "GSB", ranges: [interval(2000, 2500)] });
});

test("D: a short RFI must exactly fill a same-layer gap between active approvals", async t => {
    const approvals = [
        interval(1000, 1100), interval(1100, 1200), interval(1250, 1400)
    ];
    t.mock.method(Approval, "findAll", async () => approvals);
    const check = (start, end) => validateMinimumRFILength({
        ...interval(start, end), packageId: 1, layerId: gsb.id
    });

    await check(1200, 1250);
    await check(1500, 1600);
    await assert.rejects(check(1200, 1249), /entire gap/);
    await assert.rejects(check(1400, 1450), /entire gap/);
    await assert.rejects(check(1199, 1250), /entire gap/);
    approvals[2].revocation = { createdAt: new Date() };
    await assert.rejects(check(1200, 1250), /entire gap/);
});

test("B: current RFI display distinguishes full and partial revocation", async t => {
    t.mock.method(Layer, "findAll", async () => [gsb]);
    const decisions = [
        { rfiId: 1, ...interval(0, 1000), revocation: { reason: "Failed" } },
        { rfiId: 2, ...interval(0, 500), revocation: { reason: "Failed" } },
        { rfiId: 2, ...interval(500, 1000), revocation: null }
    ];
    t.mock.method(Approval, "findAll", async options => options.where?.rfiId ? decisions : []);
    const result = await markRFIRisks([1, 2, 3].map(id => ({
        id, packageId: 1, layerId: gsb.id, status: "APPROVED", ...interval(0, 1000)
    })));
    assert.deepEqual(result.map(rfi => rfi.displayStatus), ["REVOKED", "PARTIALLY_REVOKED", "APPROVED"]);
    assert.ok(result.every(rfi => rfi.status === "APPROVED"));
});

test("B: rework revisions include revoked ranges and skip existing drafts", async t => {
    const { createRevisionDrafts } = require("../src/services/revision.service");
    const parent = { id: 10, packageId: 1, layerId: 1, contractorId: 7, revision: 0 };
    const decisions = [
        { ...interval(0, 1000), status: "APPROVED", revocation: { reason: "Lab failed" } },
        { ...interval(1000, 2000), status: "APPROVED" },
        { ...interval(2000, 2500), status: "REJECTED", remarks: "Recompact" }
    ];
    const created = [];
    t.mock.method(Approval, "findAll", async () => decisions);
    t.mock.method(RFI, "findOne", async ({ where }) => created.find(row =>
        row.parentRfiId === where.parentRfiId && row.startChainage === where.startChainage &&
        row.endChainage === where.endChainage));
    t.mock.method(RFI, "create", async row => { created.push(row); return row; });
    const drafts = await createRevisionDrafts(parent, {});
    assert.deepEqual(drafts.map(row => [row.startChainage, row.endChainage]), [[0, 1000], [2000, 2500]]);
    assert.ok(drafts.every(row => row.status === "DRAFT" && row.parentRfiId === 10 && row.revision === 1 && row.contractorId === 7));
    assert.equal(drafts[0].remarks, "Rework required: Lab failed");
    assert.deepEqual(await createRevisionDrafts(parent, {}), []);
});
