require("dotenv").config();

const bcrypt = require("bcrypt");
const { sequelize, User } = require("../models");

const seedContractor = async () => {
    try {
        await sequelize.authenticate();

        const hashedPassword = await bcrypt.hash(
            "Contractor@123", 10
        );

        await User.findOrCreate({
            where: {
                email: "contractor@roadflow.com"
            },
            defaults: {
                name: "Test Contractor",
                password: hashedPassword,
                role: "CONTRACTOR",
                isActive: true
            }
        });

        console.log("Contractor created successfully");

    } catch (error) {
        console.log(error);
    } finally {
        await sequelize.close();
    }
};

seedContractor();