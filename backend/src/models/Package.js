const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Package = sequelize.define("Package", {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    code: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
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
    startDate: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    endDate: {
        type: DataTypes.DATEONLY,
        allowNull: false
    }
}, {
    tableName: "packages",
    timestamps: true,
    validate: {
        validChainage() {
            if (this.endChainage <= this.startChainage) {
                throw new Error("Invalid chainage range");
            }
        },
        validDates() {
            if (this.endDate < this.startDate) {
                throw new Error("Invalid date range");
            }
        }
    }
});

module.exports = Package;