const sequelize = require("../config/database");

const {
    RFI,
    Package,
    PackageMember
} = require("../models");


// Custom HTTP error
const createError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};


// Check package membership
const checkMembership = async (
    packageId,
    userId,
    transaction
) => {
    const membership = await PackageMember.findOne({
        where: {
            packageId,
            userId
        },
        transaction
    });

    if (!membership) {
        throw createError(
            "You are not assigned to this package",
            403
        );
    }
};


// Check contractor ownership
const checkOwnership = (rfi, userId) => {
    if (rfi.contractorId !== userId) {
        throw createError(
            "You do not own this RFI",
            403
        );
    }
};


// Check assigned engineer
const checkEngineer = (rfi, userId) => {
    if (rfi.engineerId !== userId) {
        throw createError(
            "You are not the assigned engineer",
            403
        );
    }
};


// Check required status
const checkStatus = (rfi, status) => {
    if (rfi.status !== status) {
        throw createError(
            `RFI must have ${status} status`,
            409
        );
    }
};


// Transaction with package and RFI row locking
const withRFITransaction = async (id, callback) => {

    return sequelize.transaction(async transaction => {

        const existingRFI = await RFI.findByPk(id, {
            attributes: ["id", "packageId"],
            transaction
        });

        if (!existingRFI) {
            throw createError("RFI not found", 404);
        }

        // Serialize workflow changes within a package
        const pkg = await Package.findByPk(
            existingRFI.packageId,
            {
                transaction,
                lock: transaction.LOCK.UPDATE
            }
        );

        if (!pkg) {
            throw createError("Package not found", 404);
        }

        // Lock and read latest RFI state
        const rfi = await RFI.findByPk(id, {
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        if (!rfi) {
            throw createError("RFI not found", 404);
        }

        return callback(rfi, pkg, transaction);
    });
};


module.exports = {
    createError,
    checkMembership,
    checkOwnership,
    checkEngineer,
    checkStatus,
    withRFITransaction
};