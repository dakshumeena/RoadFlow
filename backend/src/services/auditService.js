const { AuditLog } = require("../models");

const createAuditLog = async ({
    userId,
    action,
    entityType,
    entityId,
    oldValue = null,
    newValue = null,
    transaction
}) => {

    if (!transaction) {
        throw new Error("Audit logging requires a transaction");
    }

    return await AuditLog.create({
        userId,
        action,
        entityType,
        entityId,
        oldValue,
        newValue
    }, {
        transaction
    });
};

module.exports = { createAuditLog };