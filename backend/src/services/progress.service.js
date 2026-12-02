const { Op } = require("sequelize");
const { markRFIRisks } = require("./approval-risk.service");

const {
    Package,
    PackageMember,
    Layer,
    RFI,
    Approval,
    ApprovalRevocation,
    MonthlyPlan
} = require("../models");

const {
    createError,
    checkMembership
} = require("./rfi.service");


const getAccessiblePackages = async (user, packageId) => {
    const where = {};

    if (packageId) {
        where.id = packageId;

        if (user.role !== "ADMIN") {
            await checkMembership(packageId, user.id);
        }

    } else if (user.role !== "ADMIN") {
        const memberships = await PackageMember.findAll({
            where: { userId: user.id }
        });

        where.id = {
            [Op.in]: memberships.map(m => m.packageId)
        };
    }

    const packages = await Package.findAll({
        where,
        order: [["id", "ASC"]]
    });

    if (packageId && packages.length === 0) {
        throw createError("Package not found", 404);
    }

    return packages;
};

const getRFIWhere = (user, packageIds) => {
    const where = {
        packageId: {
            [Op.in]: packageIds
        }
    };

    if (user.role === "CONTRACTOR") {
        where.contractorId = user.id;
    }

    if (["ENGINEER", "MANAGER"].includes(user.role)) {
        where.status = {
            [Op.ne]: "DRAFT"
        };
    }

    return where;
};

const mergeIntervals = (intervals) => {
    const sorted = intervals
        .filter(item => item.endChainage > item.startChainage)
        .map(item => ({
            startChainage: Number(item.startChainage),
            endChainage: Number(item.endChainage)
        }))
        .sort((a, b) => a.startChainage - b.startChainage);

    const merged = [];

    for (const item of sorted) {
        const last = merged[merged.length - 1];

        if (!last || item.startChainage > last.endChainage) {
            merged.push({ ...item });
        } else {
            last.endChainage = Math.max(
                last.endChainage,
                item.endChainage
            );
        }
    }

    return merged;
};

const calculateLength = (intervals) => {
    return mergeIntervals(intervals).reduce(
        (sum, item) =>
            sum + item.endChainage - item.startChainage,
        0
    );
};

const subtractIntervals = (source, exclusions) => {
    const result = [];
    const excluded = mergeIntervals(exclusions);

    for (const item of mergeIntervals(source)) {
        let cursor = item.startChainage;

        for (const range of excluded) {
            if (range.endChainage <= cursor) continue;

            if (range.startChainage >= item.endChainage) break;

            if (range.startChainage > cursor) {
                result.push({
                    startChainage: cursor,
                    endChainage: Math.min(
                        range.startChainage,
                        item.endChainage
                    )
                });
            }

            cursor = Math.max(cursor, range.endChainage);

            if (cursor >= item.endChainage) break;
        }

        if (cursor < item.endChainage) {
            result.push({
                startChainage: cursor,
                endChainage: item.endChainage
            });
        }
    }

    return result;
};

const loadPackageData = async (pkg, user, cutoff = new Date()) => {
    const rfis = await RFI.findAll({
        where: getRFIWhere(user, [pkg.id]),
        raw: true
    });

    const approvals = await Approval.findAll({
        where: {
            rfiId: {
                [Op.in]: rfis.map(rfi => rfi.id)
            }
        },
        include: [{ model: ApprovalRevocation, as: "revocation", attributes: ["createdAt"] }],
        raw: true,
        nest: true
    });

    const plans = await MonthlyPlan.findAll({
        where: { packageId: pkg.id },
        order: [["month", "ASC"]],
        raw: true
    });

    const layers = await Layer.findAll({
        order: [["id", "ASC"]],
        raw: true
    });

    const rfiMap = new Map(
        rfis.map(rfi => [rfi.id, rfi])
    );

    const approvalData = approvals.map(approval => ({
        ...approval,
        layerId: rfiMap.get(approval.rfiId)?.layerId
    }));

    return {
        rfis,
        approvals: approvalData.filter(approval => !approval.revocation?.createdAt ||
            new Date(approval.revocation.createdAt) > cutoff),
        approvalHistory: approvalData,
        plans,
        layers
    };
};

const calculatePercentage = (value, total) => {
    if (total === 0) return 0;

    return Number((value / total * 100).toFixed(2));
};

const getCurrentMonth = () => {
    return new Date().toISOString().slice(0, 7);
};

