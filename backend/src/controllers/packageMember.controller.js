const { Package, User, PackageMember } = require("../models");

const assignMember = async (req, res) => {
    try {
        const { id } = req.params;
        const { userId } = req.body;

        if (!userId) {
            return res.status(400).json({
                message: "User ID is required"
            });
        }

        const packageData = await Package.findByPk(id);

        if (!packageData) {
            return res.status(404).json({
                message: "Package not found"
            });
        }

        const user = await User.findByPk(userId);

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        const existingMember = await PackageMember.findOne({
            where: {
                packageId: id,
                userId
            }
        });

        if (existingMember) {
            return res.status(409).json({
                message: "User already assigned to this package"
            });
        }

        const member = await PackageMember.create({
            packageId: id,
            userId
        });

        return res.status(201).json({
            message: "User assigned successfully",
            member
        });

    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            return res.status(409).json({
                message: "User already assigned to this package"
            });
        }

        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const getPackageMembers = async (req, res) => {
    try {
        const { id } = req.params;

        const packageData = await Package.findByPk(id);

        if (!packageData) {
            return res.status(404).json({
                message: "Package not found"
            });
        }

        if (req.user.role !== "ADMIN") {
            const membership = await PackageMember.findOne({
                where: {
                    packageId: id,
                    userId: req.user.id
                }
            });

            if (!membership) {
                return res.status(403).json({
                    message: "Access denied"
                });
            }
        }

        const members = await PackageMember.findAll({
            where: {
                packageId: id
            },
            include: [
                {
                    model: User,
                    attributes: ["id", "name", "email", "role"]
                }
            ]
        });

        return res.status(200).json({
            count: members.length,
            members
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
const removeMember = async (req, res) => {
    try {
        const { id, userId } = req.params;

        const membership = await PackageMember.findOne({
            where: {
                packageId: id,
                userId
            }
        });

        if (!membership) {
            return res.status(404).json({
                message: "Package member not found"
            });
        }

        await membership.destroy();

        return res.status(200).json({
            message: "Member removed successfully"
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

module.exports = {
    assignMember,
    getPackageMembers,
    removeMember
};