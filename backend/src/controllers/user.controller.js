const bcrypt = require("bcrypt");
const { User, RFI, Approval, ApprovalRevocation, MonthlyPlan, AuditLog, PackageMember } = require("../models");
const { Op } = require("sequelize");
const sequelize = require("../config/database");

const {
    createAuditLog
} = require("../services/auditService");

const safeUser = (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive
});
const createUser = async (req, res) => {
    try {
        const { name, email, password, confirmPassword, role } = req.body || {};

        if (!name || !email || !password || !role) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        const allowedRoles = [
            "ADMIN",
            "MANAGER",
            "ENGINEER",
            "CONTRACTOR"
        ];

        if (!allowedRoles.includes(role)) {
            return res.status(400).json({
                message: "Invalid role"
            });
        }

        if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({
                message: "Password must have at least 8 characters and at most 72 bytes"
            });
        }

        if (confirmPassword !== undefined && confirmPassword !== password) {
            return res.status(400).json({ message: "Passwords do not match" });
        }

        const existingUser = await User.findOne({
            where: { email }
        });

        if (existingUser) {
            return res.status(409).json({
                message: "Email already exists"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

      const user = await sequelize.transaction(
    async (transaction) => {

        const newUser = await User.create({
            name,
            email,
            password: hashedPassword,
            role,
            isActive: true
        }, { transaction });

        await createAuditLog({
            userId: req.user.id,
            action: "CREATE_USER",
            entityType: "USER",
            entityId: newUser.id,
            oldValue: null,
            newValue: safeUser(newUser),
            transaction
        });

        return newUser;
    }
);

        return res.status(201).json({
            message: "User created successfully",
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                isActive: user.isActive
            }
        });

    } catch (error) {
        console.error(error);

        if (error.name === "SequelizeUniqueConstraintError") {
            return res.status(409).json({
                message: "Email already exists"
            });
        }

        if (error.name === "SequelizeValidationError") {
            return res.status(400).json({
                message: "Invalid user details"
            });
        }

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const getAllUsers = async (req, res) => {
    try {
        const { search, role, isActive } = req.query;

        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 10);

        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                message: "Invalid pagination parameters"
            });
        }

        const offset = (page - 1) * limit;

        const where = {};

        // Search by name or email
        if (search) {
            where[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } }
            ];
        }

        // Filter by role
        if (role) {
            where.role = role;
        }

        // Filter by active status
        if (isActive !== undefined) {
            if (!["true", "false"].includes(isActive)) {
                return res.status(400).json({
                    message: "Invalid active status"
                });
            }

            where.isActive = isActive === "true";
        }

        const { count, rows } = await User.findAndCountAll({
            where,
            attributes: { exclude: ["password"] },
            limit,
            offset,
            order: [["createdAt", "DESC"], ["id", "DESC"]]
        });

        return res.status(200).json({
            message: "Users fetched successfully",
            users: rows,
            pagination: {
                totalUsers: count,
                currentPage: page,
                totalPages: Math.ceil(count / limit),
                limit
            }
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const getUserById = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid user ID"
            });
        }

        const user = await User.findByPk(id, {
            attributes: { exclude: ["password"] }
        });

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        return res.status(200).json({
            message: "User fetched successfully",
            user
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const updateUser = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid user ID"
            });
        }

        const { name, email, role, password, confirmPassword } = req.body || {};

        const user = await User.findByPk(id);

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        const updates = {};

        // Update name
        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim()) {
                return res.status(400).json({
                    message: "Invalid name"
                });
            }

            updates.name = name.trim();
        }

        // Update email
        if (email !== undefined) {
            if (typeof email !== "string" || !email.trim()) {
                return res.status(400).json({
                    message: "Invalid email"
                });
            }

            const existingUser = await User.findOne({
                where: {
                    email: email.trim(),
                    id: { [Op.ne]: id }
                }
            });

            if (existingUser) {
                return res.status(409).json({
                    message: "Email already exists"
                });
            }

            updates.email = email.trim();
        }

        // Update role
        if (role !== undefined) {
            const allowedRoles = [
                "ADMIN",
                "MANAGER",
                "ENGINEER",
                "CONTRACTOR"
            ];

            if (!allowedRoles.includes(role)) {
                return res.status(400).json({
                    message: "Invalid role"
                });
            }

            // Prevent admin from changing their own role
            if (req.user.id === id && role !== user.role) {
                return res.status(403).json({
                    message: "You cannot change your own role"
                });
            }

            updates.role = role;
        }

        const changingPassword = password !== undefined || confirmPassword !== undefined;
        if (changingPassword) {
            if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
                return res.status(400).json({ message: "Password must have at least 8 characters and at most 72 bytes" });
            }
            if (confirmPassword !== password) {
                return res.status(400).json({ message: "Passwords do not match" });
            }
            updates.password = await bcrypt.hash(password, 10);
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                message: "No valid fields to update"
            });
        }

        await sequelize.transaction(async (transaction) => {

    await user.reload({
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    if (
        req.user.id === id &&
        updates.role !== undefined &&
        updates.role !== user.role
    ) {
        const error = new Error(
            "You cannot change your own role"
        );
        error.statusCode = 403;
        throw error;
    }

    const oldValue = safeUser(user);

    await user.update(updates, { transaction });

    await createAuditLog({
        userId: req.user.id,
        action: "UPDATE_USER",
        entityType: "USER",
        entityId: user.id,
        oldValue,
        newValue: safeUser(user),
        transaction
    });
    if (changingPassword) {
        await createAuditLog({
            userId: req.user.id,
            action: "RESET_USER_PASSWORD",
            entityType: "USER",
            entityId: user.id,
            oldValue: null,
            newValue: { passwordReset: true },
            transaction
        });
    }
});

        return res.status(200).json({
            message: changingPassword ? "User updated and password reset" : "User updated successfully",
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                isActive: user.isActive
            }
        });

    } catch (error) {
        console.error(error);
        if (error.statusCode) {
    return res.status(error.statusCode).json({
        message: error.message
    });
}

        if (error.name === "SequelizeUniqueConstraintError") {
            return res.status(409).json({
                message: "Email already exists"
            });
        }

        if (error.name === "SequelizeValidationError") {
            return res.status(400).json({
                message: "Invalid user details"
            });
        }

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const updateUserStatus = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { isActive } = req.body || {};

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid user ID"
            });
        }

        if (typeof isActive !== "boolean") {
            return res.status(400).json({
                message: "isActive must be a boolean"
            });
        }

        const user = await User.findByPk(id);

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        // Prevent admin from disabling their own account
        if (req.user.id === id && isActive === false) {
            return res.status(403).json({
                message: "You cannot disable your own account"
            });
        }

       await sequelize.transaction(async (transaction) => {

    await user.reload({
        transaction,
        lock: transaction.LOCK.UPDATE
    });

    const oldValue = safeUser(user);

    await user.update(
        { isActive },
        { transaction }
    );

    await createAuditLog({
        userId: req.user.id,
        action: isActive
            ? "ENABLE_USER"
            : "DISABLE_USER",
        entityType: "USER",
        entityId: user.id,
        oldValue,
        newValue: safeUser(user),
        transaction
    });
});

        return res.status(200).json({
            message: isActive
                ? "User enabled successfully"
                : "User disabled successfully",
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                isActive: user.isActive
            }
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

const deleteUser = async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: "Invalid user ID" });
    if (id === req.user.id) return res.status(403).json({ message: "You cannot remove your own account" });
    try {
        await sequelize.transaction(async transaction => {
            const user = await User.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!user) throw Object.assign(new Error("User not found"), { statusCode: 404 });
            const references = [
                [RFI, { [Op.or]: [{ contractorId: id }, { engineerId: id }] }],
                [Approval, { engineerId: id }], [ApprovalRevocation, { engineerId: id }],
                [MonthlyPlan, { createdBy: id }], [AuditLog, { userId: id }]
            ];
            for (const [model, where] of references) {
                if (await model.count({ where, transaction })) {
                    throw Object.assign(new Error("This user has project or audit history. Disable the account to remove access."), { statusCode: 409 });
                }
            }
            const oldValue = safeUser(user);
            await PackageMember.destroy({ where: { userId: id }, transaction });
            await user.destroy({ transaction });
            await createAuditLog({ userId: req.user.id, action: "DELETE_USER", entityType: "USER",
                entityId: id, oldValue, newValue: null, transaction });
        });
        return res.json({ message: "User removed" });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
        if (error.name === "SequelizeForeignKeyConstraintError") return res.status(409).json({ message: "This user has project history. Disable the account instead." });
        return res.status(500).json({ message: "Unable to remove user" });
    }
};
module.exports = {
    deleteUser,
    createUser,
    getAllUsers,
    getUserById,
    updateUser,
    updateUserStatus
};