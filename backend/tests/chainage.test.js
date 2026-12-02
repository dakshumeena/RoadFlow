const test = require("node:test");
const assert = require("node:assert/strict");
const { Layer, LayerCuringTime, Approval } = require("../src/models");

const {
    validateChainage,
    hasOverlap,
    mergeIntervals,
    getMissingIntervals,
    isRangeCovered,
    validatePreviousLayer
} = require("../src/services/chainage.service");

test("Submission requires cured approval across the entire stretch", async (t) => {
    const rfi = { packageId: 1, layerId: 4, startChainage: 10000, endChainage: 10500 };
    const hoursAgo = hours => new Date(Date.now() - hours * 3600000);
    const approvals = [
        { startChainage: 10000, endChainage: 10300, createdAt: hoursAgo(25) },
        { startChainage: 10200, endChainage: 10500, createdAt: hoursAgo(23) }
    ];
    t.mock.method(Layer, "findByPk", async () => ({ sequence: 4 }));
    t.mock.method(Layer, "findOne", async () => ({ id: 3, name: "GSB" }));
    const rule = t.mock.method(LayerCuringTime, "findByPk", async () => ({ hours: 24 }));
    t.mock.method(Approval, "findAll", async () => approvals);

    await assert.rejects(
        validatePreviousLayer(rfi, undefined, { enforceCuring: true }),
        /GSB requires 24 hours.*10300 to 10500/
    );
    assert.equal(rule.mock.calls[0].arguments[0], 3);

    await assert.doesNotReject(validatePreviousLayer(rfi));
    approvals[1].createdAt = hoursAgo(25);
    await assert.doesNotReject(validatePreviousLayer(rfi, undefined, { enforceCuring: true }));
    approvals.pop();
    await assert.rejects(
        validatePreviousLayer(rfi, undefined, { enforceCuring: true }),
        /Missing chainage intervals: 10300 to 10500/
    );
});

const pkg = {
    startChainage: 10000,
    endChainage: 30000
};

// 1. Valid chainage
test("Valid chainage should be accepted", () => {
    assert.doesNotThrow(() => {
        validateChainage(10000, 10500, pkg);
    });
});

// 2. Invalid chainage
test("End chainage must be greater than start", () => {
    assert.throws(() => {
        validateChainage(10500, 10000, pkg);
    }, /Invalid chainage range/);
});

// 3. Package boundary
test("Chainage outside package should be rejected", () => {
    assert.throws(() => {
        validateChainage(9000, 10500, pkg);
    }, /outside package boundaries/);
});

// 4. Overlapping intervals
test("Overlapping chainage should be detected", () => {
    assert.equal(
        hasOverlap(10000, 10500, 10300, 10800),
        true
    );
});

// 5. Non-overlapping intervals
test("Separate chainage should not overlap", () => {
    assert.equal(
        hasOverlap(10000, 10500, 10700, 11000),
        false
    );
});

// 6. Adjacent intervals
test("Adjacent chainage should not overlap", () => {
    assert.equal(
        hasOverlap(10000, 10500, 10500, 11000),
        false
    );
});

// 7. Merge intervals
test("Overlapping approved intervals should merge", () => {
    const result = mergeIntervals([
        { startChainage: 10000, endChainage: 10500 },
        { startChainage: 10300, endChainage: 11000 }
    ]);

    assert.deepEqual(result, [
        { startChainage: 10000, endChainage: 11000 }
    ]);
});

// 8. Missing chainage
test("Detect exact missing chainage interval", () => {
    const result = getMissingIntervals(
        10000,
        11000,
        [
            { startChainage: 10000, endChainage: 10500 },
            { startChainage: 10700, endChainage: 11000 }
        ]
    );

    assert.deepEqual(result, [
        { startChainage: 10500, endChainage: 10700 }
    ]);
});

// 9. Complete coverage
test("Fully approved range should be accepted", () => {
    assert.equal(
        isRangeCovered(10000, 11000, [
            { startChainage: 10000, endChainage: 10500 },
            { startChainage: 10500, endChainage: 11000 }
        ]),
        true
    );
});

// 10. Incomplete coverage
test("Incomplete approved range should be rejected", () => {
    assert.equal(
        isRangeCovered(10000, 11000, [
            { startChainage: 10000, endChainage: 10500 }
        ]),
        false
    );
});

// 11. No approved work
test("Entire range is missing when no approvals exist", () => {
    assert.deepEqual(
        getMissingIntervals(10000, 11000, []),
        [
            { startChainage: 10000, endChainage: 11000 }
        ]
    );
});

// 12. Multiple missing intervals
test("Detect multiple missing chainage intervals", () => {
    const result = getMissingIntervals(
        10000,
        11000,
        [
            { startChainage: 10200, endChainage: 10400 },
            { startChainage: 10600, endChainage: 10800 }
        ]
    );

    assert.deepEqual(result, [
        { startChainage: 10000, endChainage: 10200 },
        { startChainage: 10400, endChainage: 10600 },
        { startChainage: 10800, endChainage: 11000 }
    ]);
});