const getLayerProgress = (
    pkg,
    layer,
    data,
    asOfMonth = getCurrentMonth()
) => {
    const totalLength =
        pkg.endChainage - pkg.startChainage;

    const layerApprovals = data.approvals.filter(
        approval => approval.layerId === layer.id
    );

    const approved = layerApprovals.filter(
        approval => approval.status === "APPROVED"
    );

    const rejected = layerApprovals.filter(
        approval => approval.status === "REJECTED"
    );

    const approvedLength = calculateLength(approved);

    const unresolvedRejected = subtractIntervals(
        rejected,
        approved
    );

    const rejectedLength =
        calculateLength(unresolvedRejected);

    const pendingRFIs = data.rfis.filter(rfi =>
        rfi.layerId === layer.id &&
        ["SUBMITTED", "SCHEDULED", "INSPECTED"]
            .includes(rfi.status)
    );

    const pendingLength = calculateLength(
        subtractIntervals(pendingRFIs, approved)
    );

    const plans = data.plans.filter(
        plan => plan.layerId === layer.id
    );

    const plannedLength = plans.reduce(
        (sum, plan) => sum + Number(plan.plannedLength),
        0
    );

    const plannedToDate = plans
        .filter(plan => plan.month.slice(0, 7) <= asOfMonth)
        .reduce(
            (sum, plan) => sum + Number(plan.plannedLength),
            0
        );

    const approvedToDate = calculateLength(
        approved.filter(approval =>
            new Date(approval.createdAt)
                .toISOString()
                .slice(0, 7) <= asOfMonth
        )
    );

    const variance = approvedToDate - plannedToDate;

    return {
        layerId: layer.id,
        layerName: layer.name,
        totalLength,
        approvedLength,
        rejectedLength,
        pendingLength,
        remainingLength: Math.max(
            0,
            totalLength - approvedLength
        ),
        progressPercentage: calculatePercentage(
            approvedLength,
            totalLength
        ),
        plannedLength,
        plannedToDate,
        approvedToDate,
        variance,
        scheduleStatus:
            plannedToDate === 0
                ? "NO_TARGET"
                : variance < 0
                    ? "BEHIND_SCHEDULE"
                    : variance > 0
                        ? "AHEAD_OF_SCHEDULE"
                        : "ON_TRACK"
    };
};

const getPackageProgress = async (pkg, user) => {
    const data = await loadPackageData(pkg, user);

    const layers = data.layers.map(layer =>
        getLayerProgress(pkg, layer, data)
    );

    const totalWorkLength = layers.reduce(
        (sum, layer) => sum + layer.totalLength,
        0
    );

    const totalApprovedLength = layers.reduce(
        (sum, layer) => sum + layer.approvedLength,
        0
    );

    const totalPlannedToDate = layers.reduce(
        (sum, layer) => sum + layer.plannedToDate,
        0
    );

    const totalApprovedToDate = layers.reduce(
        (sum, layer) => sum + layer.approvedToDate,
        0
    );

    return {
        packageId: pkg.id,
        packageName: pkg.name,
        packageCode: pkg.code,
        startChainage: pkg.startChainage,
        endChainage: pkg.endChainage,
        packageLength: pkg.endChainage - pkg.startChainage,
        totalWorkLength,
        totalApprovedLength,
        totalPlannedToDate,
        totalApprovedToDate,
        remainingLength: Math.max(
            0,
            totalWorkLength - totalApprovedLength
        ),
        progressPercentage: calculatePercentage(
            totalApprovedLength,
            totalWorkLength
        ),
        scheduleVariance:
            totalApprovedToDate - totalPlannedToDate,
        layers
    };
};

const getMonthsBetween = (startDate, endDate) => {
    const current = new Date(
        String(startDate).slice(0, 7) + "-01T00:00:00Z"
    );

    const end = new Date(
        String(endDate).slice(0, 7) + "-01T00:00:00Z"
    );

    const months = [];

    while (current <= end) {
        months.push(
            current.toISOString().slice(0, 7)
        );

        current.setUTCMonth(current.getUTCMonth() + 1);
    }

    return months;
};

