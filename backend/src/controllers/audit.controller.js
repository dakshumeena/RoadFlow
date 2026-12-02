const { AuditLog, User } = require("../models");
const { Op } = require("sequelize");

const getAuditLogs = async (req, res) => {
    try {
        const {
            entityType,
            entityId,
            action,
            userId,
            from,
            to
        } = req.query;

        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);

        if (
            !Number.isSafeInteger(page) ||
            !Number.isSafeInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                message: "Invalid pagination"
            });
        }

        const where = {};

        if (entityType) where.entityType = entityType;
        if (action) where.action = action;

        for (const [key, value] of Object.entries({
            entityId,
            userId
        })) {
            if (value !== undefined) {
                const id = Number(value);

                if (!Number.isInteger(id) || id < 1) {
                    return res.status(400).json({
                        message: `Invalid ${key}`
                    });
                }

                where[key] = id;
            }
        }

        if (from || to) {
            where.createdAt = {};

            if (from) {
                const date = new Date(from);

                if (isNaN(date.getTime())) {
                    return res.status(400).json({
                        message: "Invalid from date"
                    });
                }

                where.createdAt[Op.gte] = date;
            }

            if (to) {
                const date = new Date(to);

                if (isNaN(date.getTime())) {
                    return res.status(400).json({
                        message: "Invalid to date"
                    });
                }

                where.createdAt[Op.lte] = date;
            }
        }

        const { count, rows } = await AuditLog.findAndCountAll({
            where,
            limit,
            offset: (page - 1) * limit,
            order: [
                ["createdAt", "DESC"],
                ["id", "DESC"]
            ]
        });

        const users = await User.findAll({
            where: {
                id: {
                    [Op.in]: [...new Set(
                        rows.map(log => log.userId)
                    )]
                }
            },
            attributes: ["id", "name", "role"]
        });

        const userMap = new Map(
            users.map(user => [user.id, user.toJSON()])
        );

        const logs = rows.map(log => ({
            ...log.toJSON(),
            user: userMap.get(log.userId) || null
        }));

        return res.status(200).json({
            total: count,
            page,
            limit,
            totalPages: Math.ceil(count / limit),
            logs
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

const getAuditLogById = async (req, res) => {
    try {
        const log = await AuditLog.findByPk(req.params.id);

        if (!log) {
            return res.status(404).json({
                message: "Audit log not found"
            });
        }

        return res.status(200).json({ log });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

module.exports = {
    getAuditLogs,
    getAuditLogById
};