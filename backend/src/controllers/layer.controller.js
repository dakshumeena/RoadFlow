const { Op } = require("sequelize");
const { Layer, LayerCuringTime, Package, RFI, MonthlyPlan } = require("../models");
const sequelize = require("../config/database");
const { createAuditLog } = require("../services/auditService");

const validCuringHours = (hours) =>
    Number.isInteger(hours) && hours >= 0 && hours <= 2147483647;

const createLayer = async (req, res) => {
    try {
        const { name, sequence, curingHours = 0 } = req.body || {};
        if (typeof name !== "string" || !name.trim() || name.trim().length > 255 ||
            !Number.isInteger(sequence) || sequence < 1 || sequence > 2147483647) {
            return res.status(400).json({ message: "Enter a layer name and a positive whole-number sequence" });
        }
        if (!validCuringHours(curingHours)) {
            return res.status(400).json({ message: "Curing hours must be a non-negative integer within the supported range" });
        }

        const layer = await sequelize.transaction(
            async (transaction) => {

                await Package.findAll({ order: [["id", "ASC"]], transaction, lock: transaction.LOCK.UPDATE });
                const duplicate = await Layer.findOne({
                    where: { [Op.or]: [{ name: name.trim() }, { sequence }] }, transaction
                });
                if (duplicate) throw Object.assign(new Error("Layer name or sequence already exists"), { statusCode: 409 });
                const newLayer = await Layer.create({
                    name: name.trim(),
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
        if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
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


const changeLayer = async (req, res) => {
    const deleting = req.method === "DELETE";
    try {
        const result = await sequelize.transaction(async transaction => {
            await Package.findAll({ order: [["id", "ASC"]], transaction, lock: transaction.LOCK.UPDATE });
            const layers = await Layer.findAll({ order: [["sequence", "ASC"]], transaction, lock: transaction.LOCK.UPDATE });
            const layer = layers.find(item => item.id === Number(req.params.id));
            if (!layer) throw Object.assign(new Error("Layer not found"), { statusCode: 404 });
            const rule = await LayerCuringTime.findByPk(layer.id, { transaction });
            const oldValue = { ...layer.toJSON(), curingHours: rule?.hours ?? 0 };
            const { name = layer.name, sequence = layer.sequence, curingHours = oldValue.curingHours } = req.body || {};
            if (!deleting && (typeof name !== "string" || !name.trim() || name.trim().length > 255 ||
                !Number.isInteger(sequence) || sequence < 1 || sequence > 2147483647 || !validCuringHours(curingHours))) {
                throw Object.assign(new Error("Enter valid layer details and non-negative curing hours"), { statusCode: 400 });
            }
            if (!deleting && await Layer.findOne({
                where: { id: { [Op.ne]: layer.id }, [Op.or]: [{ name: name.trim() }, { sequence }] }, transaction
            })) throw Object.assign(new Error("Layer name or sequence already exists"), { statusCode: 409 });

            if (deleting || sequence !== layer.sequence) {
                const requests = await RFI.findAll({ attributes: ["layerId"], transaction });
                const after = layers.filter(item => !deleting || item.id !== layer.id)
                    .map(item => ({ id: item.id, sequence: item.id === layer.id ? sequence : item.sequence }))
                    .sort((a, b) => a.sequence - b.sequence);
                const previous = (list, id) => list[list.findIndex(item => item.id === id) - 1]?.id;
                if (requests.some(item => (deleting && item.layerId === layer.id) ||
                    previous(layers, item.layerId) !== previous(after, item.layerId))) {
                    throw Object.assign(new Error("This change would remove a layer used by RFIs or change their lower-layer dependency"), { statusCode: 409 });
                }
            }
            if (deleting) {
                if (await MonthlyPlan.count({ where: { layerId: layer.id }, transaction })) {
                    throw Object.assign(new Error("Remove this layer's monthly plans before deleting it"), { statusCode: 409 });
                }
                await LayerCuringTime.destroy({ where: { layerId: layer.id }, transaction });
                await layer.destroy({ transaction });
            } else {
                await layer.update({ name: name.trim(), sequence }, { transaction });
                await LayerCuringTime.upsert({ layerId: layer.id, hours: curingHours }, { transaction });
            }
            const newValue = deleting ? null : { ...layer.toJSON(), curingHours };
            await createAuditLog({ userId: req.user.id, action: deleting ? "DELETE_LAYER" : "UPDATE_LAYER",
                entityType: "LAYER", entityId: layer.id, oldValue, newValue, transaction });
            return newValue;
        });
        return res.json({ message: deleting ? "Layer deleted" : "Layer updated", layer: result });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
        if (error.name === "SequelizeUniqueConstraintError") return res.status(409).json({ message: "Layer name or sequence already exists" });
        if (error.name === "SequelizeForeignKeyConstraintError") return res.status(409).json({ message: "This layer is used by project records" });
        return res.status(500).json({ message: "Unable to save the layer change" });
    }
};

module.exports = { createLayer, getLayers, updateCuringTime, changeLayer };