const getMonthlyProgress = async (
    pkg,
    user,
    layerId
) => {
    const data = await loadPackageData(pkg, user);

    const layers = layerId
        ? data.layers.filter(
            layer => layer.id === Number(layerId)
        )
        : data.layers;

    if (layers.length === 0) {
        throw createError("Layer not found", 404);
    }

    const months = getMonthsBetween(
        pkg.startDate,
        pkg.endDate
    );

    const actualMonths = data.approvalHistory
        .filter(a => a.status === "APPROVED")
        .map(a => new Date(a.createdAt)
            .toISOString().slice(0, 7));

    const lastMonth = [
        ...months,
        ...actualMonths
    ].sort().pop();

    const allMonths = getMonthsBetween(
        pkg.startDate,
        lastMonth + "-01"
    );

    return layers.map(layer => {
        let cumulativePlanned = 0;
        let previousActual = 0;

        const approved = data.approvalHistory.filter(
            approval =>
                approval.layerId === layer.id &&
                approval.status === "APPROVED"
        );

        const series = allMonths.map(month => {
            const planned = data.plans
                .filter(plan =>
                    plan.layerId === layer.id &&
                    plan.month.slice(0, 7) === month
                )
                .reduce(
                    (sum, plan) =>
                        sum + Number(plan.plannedLength),
                    0
                );

            cumulativePlanned += planned;

            const isFuture = month > getCurrentMonth();

            const cumulativeActual = calculateLength(
                approved.filter(approval =>
                    new Date(approval.createdAt)
                        .toISOString()
                        .slice(0, 7) <= month &&
                    (!approval.revocation?.createdAt ||
                        new Date(approval.revocation.createdAt).toISOString().slice(0, 7) > month)
                )
            );

            const actual =
                cumulativeActual - previousActual;

            previousActual = cumulativeActual;

            return {
                month,
                plannedLength: planned,
                actualLength: isFuture ? null : actual,
                cumulativePlanned,
                cumulativeActual: isFuture
                    ? null
                    : cumulativeActual,
                variance: isFuture
                    ? null
                    : cumulativeActual - cumulativePlanned
            };
        });

        return {
            layerId: layer.id,
            layerName: layer.name,
            series
        };
    });
};

const getStuckStretches = async (
    pkg,
    user,
    thresholdDays = 30
) => {
    const data = await loadPackageData(pkg, user);

    const now = new Date();
    const result = [];
    const dayMs = 1000 * 60 * 60 * 24;

    // 1. Approved stretches where next layer has not started
    for (const approval of data.approvals) {

        if (approval.status !== "APPROVED") continue;

        const age = (
            now - new Date(approval.createdAt)
        ) / dayMs;

        if (age <= thresholdDays) continue;

        const layerIndex = data.layers.findIndex(
            layer => layer.id === approval.layerId
        );

        if (layerIndex === -1) continue;

        const nextLayer = data.layers[layerIndex + 1];

        // Final layer has no next layer
        if (!nextLayer) continue;

        const nextLayerRFIs = data.rfis.filter(rfi =>
            rfi.layerId === nextLayer.id &&
            rfi.status !== "DRAFT"
        );

        const remaining = subtractIntervals(
            [approval],
            nextLayerRFIs
        );

        for (const range of remaining) {
            result.push({
                packageId: pkg.id,
                packageName: pkg.name,
                rfiId: approval.rfiId,
                layerId: approval.layerId,
                layerName: data.layers[layerIndex].name,
                nextLayerId: nextLayer.id,
                nextLayerName: nextLayer.name,
                startChainage: range.startChainage,
                endChainage: range.endChainage,
                length:
                    range.endChainage - range.startChainage,
                ageDays: Math.floor(age),
                reason: "Next layer has not started",
                type: "NEXT_LAYER_NOT_STARTED"
            });
        }
    }

    // 2. RFIs waiting more than 48 hours for inspection
    for (const rfi of data.rfis) {

        if (!["SUBMITTED", "SCHEDULED"]
            .includes(rfi.status)) {
            continue;
        }

        if (!rfi.submittedAt) continue;

        const ageHours = (
            now - new Date(rfi.submittedAt)
        ) / (1000 * 60 * 60);

        if (ageHours <= 48) continue;

        const layer = data.layers.find(
            item => item.id === rfi.layerId
        );

        result.push({
            packageId: pkg.id,
            packageName: pkg.name,
            rfiId: rfi.id,
            rfiNumber: rfi.rfiNumber,
            layerId: rfi.layerId,
            layerName: layer?.name,
            startChainage: rfi.startChainage,
            endChainage: rfi.endChainage,
            length:
                rfi.endChainage - rfi.startChainage,
            ageDays: Math.floor(ageHours / 24),
            ageHours: Math.floor(ageHours),
            reason: "Waiting more than 48 hours for inspection",
            type: "PENDING_RFI",
            status: rfi.status
        });
    }

    return result.sort(
        (a, b) => b.ageDays - a.ageDays
    );
};

