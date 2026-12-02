const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

module.exports = sequelize.define("ApprovalRevocation", {
    approvalId: { type: DataTypes.INTEGER, primaryKey: true },
    engineerId: { type: DataTypes.INTEGER, allowNull: false },
    reason: { type: DataTypes.TEXT, allowNull: false }
}, {
    tableName: "approval_revocations",
    updatedAt: false
});
