const { RFI, Approval, ApprovalRevocation } = require("../models");

const createRevisionDrafts = async (rfi, transaction) => {

    const decisions = await Approval.findAll({
        where: {
            rfiId: rfi.id
        },
        include: [{ model: ApprovalRevocation, as: "revocation" }],
        transaction
    });

    const revisions = [];

    for (const interval of decisions.filter(item => item.status === "REJECTED" || item.revocation)) {

        // Check if revision already exists
        const existingRevision = await RFI.findOne({
            where: {
                parentRfiId: rfi.id,
                startChainage: interval.startChainage,
                endChainage: interval.endChainage
            },
            transaction
        });

        if (existingRevision) {
            continue;
        }

        // Create revision draft
        const revisionRFI = await RFI.create({
            packageId: rfi.packageId,
            layerId: rfi.layerId,
            contractorId: rfi.contractorId,

            startChainage: interval.startChainage,
            endChainage: interval.endChainage,

            status: "DRAFT",

            revision: rfi.revision + 1,
            parentRfiId: rfi.id,

            remarks: `Rework required: ${interval.revocation?.reason || interval.remarks || "Inspection required"}`

        }, { transaction });

        revisions.push(revisionRFI);
    }

    return revisions;
};

module.exports = {
    createRevisionDrafts
};