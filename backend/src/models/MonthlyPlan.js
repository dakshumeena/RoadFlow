const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const MonthlyPlan = sequelize.define("MonthlyPlan", {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },

    packageId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    layerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    month: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        validate: {
            firstDay(value) {
                if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(value)) {
                    throw new Error(
                        "Month must use YYYY-MM-01 format"
                    );
                }
            }
        }
    },

    plannedLength: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
            min: 0
        }
    },

    createdBy: {
        type: DataTypes.INTEGER,
        allowNull: false
    }

}, {
    tableName: "monthly_plans",
    timestamps: true,

    indexes: [
        {
            unique: true,
            fields: ["packageId", "layerId", "month"]
        }
    ]
});

module.exports = MonthlyPlan;