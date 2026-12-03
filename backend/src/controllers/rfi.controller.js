const {
    RFI,
    Package,
    PackageMember,
    Layer,
    User,
    Approval,
    ApprovalRevocation
} = require("../models");
const { markRFIRisks } = require("../services/approval-risk.service");
const {
    createRevisionDrafts
} = require("../services/revision.service");


const { Op } = require("sequelize");
const sequelize = require("../config/database");

const {
    createAuditLog
} = require("../services/auditService");

const {
    validateChainage,
    validateMinimumRFILength,
    validatePreviousLayer,
    validateOverlap
} = require("../services/chainage.service");

const {
    createError,
    checkMembership,
    checkOwnership,
    checkEngineer,
    checkStatus,
    withRFITransaction
} = require("../services/rfi.service");

const logRFI = async (
    req,
    action,
    rfi,
    oldValue,
    transaction
) => {
    await createAuditLog({
        userId: req.user.id,
        action,
        entityType: "RFI",
        entityId: rfi.id,
        oldValue,
        newValue: rfi.toJSON(),
        transaction
    });
};
const createRFI = async (req, res) => {
    try {
        const {
            packageId,
            layerId,
            startChainage,
            endChainage,
            remarks
        } = req.body;

        const contractorId = req.user.id;

        // 1. Validate required fields
        if (
            !packageId ||
            !layerId ||
            startChainage == null ||
            endChainage == null
        ) {
            return res.status(400).json({
                message: "Required fields are missing"
            });
        }

        // 2. Check package existence
        const pkg = await Package.findByPk(packageId);

        if (!pkg) {
            return res.status(404).json({
                message: "Package not found"
            });
        }

        // 3. Check contractor package membership
        const membership = await PackageMember.findOne({
            where: {
                packageId,
                userId: contractorId
            }
        });

        if (!membership) {
            return res.status(403).json({
                message: "You are not assigned to this package"
            });
        }

        // 4. Check layer existence
        const layer = await Layer.findByPk(layerId);

        if (!layer) {
            return res.status(404).json({
                message: "Layer not found"
            });
        }

        // 5. Validate chainage
        if (
            !Number.isInteger(startChainage) ||
            !Number.isInteger(endChainage) ||
            startChainage < 0 ||
            endChainage <= startChainage
        ) {
            return res.status(400).json({
                message: "Invalid chainage range"
            });
        }

        // 6. Check package chainage boundaries
        if (
            startChainage < pkg.startChainage ||
            endChainage > pkg.endChainage
        ) {
            return res.status(400).json({
                message: "Chainage is outside package boundaries"
            });
        }

        const rfi = await sequelize.transaction(
    async (transaction) => {

        // Serialize the short-gap check with approval and revocation changes.
        await Package.findByPk(packageId, { transaction, lock: transaction.LOCK.UPDATE });
        try {
            await validateMinimumRFILength({ packageId, layerId, startChainage, endChainage }, transaction);
        } catch (error) {
            if (error.name.startsWith("Sequelize")) throw error;
            throw createError(error.message);
        }

        const newRFI = await RFI.create({
            packageId,
            layerId,
            contractorId,
            startChainage,
            endChainage,
            remarks,
            status: "DRAFT"
        }, { transaction });

        await logRFI(
            req,
            "CREATE_RFI",
            newRFI,
            null,
            transaction
        );

        return newRFI;
    }
);

        return res.status(201).json({
            message: "RFI draft created successfully",
            rfi
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const getAllRFIs = async (req, res) => {
    try {
        const userId = req.user.id;
        const role = req.user.role;

        let where = {};

        // Package-level access control
        if (role !== "ADMIN") {
            const memberships = await PackageMember.findAll({
                where: { userId }
            });

            const packageIds = memberships.map(
                member => member.packageId
            );

            where.packageId = {
                [Op.in]: packageIds
            };
        }

        // Contractor can view their own RFIs
        if (role === "CONTRACTOR") {
            where.contractorId = userId;
        }

        // Engineers and managers cannot view drafts
        if (role === "ENGINEER" || role === "MANAGER") {
            where.status = {
                [Op.ne]: "DRAFT"
            };
        }

        const rfis = await RFI.findAll({
            where,
            include: [
                {
                    model: Package,
                    attributes: ["id", "name", "code"]
                },
                {
                    model: Layer,
                    attributes: ["id", "name"]
                },
                {
                    model: User,
                    as: "contractor",
                    attributes: ["id", "name", "email"]
                },
                {
                    model: User,
                    as: "engineer",
                    attributes: ["id", "name", "email"]
                }
            ],
            order: [["createdAt", "DESC"]]
        });

        return res.status(200).json({
            message: "RFIs fetched successfully",
            count: rfis.length,
            rfis: await markRFIRisks(rfis)
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const getRFIById = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const role = req.user.role;

        // 1. Find RFI
        const rfi = await RFI.findByPk(id, {
            include: [
                {
                    model: Package,
                    attributes: ["id", "name", "code"]
                },
                {
                    model: Layer,
                    attributes: ["id", "name"]
                },
                {
                    model: User,
                    as: "contractor",
                    attributes: ["id", "name", "email"]
                },
                {
                    model: User,
                    as: "engineer",
                    attributes: ["id", "name", "email"]
                }
            ]
        });

        if (!rfi) {
            return res.status(404).json({
                message: "RFI not found"
            });
        }

        // 2. Check package membership
        if (role !== "ADMIN") {
            const membership = await PackageMember.findOne({
                where: {
                    packageId: rfi.packageId,
                    userId
                }
            });

            if (!membership) {
                return res.status(403).json({
                    message: "You are not assigned to this package"
                });
            }
        }

        // 3. Check contractor ownership
        if (
            role === "CONTRACTOR" &&
            rfi.contractorId !== userId
        ) {
            return res.status(403).json({
                message: "You cannot access this RFI"
            });
        }

        // 4. Restrict draft access
        if (
            (role === "ENGINEER" || role === "MANAGER") &&
            rfi.status === "DRAFT"
        ) {
            return res.status(403).json({
                message: "You cannot access draft RFIs"
            });
        }

        // 5. Return RFI details
        return res.status(200).json({
            message: "RFI fetched successfully",
            rfi: (await markRFIRisks([rfi]))[0]
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const handleRFIError = (res, error) => {
    if (error.statusCode) {
        return res.status(error.statusCode).json({
            message: error.message
        });
    }

    if (error.name === "SequelizeValidationError") {
        return res.status(400).json({
            message: error.message
        });
    }

    console.error(error);

    return res.status(500).json({
        message: "Internal server error"
    });
};
const updateRFI = async (req, res) => {
    try {
        const updatedRFI = await withRFITransaction(
            req.params.id,
            async (rfi, pkg, transaction) => {

                await checkMembership(
                    rfi.packageId,
                    req.user.id,
                    transaction
                );

                checkOwnership(rfi, req.user.id);
                checkStatus(rfi, "DRAFT");

                const {
                    layerId = rfi.layerId,
                    startChainage = rfi.startChainage,
                    endChainage = rfi.endChainage,
                    remarks = rfi.remarks
                } = req.body;

                // NEW: Protect revision RFI
                if (rfi.parentRfiId !== null) {

                    if (
                        layerId !== rfi.layerId ||
                        startChainage !== rfi.startChainage ||
                        endChainage !== rfi.endChainage
                    ) {
                        throw createError(
                            "Cannot change layer or chainage of a revision RFI"
                        );
                    }
                }

                const layer = await Layer.findByPk(
                    layerId,
                    { transaction }
                );

                if (!layer) {
                    throw createError(
                        "Layer not found",
                        404
                    );
                }

               try {
    validateChainage(
        startChainage,
        endChainage,
        pkg
    );

    await validateMinimumRFILength({ packageId: rfi.packageId, layerId, startChainage, endChainage }, transaction);

} catch (error) {
    if (error.name.startsWith("Sequelize")) throw error;
    throw createError(error.message);
}

             const oldValue = rfi.toJSON();

await rfi.update({
    layerId,
    startChainage,
    endChainage,
    remarks
}, { transaction });

await logRFI(
    req,
    "UPDATE_RFI",
    rfi,
    oldValue,
    transaction
);

return rfi;
            }
        );

        return res.status(200).json({
            message: "RFI updated successfully",
            rfi: updatedRFI
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const deleteRFI = async (req, res) => {
    try {
        await withRFITransaction(
            req.params.id,
            async (rfi, pkg, transaction) => {

                await checkMembership(
                    rfi.packageId,
                    req.user.id,
                    transaction
                );

                checkOwnership(rfi, req.user.id);
                checkStatus(rfi, "DRAFT");
                if (rfi.parentRfiId !== null) {
    throw createError(
        "Revision drafts cannot be deleted",
        409
    );
}

               const oldValue = rfi.toJSON();

await rfi.destroy({ transaction });

await createAuditLog({
    userId: req.user.id,
    action: "DELETE_RFI",
    entityType: "RFI",
    entityId: rfi.id,
    oldValue,
    newValue: null,
    transaction
});
            }
        );

        return res.status(200).json({
            message: "RFI draft deleted successfully"
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const submitRFI = async (req, res) => {
    try {
        const submittedRFI = await withRFITransaction(
            req.params.id,
            async (rfi, pkg, transaction) => {

                await checkMembership(
                    rfi.packageId,
                    req.user.id,
                    transaction
                );

                checkOwnership(rfi, req.user.id);
                checkStatus(rfi, "DRAFT");

                try {
                    validateChainage(
                        rfi.startChainage,
                        rfi.endChainage,
                        pkg
                    );
                    await validateMinimumRFILength(rfi, transaction);
                    await validatePreviousLayer(
                        rfi,
                        transaction,
                        { enforceCuring: true }
                    );

                    await validateOverlap(
                        rfi,
                        transaction
                    );

                } catch (error) {
                    if (error.name.startsWith("Sequelize")) {
                        throw error;
                    }

                    throw createError(error.message);
                }

               const oldValue = rfi.toJSON();

await rfi.update({
    status: "SUBMITTED",
    submittedAt: new Date()
}, { transaction });

await logRFI(
    req,
    "SUBMIT_RFI",
    rfi,
    oldValue,
    transaction
);

return rfi;
            }
        );

        return res.status(200).json({
            message: "RFI submitted successfully",
            rfi: submittedRFI
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const scheduleInspection = async (req, res) => {
    try {
        const { scheduledAt } = req.body;

        if (
            typeof scheduledAt !== "string" ||
            !scheduledAt
        ) {
            throw createError(
                "Inspection date is required"
            );
        }

        const scheduledDate = new Date(scheduledAt);

        if (isNaN(scheduledDate.getTime())) {
            throw createError("Invalid inspection date");
        }

        if (scheduledDate <= new Date()) {
            throw createError(
                "Inspection date must be in the future"
            );
        }

        const scheduledRFI = await withRFITransaction(
            req.params.id,
            async (rfi, pkg, transaction) => {

                await checkMembership(
                    rfi.packageId,
                    req.user.id,
                    transaction
                );

                checkStatus(rfi, "SUBMITTED");

                const oldValue = rfi.toJSON();

await rfi.update({
    status: "SCHEDULED",
    scheduledAt: scheduledDate,
    engineerId: req.user.id
}, { transaction });

await logRFI(
    req,
    "SCHEDULE_RFI",
    rfi,
    oldValue,
    transaction
);

return rfi;
            }
        );

        return res.status(200).json({
            message: "Inspection scheduled successfully",
            rfi: scheduledRFI
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const completeInspection = async (req, res) => {
    try {
        const inspectedRFI = await withRFITransaction(
            req.params.id,
            async (rfi, pkg, transaction) => {

                await checkMembership(
                    rfi.packageId,
                    req.user.id,
                    transaction
                );

                checkEngineer(rfi, req.user.id);
                checkStatus(rfi, "SCHEDULED");

                if (
                    new Date() <
                    new Date(rfi.scheduledAt)
                ) {
                    throw createError(
                        "Scheduled inspection time has not arrived"
                    );
                }

                const oldValue = rfi.toJSON();

await rfi.update({
    status: "INSPECTED",
    inspectedAt: new Date()
}, { transaction });

await logRFI(
    req,
    "INSPECT_RFI",
    rfi,
    oldValue,
    transaction
);

return rfi;
            }
        );

        return res.status(200).json({
            message: "Inspection completed successfully",
            rfi: inspectedRFI
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const approveRFI = async (req, res) => {
    try {
        const { decisions } = req.body;

        if (
            !Array.isArray(decisions) ||
            decisions.length === 0
        ) {
            throw createError(
                "Inspection decisions are required"
            );
        }

        const result = await withRFITransaction(
            req.params.id,
            async (rfi, pkg, transaction) => {

                await checkMembership(
                    rfi.packageId,
                    req.user.id,
                    transaction
                );

                checkEngineer(rfi, req.user.id);
                checkStatus(rfi, "INSPECTED");

                // 1. Validate each decision
                for (const decision of decisions) {

                    if (
                        !decision ||
                        typeof decision !== "object"
                    ) {
                        throw createError(
                            "Invalid inspection decision"
                        );
                    }

                    const {
                        startChainage,
                        endChainage,
                        status,
                        remarks
                    } = decision;

                    if (
                        !["APPROVED", "REJECTED"]
                            .includes(status)
                    ) {
                        throw createError(
                            "Invalid approval status"
                        );
                    }

                    if (
                        !Number.isInteger(startChainage) ||
                        !Number.isInteger(endChainage) ||
                        endChainage <= startChainage
                    ) {
                        throw createError(
                            "Invalid approval chainage"
                        );
                    }

                    if (
                        startChainage < rfi.startChainage ||
                        endChainage > rfi.endChainage
                    ) {
                        throw createError(
                            "Approval is outside RFI boundaries"
                        );
                    }

                    if (
                        status === "REJECTED" &&
                        (
                            typeof remarks !== "string" ||
                            !remarks.trim()
                        )
                    ) {
                        throw createError(
                            "Rejection reason is required"
                        );
                    }
                }

                // 2. Sort decisions by start chainage
                const sorted = [...decisions].sort(
                    (a, b) =>
                        a.startChainage - b.startChainage
                );

                // 3. Validate complete range coverage
                let current = rfi.startChainage;

                for (const decision of sorted) {

                    if (decision.startChainage < current) {
                        throw createError(
                            "Approval ranges overlap"
                        );
                    }

                    if (decision.startChainage > current) {
                        throw createError(
                            "Gap found between approval ranges"
                        );
                    }

                    current = decision.endChainage;
                }

                if (current !== rfi.endChainage) {
                    throw createError(
                        "Decisions must cover the complete RFI range"
                    );
                }

                // 4. Recheck construction constraints
                try {
                    validateChainage(
                        rfi.startChainage,
                        rfi.endChainage,
                        pkg
                    );

                    await validatePreviousLayer(
                        rfi,
                        transaction
                    );

                    await validateOverlap(
                        rfi,
                        transaction
                    );

                } catch (error) {
                    if (error.name.startsWith("Sequelize")) {
                        throw error;
                    }

                    throw createError(error.message);
                }

                // 5. Calculate approved length
                let approvedLength = 0;

                for (const decision of sorted) {
                    if (decision.status === "APPROVED") {
                        approvedLength +=
                            decision.endChainage -
                            decision.startChainage;
                    }
                }

                const totalLength =
                    rfi.endChainage - rfi.startChainage;

                // 6. Calculate final RFI status
                let finalStatus;

                if (approvedLength === totalLength) {
                    finalStatus = "APPROVED";
                } else if (approvedLength === 0) {
                    finalStatus = "REJECTED";
                } else {
                    finalStatus = "PARTIALLY_APPROVED";
                }

                // 7. Create approval records
                const approvalData = sorted.map(item => ({
                    rfiId: rfi.id,
                    engineerId: req.user.id,
                    startChainage: item.startChainage,
                    endChainage: item.endChainage,
                    status: item.status,
                    remarks: item.remarks
                }));

                const approvals = await Approval.bulkCreate(
                    approvalData,
                    {
                        transaction,
                        validate: true
                    }
                );

                // 8. Update final RFI status
               const oldValue = rfi.toJSON();

await rfi.update({
    status: finalStatus
}, { transaction });

const revisions = await createRevisionDrafts(
    rfi,
    transaction
);

let action;

if (finalStatus === "APPROVED") {
    action = "APPROVE_RFI";
} else if (finalStatus === "REJECTED") {
    action = "REJECT_RFI";
} else {
    action = "PARTIAL_APPROVE_RFI";
}

await createAuditLog({
    userId: req.user.id,
    action,
    entityType: "RFI",
    entityId: rfi.id,
    oldValue,
    newValue: {
        ...rfi.toJSON(),
        approvals: approvals.map(
            approval => approval.toJSON()
        )
    },
    transaction
});

for (const revision of revisions) {
    await logRFI(
        req,
        "CREATE_REVISION",
        revision,
        null,
        transaction
    );
}

               return {
                  rfi,
                  approvals,
                  revisions,
                   totalLength,
                  approvedLength,
            rejectedLength: totalLength - approvedLength,

    approvalPercentage: Number(
        (
            approvedLength /
            totalLength * 100
        ).toFixed(2)
    )
};
            }
        );

        return res.status(200).json({
            message: "RFI approval processed successfully",
            ...result
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const getRFIApprovals = async (req, res) => {
    try {
        const rfi = await RFI.findByPk(req.params.id);

        if (!rfi) {
            throw createError("RFI not found", 404);
        }

        const userId = req.user.id;
        const role = req.user.role;

        if (role !== "ADMIN") {
            await checkMembership(
                rfi.packageId,
                userId
            );
        }

        if (role === "CONTRACTOR") {
            checkOwnership(rfi, userId);
        }

        if (
            ["ENGINEER", "MANAGER"].includes(role) &&
            rfi.status === "DRAFT"
        ) {
            throw createError(
                "You cannot access draft RFIs",
                403
            );
        }

        const approvals = await Approval.findAll({
            where: {
                rfiId: rfi.id
            },
            include: [{ model: ApprovalRevocation, as: "revocation" }],
            order: [["startChainage", "ASC"]]
        });

        return res.status(200).json({
            message: "Approvals fetched successfully",
            count: approvals.length,
            approvals
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const revokeApproval = async (req, res) => {
    try {
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        if (!reason || reason.length > 2000) {
            throw createError("Enter a revocation reason of up to 2000 characters");
        }

        const revocation = await withRFITransaction(req.params.id, async (rfi, pkg, transaction) => {
            await checkMembership(pkg.id, req.user.id, transaction);
            const approval = await Approval.findOne({
                where: { id: req.params.approvalId, rfiId: rfi.id },
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            if (!approval) throw createError("Approval not found", 404);
            if (approval.status !== "APPROVED") throw createError("Only approved stretches can be revoked", 409);
            if (await ApprovalRevocation.findByPk(approval.id, { transaction, lock: transaction.LOCK.UPDATE })) {
                throw createError("Approval has already been revoked", 409);
            }
            const record = await ApprovalRevocation.create({
                approvalId: approval.id,
                engineerId: req.user.id,
                reason
            }, { transaction });
            await createAuditLog({
                userId: req.user.id,
                action: "REVOKE_APPROVAL",
                entityType: "RFI",
                entityId: rfi.id,
                oldValue: approval.toJSON(),
                newValue: { ...approval.toJSON(), revocation: record.toJSON() },
                transaction
            });
            return record;
        });
        return res.status(201).json({ message: "Approval revoked", revocation });
    } catch (error) {
        return handleRFIError(res, error);
    }
};
const generateRevisions = async (req, res) => {
    try {

        const result = await withRFITransaction(
            req.params.id,
            async (rfi, pkg, transaction) => {

                await checkMembership(
                    rfi.packageId,
                    req.user.id,
                    transaction
                );

                checkOwnership(rfi, req.user.id);

                if (!["REJECTED", "PARTIALLY_APPROVED", "APPROVED"].includes(rfi.status)) {
                    throw createError("RFI has no rejected or revoked work", 409);
                }
                if (rfi.status === "APPROVED") {
                    const revoked = await Approval.findOne({
                        where: { rfiId: rfi.id },
                        include: [{ model: ApprovalRevocation, as: "revocation", required: true }],
                        transaction
                    });
                    if (!revoked) throw createError("RFI has no revoked work", 409);
                }

               const revisions = await createRevisionDrafts(
    rfi,
    transaction
);

for (const revision of revisions) {
    await logRFI(
        req,
        "CREATE_REVISION",
        revision,
        null,
        transaction
    );
}

return revisions;
            }
        );

        return res.status(200).json({
            message: result.length > 0
                ? "Revision drafts created successfully"
                : "Revision drafts already exist",

            count: result.length,
            revisions: result
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
const getRFIRevisions = async (req, res) => {
    try {

        const rfi = await RFI.findByPk(req.params.id);

        if (!rfi) {
            throw createError("RFI not found", 404);
        }

        const userId = req.user.id;
        const role = req.user.role;

        if (role !== "ADMIN") {
            await checkMembership(
                rfi.packageId,
                userId
            );
        }

        if (role === "CONTRACTOR") {
            checkOwnership(rfi, userId);
        }

        const where = {
            parentRfiId: rfi.id
        };

        if (["ENGINEER", "MANAGER"].includes(role)) {

            if (rfi.status === "DRAFT") {
                throw createError(
                    "You cannot access draft RFIs",
                    403
                );
            }

            where.status = {
                [Op.ne]: "DRAFT"
            };
        }

        const revisions = await RFI.findAll({
            where,
            order: [["createdAt", "ASC"]]
        });

        return res.status(200).json({
            message: "RFI revisions fetched successfully",
            originalRFI: rfi.rfiNumber,
            count: revisions.length,
            revisions: await markRFIRisks(revisions)
        });

    } catch (error) {
        return handleRFIError(res, error);
    }
};
module.exports = {
    createRFI,
    getAllRFIs,
    getRFIById,
    updateRFI,
    deleteRFI,
    submitRFI,
    scheduleInspection,
    completeInspection,
    approveRFI,
    getRFIApprovals,
    revokeApproval,
    generateRevisions,
    getRFIRevisions
};
