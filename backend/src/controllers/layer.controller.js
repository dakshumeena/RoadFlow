const { Layer, LayerCuringTime } = require("../models");
const sequelize = require("../config/database");
const { createAuditLog } = require("../services/auditService");

const validCuringHours = (hours) =>
    Number.isInteger(hours) && hours >= 0 && hours <= 2147483647;

const createLayer = async (req, res) => {
    try {
        const { name, sequence, curingHours = 0 } = req.body;
        if (!validCuringHours(curingHours)) {
            return res.status(400).json({ message: "Curing hours must be a non-negative integer within the supported range" });
        }

        const layer = await sequelize.transaction(
            async (transaction) => {

                const newLayer = await Layer.create({
                    name,
                    sequence
                }, { transaction });

                await LayerCuringTime.create({
                    layerId: newLayer.id,
                    hours: curingHours
                }, { transaction });

                const value = { ...newLayer.toJSON(), curingHours };
                await createAuditLog({
                    userId: req.user.id,
                    action: "CREATE_LAYER",
                    entityType: "LAYER",
                    entityId: newLayer.id,
                    oldValue: null,
                    newValue: value,
                    transaction
                });

                return value;
            }
        );

        return res.status(201).json({
            message: "Layer created successfully",
            layer
        });

    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            return res.status(409).json({
                message: "Layer name or sequence already exists"
            });
        }

        if (error.name === "SequelizeValidationError") {
            return res.status(400).json({
                message: error.message
            });
        }

        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

const getLayers = async (req, res) => {
    try {
        const layers = await Layer.findAll({
            include: [{ model: LayerCuringTime, as: "curingTime", attributes: ["hours"] }],
            order: [["sequence", "ASC"]]
        });

        return res.status(200).json({
            count: layers.length,
            layers: layers.map(layer => {
                const { curingTime, ...value } = layer.toJSON();
                return { ...value, curingHours: curingTime?.hours ?? 0 };
            })
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

const updateCuringTime = async (req, res) => {
    const { curingHours } = req.body;
    if (!validCuringHours(curingHours)) {
        return res.status(400).json({ message: "Curing hours must be a non-negative integer within the supported range" });
    }

    try {
        const layer = await sequelize.transaction(async transaction => {
            const existingLayer = await Layer.findByPk(req.params.id, {
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            if (!existingLayer) return null;

            const rule = await LayerCuringTime.findByPk(existingLayer.id, { transaction });
            const value = existingLayer.toJSON();
            if ((rule?.hours ?? 0) !== curingHours) {
                await LayerCuringTime.upsert({
                    layerId: existingLayer.id,
                    hours: curingHours
                }, { transaction });
                await createAuditLog({
                    userId: req.user.id,
                    action: "UPDATE_LAYER_CURING_TIME",
                    entityType: "LAYER",
                    entityId: existingLayer.id,
                    oldValue: { ...value, curingHours: rule?.hours ?? 0 },
                    newValue: { ...value, curingHours },
                    transaction
                });
            }
            return { ...value, curingHours };
        });

        if (!layer) return res.status(404).json({ message: "Layer not found" });
        return res.json({ message: "Curing time saved", layer });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: "Internal server error" });
    }
};

module.exports = { createLayer, getLayers, updateCuringTime };
