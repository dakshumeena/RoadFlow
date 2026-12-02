const { Layer } = require("../models");
const sequelize = require("../config/database");
const { createAuditLog } = require("../services/auditService");

const createLayer = async (req, res) => {
    try {
        const { name, sequence } = req.body;

        const layer = await sequelize.transaction(
            async (transaction) => {

                const newLayer = await Layer.create({
                    name,
                    sequence
                }, { transaction });

                await createAuditLog({
                    userId: req.user.id,
                    action: "CREATE_LAYER",
                    entityType: "LAYER",
                    entityId: newLayer.id,
                    oldValue: null,
                    newValue: newLayer.toJSON(),
                    transaction
                });

                return newLayer;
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
            order: [["sequence", "ASC"]]
        });

        return res.status(200).json({
            count: layers.length,
            layers
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

module.exports = { createLayer, getLayers };