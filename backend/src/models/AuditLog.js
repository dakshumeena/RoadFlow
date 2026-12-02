const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const AuditLog = sequelize.define("AuditLog", {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },

    userId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    action: {
        type: DataTypes.STRING,
        allowNull: false
    },

    entityType: {
        type: DataTypes.STRING,
        allowNull: false
    },

    entityId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    oldValue: {
        type: DataTypes.JSON,
        allowNull: true
    },

    newValue: {
        type: DataTypes.JSON,
        allowNull: true
    }

}, {
    tableName: "audit_logs",
    timestamps: true,
    updatedAt: false
});

module.exports = AuditLog;