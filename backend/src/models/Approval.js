const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Approval = sequelize.define("Approval", {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },

    rfiId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    engineerId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    startChainage: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
            min: 0
        }
    },

    endChainage: {
        type: DataTypes.INTEGER,
        allowNull: false
    },

    status: {
        type: DataTypes.ENUM("APPROVED", "REJECTED"),
        allowNull: false
    },

    remarks: {
        type: DataTypes.TEXT
    }

}, {
    tableName: "approvals",
    timestamps: true,

    validate: {
        validChainage() {
            if (this.endChainage <= this.startChainage) {
                throw new Error(
                    "Invalid chainage range"
                );
            }
        }
    }
});

module.exports = Approval;