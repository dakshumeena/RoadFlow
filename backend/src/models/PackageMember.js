const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const PackageMember = sequelize.define("PackageMember", {
    userId: {
        type: DataTypes.INTEGER,
        primaryKey: true
    },
    packageId: {
        type: DataTypes.INTEGER,
        primaryKey: true
    }
}, {
    tableName: "package_members",
    timestamps: true
});

module.exports = PackageMember;