const { Op } = require("sequelize");
const { Approval, ApprovalRevocation, Layer, RFI } = require("../models");
const { getApprovedIntervals, getMissingIntervals, hasOverlap, mergeIntervals } = require("./chainage.service");

async function markRFIRisks(rfis) {
    if (!rfis.length) return [];

    const [layers, revoked, decisions] = await Promise.all([
        Layer.findAll({ attributes: ["id", "name", "sequence"], order: [["sequence", "ASC"]], raw: true }),
        Approval.findAll({
            attributes: ["startChainage", "endChainage"],
            include: [{
                model: ApprovalRevocation,
                as: "revocation",
                attributes: [],
                required: true
            }, {
                model: RFI,
                attributes: ["packageId", "layerId"],
                where: { packageId: { [Op.in]: [...new Set(rfis.map(rfi => rfi.packageId))] } }
            }]
        }),
        Approval.findAll({
            where: { rfiId: { [Op.in]: rfis.map(rfi => rfi.id) } },
            include: [{ model: ApprovalRevocation, as: "revocation" }]
        })
    ]);
    const sequence = new Map(layers.map(layer => [layer.id, layer.sequence]));
    const previousLayers = new Map(layers.slice(1).map((layer, index) => [layer.id, layers[index]]));
    const coverage = new Map();
    function approvedCoverage(packageId, layerId) {
        const key = `${packageId}:${layerId}`;
        if (!coverage.has(key)) coverage.set(key, getApprovedIntervals(packageId, layerId));
        return coverage.get(key);
    }
    const affected = await Promise.all(revoked.map(async approval => {
        const { packageId, layerId } = approval.RFI;
        return {
            packageId,
            sequence: sequence.get(layerId),
            ranges: getMissingIntervals(approval.startChainage, approval.endChainage,
                await approvedCoverage(packageId, layerId))
        };
    }));

    return Promise.all(rfis.map(async rfi => {
        const riskRanges = mergeIntervals(affected.filter(item =>
            item.packageId === rfi.packageId &&
            item.sequence < sequence.get(rfi.layerId)
        ).flatMap(item => item.ranges)
            .filter(range => hasOverlap(rfi.startChainage, rfi.endChainage, range.startChainage, range.endChainage))
            .map(range => ({
                startChainage: Math.max(rfi.startChainage, range.startChainage),
                endChainage: Math.min(rfi.endChainage, range.endChainage)
            })));
        const ownDecisions = decisions.filter(approval => approval.rfiId === rfi.id);
        const revokedRanges = mergeIntervals(ownDecisions.filter(approval => approval.revocation)
            .map(approval => ({ startChainage: approval.startChainage, endChainage: approval.endChainage })));
        const fullyRevoked = revokedRanges.length > 0 &&
            getMissingIntervals(rfi.startChainage, rfi.endChainage, revokedRanges).length === 0;
        const displayStatus = fullyRevoked ? "REVOKED" : revokedRanges.length ? "PARTIALLY_REVOKED" : rfi.status;
        const value = { ...(rfi.toJSON?.() ?? rfi), displayStatus, atRisk: riskRanges.length > 0, riskRanges };
        if (rfi.status !== "DRAFT") return value;

        const previous = previousLayers.get(rfi.layerId);
        const ranges = previous ? getMissingIntervals(rfi.startChainage, rfi.endChainage,
            await approvedCoverage(rfi.packageId, previous.id)) : [];
        return { ...value, missingPreviousLayer: ranges.length ? { name: previous.name, ranges } : null };
    }));
}

module.exports = { markRFIRisks };
