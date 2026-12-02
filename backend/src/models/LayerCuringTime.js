const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

module.exports = sequelize.define("LayerCuringTime", {
    layerId: {
        type: DataTypes.INTEGER,
        primaryKey: true
    },
    hours: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
            isInt: true,
            min: 0,
            max: 2147483647
        }
    }
}, {
    tableName: "layer_curing_times",
    timestamps: false
});
