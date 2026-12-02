const {
    Package,
    PackageMember,
    Layer,
    MonthlyPlan
} = require("../models");

const { Op } = require("sequelize");
const sequelize = require("../config/database");

const csv = require("csv-parser");
const { Readable } = require("stream");

const {
    createError,
    checkMembership
} = require("../services/rfi.service");

const {
    normalizeMonth,
    saveMonthlyPlan
} = require("../services/monthlyPlan.service");

const {
    createAuditLog
} = require("../services/auditService");

const handleError = (res, error) => {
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

const parseCSV = (buffer) => {
    return new Promise((resolve, reject) => {
        const rows = [];

        const parser = csv({
            strict: true,
            mapHeaders: ({ header }) =>
                header.replace(/^\uFEFF/, "").trim().toLowerCase()
        });

        Readable.from([buffer])
            .pipe(parser)
            .on("data", row => rows.push(row))
            .on("end", () => resolve(rows))
            .on("error", error => {
                reject(createError(error.message, 400));
            });
    });
};

const createMonthlyPlan = async (req, res) => {
    try {
        const plan = await sequelize.transaction(
            async transaction => {
                return saveMonthlyPlan(
                    req.body,
                    req.user,
                    transaction
                );
            }
        );

        return res.status(200).json({
            message: "Monthly plan saved successfully",
            plan
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getMonthlyPlans = async (req, res) => {
    try {
        const { packageId, layerId, month } = req.query;

        const where = {};

        if (packageId) where.packageId = packageId;
        if (layerId) where.layerId = layerId;
        if (month) where.month = normalizeMonth(month);

        if (req.user.role !== "ADMIN") {
            if (packageId) {
                await checkMembership(
                    packageId,
                    req.user.id
                );
            } else {
                const memberships =
                    await PackageMember.findAll({
                        where: { userId: req.user.id }
                    });

                where.packageId = {
                    [Op.in]: memberships.map(m => m.packageId)
                };
            }
        }

        const plans = await MonthlyPlan.findAll({
            where,
            include: [
                {
                    model: Package,
                    attributes: ["id", "name", "code"]
                },
                {
                    model: Layer,
                    attributes: ["id", "name"]
                }
            ],
            order: [["month", "ASC"]]
        });

        return res.status(200).json({
            count: plans.length,
            plans
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getMonthlyPlanById = async (req, res) => {
    try {
        const plan = await MonthlyPlan.findByPk(req.params.id);

        if (!plan) {
            throw createError("Monthly plan not found", 404);
        }

        if (req.user.role !== "ADMIN") {
            await checkMembership(
                plan.packageId,
                req.user.id
            );
        }

        return res.status(200).json({ plan });

    } catch (error) {
        return handleError(res, error);
    }
};

const updateMonthlyPlan = async (req, res) => {
    try {
        const plan = await sequelize.transaction(
            async transaction => {
                const existing = await MonthlyPlan.findByPk(
                    req.params.id,
                    { transaction }
                );

                if (!existing) {
                    throw createError(
                        "Monthly plan not found",
                        404
                    );
                }

                const pkg = await Package.findByPk(
                    existing.packageId,
                    {
                        transaction,
                        lock: transaction.LOCK.UPDATE
                    }
                );

                if (!pkg) {
                    throw createError("Package not found", 404);
                }

                const current = await MonthlyPlan.findByPk(
                    existing.id,
                    {
                        transaction,
                        lock: transaction.LOCK.UPDATE
                    }
                );

                if (!current) {
                    throw createError(
                        "Monthly plan not found",
                        404
                    );
                }

                return saveMonthlyPlan({
                    packageId: current.packageId,
                    layerId: current.layerId,
                    month: current.month,
                    plannedLength: req.body.plannedLength
                }, req.user, transaction);
            }
        );

        return res.status(200).json({
            message: "Monthly plan updated successfully",
            plan
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const deleteMonthlyPlan = async (req, res) => {
    try {
        await sequelize.transaction(async transaction => {
            const existing = await MonthlyPlan.findByPk(
                req.params.id,
                { transaction }
            );

            if (!existing) {
                throw createError(
                    "Monthly plan not found",
                    404
                );
            }

            const pkg = await Package.findByPk(
                existing.packageId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE
                }
            );

            if (!pkg) {
                throw createError("Package not found", 404);
            }

            const plan = await MonthlyPlan.findByPk(
                existing.id,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE
                }
            );

            if (!plan) {
                throw createError(
                    "Monthly plan not found",
                    404
                );
            }

            if (req.user.role !== "ADMIN") {
                await checkMembership(
                    plan.packageId,
                    req.user.id,
                    transaction
                );
            }

            const oldValue = plan.toJSON();

            await plan.destroy({ transaction });

            await createAuditLog({
                userId: req.user.id,
                action: "DELETE_MONTHLY_PLAN",
                entityType: "MONTHLY_PLAN",
                entityId: oldValue.id,
                oldValue,
                newValue: null,
                transaction
            });
        });

        return res.status(200).json({
            message: "Monthly plan deleted successfully"
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const uploadMonthlyPlans = async (req, res) => {
    try {
        if (!req.file) {
            throw createError("CSV file is required", 400);
        }

        const rows = await parseCSV(req.file.buffer);

        if (rows.length === 0 || rows.length > 5000) {
            throw createError("Invalid number of CSV rows", 400);
        }

        const plans = await sequelize.transaction(
            async transaction => {
                const prepared = [];
                const seen = new Set();

                for (let i = 0; i < rows.length; i++) {
                    const row = rows[i];

                    const {
                        package_code,
                        layer,
                        month,
                        planned_km
                    } = row;

                    if (
                        !package_code?.trim() ||
                        !layer?.trim() ||
                        !month?.trim() ||
                        !planned_km?.trim()
                    ) {
                        throw createError(
                            `Missing fields in CSV row ${i + 2}`,
                            400
                        );
                    }

                    const pkg = await Package.findOne({
                        where: {
                            code: package_code.trim()
                        },
                        transaction
                    });

                    if (!pkg) {
                        throw createError(
                            `Package not found in row ${i + 2}`,
                            404
                        );
                    }

                    const layerRecord = await Layer.findOne({
                        where: { name: layer.trim() },
                        transaction
                    });

                    if (!layerRecord) {
                        throw createError(
                            `Layer not found in row ${i + 2}`,
                            404
                        );
                    }

                    const normalizedMonth =
                        normalizeMonth(month.trim());

                    const km = Number(planned_km);

                    if (!Number.isFinite(km) || km < 0) {
                        throw createError(
                            `Invalid planned_km in row ${i + 2}`,
                            400
                        );
                    }

                    const plannedLength = Math.round(km * 1000);

                    const key =
                        `${pkg.id}-${layerRecord.id}-${normalizedMonth}`;

                    if (seen.has(key)) {
                        throw createError(
                            `Duplicate monthly plan in row ${i + 2}`,
                            400
                        );
                    }

                    seen.add(key);

                    prepared.push({
                        packageId: pkg.id,
                        layerId: layerRecord.id,
                        month: normalizedMonth,
                        plannedLength
                    });
                }

                prepared.sort((a, b) =>
                    a.packageId - b.packageId ||
                    a.layerId - b.layerId ||
                    a.month.localeCompare(b.month)
                );

                const saved = [];

                for (const data of prepared) {
                    saved.push(
                        await saveMonthlyPlan(
                            data,
                            req.user,
                            transaction
                        )
                    );
                }

                return saved;
            }
        );

        return res.status(200).json({
            message: "Monthly plans uploaded successfully",
            count: plans.length,
            plans
        });

    } catch (error) {
        return handleError(res, error);
    }
};

module.exports = {
    createMonthlyPlan,
    getMonthlyPlans,
    getMonthlyPlanById,
    updateMonthlyPlan,
    deleteMonthlyPlan,
    uploadMonthlyPlans
};