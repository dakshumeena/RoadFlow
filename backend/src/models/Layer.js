const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Layer = sequelize.define("Layer", {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true
    },
    sequence: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
        validate: {
            min: 1
        }
    }
}, {
    tableName: "layers",
    timestamps: true
});

module.exports = Layer;