const getChainageStrip = async (
    pkg,
    user,
    layerId
) => {
    const data = await loadPackageData(pkg, user);
    const rfis = await markRFIRisks(data.rfis);

    const layers = layerId
        ? data.layers.filter(
            layer => layer.id === Number(layerId)
        )
        : data.layers;

    if (layers.length === 0) {
        throw createError("Layer not found", 404);
    }

    return layers.map(layer => {
        const approvals = data.approvals.filter(
            approval => approval.layerId === layer.id
        );
        const revoked = data.approvalHistory.filter(
            approval => approval.layerId === layer.id && approval.revocation?.createdAt
        );

        const activeRFIs = data.rfis.filter(rfi =>
            rfi.layerId === layer.id &&
            ["DRAFT", "SUBMITTED", "SCHEDULED", "INSPECTED"]
                .includes(rfi.status)
        );

        const riskRanges = mergeIntervals(rfis.filter(rfi => rfi.layerId === layer.id)
            .flatMap(rfi => rfi.riskRanges));
        const waitingRanges = mergeIntervals(rfis.filter(rfi => rfi.layerId === layer.id)
            .flatMap(rfi => rfi.missingPreviousLayer?.ranges ?? []));
        const points = new Set([
            pkg.startChainage,
            pkg.endChainage
        ]);

        for (const item of [...approvals, ...activeRFIs, ...revoked, ...riskRanges, ...waitingRanges]) {
            points.add(Math.max(
                pkg.startChainage,
                Math.min(pkg.endChainage, item.startChainage)
            ));

            points.add(Math.max(
                pkg.startChainage,
                Math.min(pkg.endChainage, item.endChainage)
            ));
        }

        const boundaries = [...points].sort(
            (a, b) => a - b
        );

        const segments = [];

        for (let i = 0; i < boundaries.length - 1; i++) {
            const start = boundaries[i];
            const end = boundaries[i + 1];

            const covers = item =>
                item.startChainage <= start &&
                item.endChainage >= end;

            const approved = approvals.find(item =>
                item.status === "APPROVED" &&
                covers(item)
            );

            const rejected = approvals.find(item =>
                item.status === "REJECTED" &&
                covers(item)
            );

            const active = activeRFIs
                .filter(covers)
                .sort((a, b) =>
                    new Date(b.updatedAt) -
                    new Date(a.updatedAt)
                )[0];

            let status = "NOT_STARTED";
            let rfiId = null;

            if (approved) {
                status = "APPROVED";
                rfiId = approved.rfiId;

            } else if (active) {
                status = active.status;
                rfiId = active.id;

            } else if (rejected) {
                status = "REJECTED";
                rfiId = rejected.rfiId;
            } else {
                const revokedApproval = revoked.find(covers);
                if (revokedApproval) {
                    status = "REVOKED";
                    rfiId = revokedApproval.rfiId;
                }
            }

            segments.push({
                startChainage: start,
                endChainage: end,
                length: end - start,
                status,
                atRisk: riskRanges.some(covers),
                waitingForApproval: status === "DRAFT" && waitingRanges.some(covers),
                rfiId
            });
        }

        return {
            layerId: layer.id,
            layerName: layer.name,
            segments
        };
    });
};

