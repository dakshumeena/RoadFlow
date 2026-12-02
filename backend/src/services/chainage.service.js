const { Op } = require("sequelize");

const {
    RFI,
    Layer,
    LayerCuringTime,
    Approval,
    ApprovalRevocation
} = require("../models");


// Validate chainage boundaries
const validateChainage = (start, end, pkg) => {
    if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end <= start
    ) {
        throw new Error("Invalid chainage range");
    }

    if (
        start < pkg.startChainage ||
        end > pkg.endChainage
    ) {
        throw new Error(
            "Chainage is outside package boundaries"
        );
    }
};


// Check overlapping chainage
const hasOverlap = (start1, end1, start2, end2) => {
    return start1 < end2 && end1 > start2;
};


// Merge approved intervals
const mergeIntervals = (intervals) => {
    if (intervals.length === 0) {
        return [];
    }

    intervals = intervals
        .map(item => ({
            startChainage: item.startChainage,
            endChainage: item.endChainage
        }))
        .sort((a, b) => a.startChainage - b.startChainage);

    const merged = [intervals[0]];

    for (let i = 1; i < intervals.length; i++) {
        const last = merged[merged.length - 1];
        const current = intervals[i];

        if (current.startChainage <= last.endChainage) {
            last.endChainage = Math.max(
                last.endChainage,
                current.endChainage
            );
        } else {
            merged.push(current);
        }
    }

    return merged;
};


// Calculate exact missing chainage intervals
const getMissingIntervals = (start, end, intervals) => {
    const merged = mergeIntervals(intervals);

    const missing = [];

    let cursor = start;

    for (const interval of merged) {

        // Ignore intervals before the requested range
        if (interval.endChainage <= cursor) {
            continue;
        }

        // Ignore intervals after the requested range
        if (interval.startChainage >= end) {
            break;
        }

        // Detect missing stretch
        if (interval.startChainage > cursor) {
            missing.push({
                startChainage: cursor,
                endChainage: Math.min(
                    interval.startChainage,
                    end
                )
            });
        }

        // Move cursor to the end of approved work
        cursor = Math.max(
            cursor,
            interval.endChainage
        );

        // Complete requested range is processed
        if (cursor >= end) {
            break;
        }
    }

    // Detect missing stretch at the end
    if (cursor < end) {
        missing.push({
            startChainage: cursor,
            endChainage: end
        });
    }

    return missing;
};


// Check if complete range is approved
const isRangeCovered = (start, end, intervals) => {
    return getMissingIntervals(
        start,
        end,
        intervals
    ).length === 0;
};


// Get approved intervals of a particular layer
const getApprovedIntervals = async (
    packageId,
    layerId,
    transaction
) => {
    const approvals = await Approval.findAll({
        where: {
            status: "APPROVED"
        },
        include: [{
            model: RFI,
            attributes: [],
            required: true,
            where: {
                packageId,
                layerId
            }
        }, {
            model: ApprovalRevocation,
            as: "revocation",
            required: false
        }],
        transaction
    });

    return approvals.filter(approval => !approval.revocation);
};

const validateMinimumRFILength = async (rfi, transaction) => {
    const { packageId, layerId, startChainage, endChainage } = rfi;
    if (endChainage - startChainage >= 100) return;

    const approved = mergeIntervals(await getApprovedIntervals(packageId, layerId, transaction));
    const left = approved.findIndex(interval => interval.endChainage === startChainage);
    if (left >= 0 && approved[left + 1]?.startChainage === endChainage) return;

    throw new Error("RFI stretch must be at least 100 metres unless it fills the entire gap between two approved stretches");
};

