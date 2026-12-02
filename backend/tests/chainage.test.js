const test = require("node:test");
const assert = require("node:assert/strict");

const {
    validateChainage,
    hasOverlap,
    mergeIntervals,
    getMissingIntervals,
    isRangeCovered
} = require("../src/services/chainage.service");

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