const getScheduleDelay = async (pkg, user) => {
    const data = await loadPackageData(pkg, user);

    const today = new Date();

    const todayDate = today.toISOString().slice(0, 10);

    const results = [];

    for (const layer of data.layers) {
        const plans = data.plans.filter(
            plan => plan.layerId === layer.id
        );

        const approved = data.approvals.filter(
            approval =>
                approval.layerId === layer.id &&
                approval.status === "APPROVED"
        );

        let cumulativePlanned = 0;
        let oldestMissedDeadline = null;

        const actualLength = calculateLength(approved);

        for (const plan of plans) {
            cumulativePlanned += Number(plan.plannedLength);

            const date = new Date(
                plan.month + "T00:00:00Z"
            );

            const monthEnd = new Date(Date.UTC(
                date.getUTCFullYear(),
                date.getUTCMonth() + 1,
                0
            )).toISOString().slice(0, 10);

            const deadline =
                monthEnd < pkg.endDate
                    ? monthEnd
                    : pkg.endDate;

            if (
                deadline < todayDate &&
                actualLength < cumulativePlanned &&
                !oldestMissedDeadline
            ) {
                oldestMissedDeadline = deadline;
            }
        }

        const delayDays = oldestMissedDeadline
            ? Math.floor(
                (
                    new Date(todayDate) -
                    new Date(oldestMissedDeadline)
                ) / (1000 * 60 * 60 * 24)
            )
            : 0;

        results.push({
            layerId: layer.id,
            layerName: layer.name,
            actualLength,
            oldestMissedDeadline,
            delayDays,
            status: delayDays > 0
                ? "DELAYED"
                : plans.length === 0
                    ? "NO_PLAN"
                    : "ON_TRACK"
        });
    }

    return results;
};
const getHistoricalProgress = async (pkg, user, date) => {

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw createError("Valid date is required (YYYY-MM-DD)", 400);
    }

    const selectedDate = new Date(date + "T00:00:00Z");

    if (
        isNaN(selectedDate.getTime()) ||
        selectedDate.toISOString().slice(0, 10) !== date
    ) {
        throw createError("Invalid date", 400);
    }

    const today = new Date().toISOString().slice(0, 10);

    if (date > today) {
        throw createError("Future dates are not allowed", 400);
    }

    const data = await loadPackageData(pkg, user, new Date(date + "T23:59:59.999Z"));

    const totalLength =
        pkg.endChainage - pkg.startChainage;

    const layers = data.layers.map(layer => {

        const approved = data.approvals.filter(approval =>
            approval.layerId === layer.id &&
            approval.status === "APPROVED" &&
            new Date(approval.createdAt)
                .toISOString().slice(0, 10) <= date
        );

        const approvedLength = calculateLength(approved);

        return {
            layerId: layer.id,
            layerName: layer.name,
            approvedLength,
            approvedKm: approvedLength / 1000,
            totalKm: totalLength / 1000,
            progressPercentage: calculatePercentage(
                approvedLength,
                totalLength
            )
        };
    });

    const totalApprovedLength = layers.reduce(
        (sum, layer) => sum + layer.approvedLength,
        0
    );

    return {
        packageId: pkg.id,
        packageName: pkg.name,
        date,
        packageLengthKm: totalLength / 1000,
        totalApprovedKm: totalApprovedLength / 1000,
        progressPercentage: calculatePercentage(
            totalApprovedLength,
            totalLength * layers.length
        ),
        layers
    };
};

const getWeeklyProgress = async (pkg, user, date) => {

    const current = await getHistoricalProgress(
        pkg,
        user,
        date
    );

    const startDate = new Date(date + "T00:00:00Z");

    startDate.setUTCDate(startDate.getUTCDate() - 6);

    const weekStart = startDate.toISOString().slice(0, 10);

    const previousDate = new Date(startDate);

    previousDate.setUTCDate(previousDate.getUTCDate() - 1);

    const previous = await getHistoricalProgress(
        pkg,
        user,
        previousDate.toISOString().slice(0, 10)
    );

    const layers = current.layers.map(layer => {

        const previousLayer = previous.layers.find(
            item => item.layerId === layer.layerId
        );

        const weeklyLength =
            layer.approvedLength -
            (previousLayer?.approvedLength || 0);

        return {
            ...layer,
            weeklyLength,
            weeklyKm: weeklyLength / 1000
        };
    });

    const totalWeeklyLength = layers.reduce(
        (sum, layer) => sum + layer.weeklyLength,
        0
    );

    return {
        packageId: current.packageId,
        packageName: current.packageName,
        packageLengthKm: current.packageLengthKm,
        weekStart,
        weekEnd: date,
        totalWeeklyKm: totalWeeklyLength / 1000,
        totalApprovedKm: current.totalApprovedKm,
        progressPercentage: current.progressPercentage,
        layers
    };
};

module.exports = {
    getAccessiblePackages,
    getRFIWhere,
    mergeIntervals,
    calculateLength,
    subtractIntervals,
    getPackageProgress,
    getMonthlyProgress,
    getStuckStretches,
    getChainageStrip,
    getScheduleDelay,
    getHistoricalProgress,
    getWeeklyProgress,
    
};
