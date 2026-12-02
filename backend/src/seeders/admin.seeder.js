require("dotenv").config();

const bcrypt = require("bcrypt");
const { sequelize, User } = require("../models");

const seedAdmin = async () => {
    try {
        await sequelize.authenticate();

        const existingAdmin = await User.findOne({
            where: {
                email: process.env.ADMIN_EMAIL
            }
        });

        if (existingAdmin) {
            console.log("Admin already exists");
            return;
        }

        const hashedPassword = await bcrypt.hash(
            process.env.ADMIN_PASSWORD,
            10
        );

        await User.create({
            name: process.env.ADMIN_NAME,
            email: process.env.ADMIN_EMAIL,
            password: hashedPassword,
            role: "ADMIN",
            isActive: true
        });

        console.log("Admin created successfully");

    } catch (error) {
        console.error("Seeder error:", error.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
};

seedAdmin();