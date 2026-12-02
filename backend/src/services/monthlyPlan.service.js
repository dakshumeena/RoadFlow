const { Op } = require("sequelize");

const {
    Package,
    Layer,
    MonthlyPlan
} = require("../models");

const {
    createError,
    checkMembership
} = require("./rfi.service");

const { createAuditLog } = require("./auditService");

const normalizeMonth = (value) => {
    if (
        typeof value !== "string" ||
        !/^\d{4}-(0[1-9]|1[0-2])(-01)?$/.test(value)
    ) {
        throw createError("Invalid month format", 400);
    }

    return value.slice(0, 7) + "-01";
};

const validatePlan = async (data, user, transaction) => {
    const {
        packageId,
        layerId,
        plannedLength
    } = data;

    const month = normalizeMonth(data.month);

    if (
        !Number.isSafeInteger(plannedLength) ||
        plannedLength < 0
    ) {
        throw createError("Invalid planned length", 400);
    }

    const pkg = await Package.findByPk(packageId, {
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    if (!pkg) {
        throw createError("Package not found", 404);
    }

    if (user.role !== "ADMIN") {
        await checkMembership(pkg.id, user.id, transaction);
    }

    const layer = await Layer.findByPk(layerId, {
        transaction
    });

    if (!layer) {
        throw createError("Layer not found", 404);
    }

    const startMonth = String(pkg.startDate).slice(0, 7);
    const endMonth = String(pkg.endDate).slice(0, 7);

    if (
        month.slice(0, 7) < startMonth ||
        month.slice(0, 7) > endMonth
    ) {
        throw createError(
            "Plan month is outside package dates",
            400
        );
    }

    const existingTotal = await MonthlyPlan.sum(
        "plannedLength",
        {
            where: {
                packageId,
                layerId,
                month: {
                    [Op.ne]: month
                }
            },
            transaction
        }
    );

    const packageLength =
        pkg.endChainage - pkg.startChainage;

    if (
        Number(existingTotal || 0) + plannedLength >
        packageLength
    ) {
        throw createError(
            "Total planned length exceeds package length",
            400
        );
    }

    return {
        packageId: pkg.id,
        layerId: layer.id,
        month,
        plannedLength
    };
};

const saveMonthlyPlan = async (
    data,
    user,
    transaction
) => {
    const validated = await validatePlan(
        data,
        user,
        transaction
    );

    let plan = await MonthlyPlan.findOne({
        where: {
            packageId: validated.packageId,
            layerId: validated.layerId,
            month: validated.month
        },
        transaction
    });

    const oldValue = plan ? plan.toJSON() : null;

    const action = plan
        ? "UPDATE_MONTHLY_PLAN"
        : "CREATE_MONTHLY_PLAN";

    if (plan) {
        await plan.update(validated, { transaction });
    } else {
       plan = await MonthlyPlan.create({
    ...validated,
    createdBy: user.id
}, { transaction });
    }

    await createAuditLog({
        userId: user.id,
        action,
        entityType: "MONTHLY_PLAN",
        entityId: plan.id,
        oldValue,
        newValue: plan.toJSON(),
        transaction
    });

    return plan;
};

module.exports = {
    normalizeMonth,
    validatePlan,
    saveMonthlyPlan
};