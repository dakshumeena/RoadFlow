const {
    Package,
    PackageMember,
    User,
    RFI,
    MonthlyPlan
} = require("../models");

const { Op } = require("sequelize");
const sequelize = require("../config/database");
const { createAuditLog } = require("../services/auditService");

const {
    createError,
    checkMembership
} = require("../services/rfi.service");

const handleError = (res, error) => {
    if (error.statusCode) {
        return res.status(error.statusCode).json({
            message: error.message
        });
    }

    if (error.name === "SequelizeUniqueConstraintError") {
        return res.status(409).json({
            message: "Record already exists"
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

const logPackage = async (
    req,
    action,
    entityId,
    oldValue,
    newValue,
    transaction
) => {
    await createAuditLog({
        userId: req.user.id,
        action,
        entityType: "PACKAGE",
        entityId,
        oldValue,
        newValue,
        transaction
    });
};

const findPackage = async (id, transaction) => {
    const pkg = await Package.findByPk(id, {
        transaction,
        ...(transaction ? { lock: transaction.LOCK.UPDATE } : {})
    });

    if (!pkg) {
        throw createError("Package not found", 404);
    }

    return pkg;
};

const validatePackage = (data) => {
    if (
        typeof data.name !== "string" ||
        !data.name.trim() ||
        typeof data.code !== "string" ||
        !data.code.trim() ||
        !Number.isInteger(data.startChainage) ||
        !Number.isInteger(data.endChainage) ||
        data.startChainage < 0 ||
        data.endChainage <= data.startChainage
    ) {
        throw createError("Invalid package details", 400);
    }

    const start = new Date(data.startDate);
    const end = new Date(data.endDate);

    if (
        !data.startDate ||
        !data.endDate ||
        isNaN(start.getTime()) ||
        isNaN(end.getTime()) ||
        end < start
    ) {
        throw createError("Invalid package dates", 400);
    }
};

const createPackage = async (req, res) => {
    try {
        const {
            name,
            code,
            startChainage,
            endChainage,
            startDate,
            endDate
        } = req.body;

        const data = {
            name,
            code,
            startChainage,
            endChainage,
            startDate,
            endDate
        };

        validatePackage(data);

        const pkg = await sequelize.transaction(
            async transaction => {
                const newPackage = await Package.create(
                    data,
                    { transaction }
                );

                await logPackage(
                    req,
                    "CREATE_PACKAGE",
                    newPackage.id,
                    null,
                    newPackage.toJSON(),
                    transaction
                );

                return newPackage;
            }
        );

        return res.status(201).json({
            message: "Package created successfully",
            package: pkg
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getAllPackages = async (req, res) => {
    try {
        const where = {};

        if (req.user.role !== "ADMIN") {
            const memberships = await PackageMember.findAll({
                where: { userId: req.user.id }
            });

            where.id = {
                [Op.in]: memberships.map(m => m.packageId)
            };
        }

        const packages = await Package.findAll({
            where,
            order: [["createdAt", "DESC"]]
        });

        return res.status(200).json({
            count: packages.length,
            packages
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getPackageById = async (req, res) => {
    try {
        const pkg = await findPackage(req.params.id);

        if (req.user.role !== "ADMIN") {
            await checkMembership(pkg.id, req.user.id);
        }

        return res.status(200).json({
            package: pkg
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const updatePackage = async (req, res) => {
    try {
        const pkg = await sequelize.transaction(
            async transaction => {
                const existing = await findPackage(
                    req.params.id,
                    transaction
                );

                const oldValue = existing.toJSON();

                const {
                    name = existing.name,
                    code = existing.code,
                    startChainage = existing.startChainage,
                    endChainage = existing.endChainage,
                    startDate = existing.startDate,
                    endDate = existing.endDate
                } = req.body;

                const data = {
                    name,
                    code,
                    startChainage,
                    endChainage,
                    startDate,
                    endDate
                };

                validatePackage(data);

                const rfiCount = await RFI.count({
                    where: { packageId: existing.id },
                    transaction
                });

                const planCount = await MonthlyPlan.count({
                    where: { packageId: existing.id },
                    transaction
                });

                if (
                    (rfiCount > 0 || planCount > 0) &&
                    (
                        startChainage !== existing.startChainage ||
                        endChainage !== existing.endChainage ||
                        startDate !== existing.startDate ||
                        endDate !== existing.endDate
                    )
                ) {
                    throw createError(
                        "Cannot change package boundaries or dates after work or planning has started",
                        409
                    );
                }

                await existing.update(data, { transaction });

                await logPackage(
                    req,
                    "UPDATE_PACKAGE",
                    existing.id,
                    oldValue,
                    existing.toJSON(),
                    transaction
                );

                return existing;
            }
        );

        return res.status(200).json({
            message: "Package updated successfully",
            package: pkg
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const deletePackage = async (req, res) => {
    try {
        await sequelize.transaction(async transaction => {
            const pkg = await findPackage(
                req.params.id,
                transaction
            );

            const rfiCount = await RFI.count({
                where: { packageId: pkg.id },
                transaction
            });

            const planCount = await MonthlyPlan.count({
                where: { packageId: pkg.id },
                transaction
            });

            if (rfiCount > 0 || planCount > 0) {
                throw createError(
                    "Cannot delete package containing RFIs or monthly plans",
                    409
                );
            }

            const oldValue = pkg.toJSON();

            const members = await PackageMember.findAll({
                where: { packageId: pkg.id },
                transaction
            });

            for (const member of members) {
                await logPackage(
                    req,
                    "REMOVE_PACKAGE_MEMBER",
                    pkg.id,
                    member.toJSON(),
                    null,
                    transaction
                );
            }

            await PackageMember.destroy({
                where: { packageId: pkg.id },
                transaction
            });

            await pkg.destroy({ transaction });

            await logPackage(
                req,
                "DELETE_PACKAGE",
                oldValue.id,
                oldValue,
                null,
                transaction
            );
        });

        return res.status(200).json({
            message: "Package deleted successfully"
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const addPackageMember = async (req, res) => {
    try {
        const { userId } = req.body;

        const member = await sequelize.transaction(
            async transaction => {
                const pkg = await findPackage(
                    req.params.id,
                    transaction
                );

                const user = await User.findByPk(userId, {
                    transaction
                });

                if (!user) {
                    throw createError("User not found", 404);
                }

                if (!["CONTRACTOR", "ENGINEER", "MANAGER"]
                    .includes(user.role)) {
                    throw createError(
                        "Invalid package member role",
                        400
                    );
                }

                const existing = await PackageMember.findOne({
                    where: {
                        packageId: pkg.id,
                        userId
                    },
                    transaction
                });

                if (existing) {
                    throw createError(
                        "User is already assigned to this package",
                        409
                    );
                }

                const newMember = await PackageMember.create({
                    packageId: pkg.id,
                    userId
                }, { transaction });

                await logPackage(
                    req,
                    "ADD_PACKAGE_MEMBER",
                    pkg.id,
                    null,
                    newMember.toJSON(),
                    transaction
                );

                return newMember;
            }
        );

        return res.status(201).json({
            message: "Package member added successfully",
            member
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getPackageMembers = async (req, res) => {
    try {
        const pkg = await findPackage(req.params.id);

        if (req.user.role !== "ADMIN") {
            await checkMembership(pkg.id, req.user.id);
        }

        const memberships = await PackageMember.findAll({
            where: { packageId: pkg.id }
        });

        const members = await User.findAll({
            where: {
                id: {
                    [Op.in]: memberships.map(m => m.userId)
                }
            },
            attributes: ["id", "name", "email", "role"]
        });

        return res.status(200).json({
            count: members.length,
            members
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const removePackageMember = async (req, res) => {
    try {
        await sequelize.transaction(async transaction => {
            const pkg = await findPackage(
                req.params.id,
                transaction
            );

            const member = await PackageMember.findOne({
                where: {
                    packageId: pkg.id,
                    userId: req.params.userId
                },
                transaction
            });

            if (!member) {
                throw createError("Member not found", 404);
            }

            const activeRFIs = await RFI.count({
                where: {
                    packageId: pkg.id,
                    status: {
                        [Op.in]: [
                            "DRAFT",
                            "SUBMITTED",
                            "SCHEDULED",
                            "INSPECTED"
                        ]
                    },
                    [Op.or]: [
                        { contractorId: member.userId },
                        { engineerId: member.userId }
                    ]
                },
                transaction
            });

            if (activeRFIs > 0) {
                throw createError(
                    "Member has active RFIs in this package",
                    409
                );
            }

            const oldValue = member.toJSON();

            await member.destroy({ transaction });

            await logPackage(
                req,
                "REMOVE_PACKAGE_MEMBER",
                pkg.id,
                oldValue,
                null,
                transaction
            );
        });

        return res.status(200).json({
            message: "Package member removed successfully"
        });

    } catch (error) {
        return handleError(res, error);
    }
};

module.exports = {
    createPackage,
    getAllPackages,
    getPackageById,
    updatePackage,
    deletePackage,
    addPackageMember,
    getPackageMembers,
    removePackageMember
};