// Check previous layer approval
const validatePreviousLayer = async (
    rfi,
    transaction,
    { enforceCuring = false } = {}
) => {
    const layer = await Layer.findByPk(rfi.layerId, {
        transaction
    });

    if (!layer) {
        throw new Error("Layer not found");
    }

    const previousLayer = await Layer.findOne({
        where: {
            sequence: {
                [Op.lt]: layer.sequence
            }
        },
        order: [["sequence", "DESC"]],
        transaction
    });

    // First construction layer has no dependency
    if (!previousLayer) {
        return;
    }

    const approvals = await getApprovedIntervals(
        rfi.packageId,
        previousLayer.id,
        transaction
    );

    const missingIntervals = getMissingIntervals(
        rfi.startChainage,
        rfi.endChainage,
        approvals
    );

    if (missingIntervals.length > 0) {

        const missingRanges = missingIntervals
            .map(interval =>
                `${interval.startChainage} to ${interval.endChainage}`
            )
            .join(", ");

        throw new Error(
            `Previous layer ${previousLayer.name} is not fully approved for this chainage. Missing chainage intervals: ${missingRanges}`
        );
    }

    if (!enforceCuring) return;

    const rule = await LayerCuringTime.findByPk(previousLayer.id, { transaction });
    if (!rule?.hours) return;

    const cutoff = Date.now() - rule.hours * 60 * 60 * 1000;
    const curedApprovals = approvals.filter(approval =>
        new Date(approval.createdAt).getTime() <= cutoff
    );
    const curingRanges = getMissingIntervals(
        rfi.startChainage,
        rfi.endChainage,
        curedApprovals
    );
    if (curingRanges.length) {
        const ranges = curingRanges.map(({ startChainage, endChainage }) =>
            `${startChainage} to ${endChainage}`
        ).join(", ");
        throw new Error(
            `${previousLayer.name} requires ${rule.hours} hours of curing after approval. Still curing: ${ranges}.`
        );
    }
};


// Check for pending revision drafts
const validatePendingRevision = async (
    rfi,
    transaction
) => {
    const pendingRevision = await RFI.findOne({
        where: {
            id: {
                [Op.ne]: rfi.id
            },

            packageId: rfi.packageId,

            layerId: rfi.layerId,

            parentRfiId: {
                [Op.ne]: null
            },

            status: "DRAFT",

            startChainage: {
                [Op.lt]: rfi.endChainage
            },

            endChainage: {
                [Op.gt]: rfi.startChainage
            }
        },
        transaction
    });

    if (pendingRevision) {
        throw new Error(
            `Chainage overlaps with pending revision ${pendingRevision.rfiNumber}. Continue with the existing revision instead of submitting another RFI.`
        );
    }
};


// Check same-layer overlapping RFIs
const validateOverlap = async (rfi, transaction) => {

    // 1. Check already approved work
    const approvals = await getApprovedIntervals(
        rfi.packageId,
        rfi.layerId,
        transaction
    );

    const overlappingApproval = approvals.some(item =>
        hasOverlap(
            rfi.startChainage,
            rfi.endChainage,
            item.startChainage,
            item.endChainage
        )
    );

    if (overlappingApproval) {
        throw new Error(
            "Chainage overlaps with already approved work"
        );
    }


    // 2. Check active RFIs
    const overlappingRFI = await RFI.findOne({
        where: {
            id: {
                [Op.ne]: rfi.id
            },

            packageId: rfi.packageId,

            layerId: rfi.layerId,

            status: {
                [Op.in]: [
                    "SUBMITTED",
                    "SCHEDULED",
                    "INSPECTED"
                ]
            },

            startChainage: {
                [Op.lt]: rfi.endChainage
            },

            endChainage: {
                [Op.gt]: rfi.startChainage
            }
        },
        transaction
    });

    if (overlappingRFI) {
        throw new Error(
            "Chainage overlaps with an existing active RFI"
        );
    }


    // 3. Prevent revision workflow bypass
    await validatePendingRevision(
        rfi,
        transaction
    );
};


module.exports = {
    validateChainage,
    hasOverlap,
    mergeIntervals,
    getMissingIntervals,
    isRangeCovered,
    getApprovedIntervals,
    validateMinimumRFILength,
    validatePreviousLayer,
    validatePendingRevision,
    validateOverlap
};
