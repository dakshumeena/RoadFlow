const express = require("express");
const router = express.Router();

const { login } = require("../controllers/auth.controller");
const authenticate = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");

router.post("/login", login);
router.get("/me", authenticate, (req, res) => {
    res.status(200).json({
        message: "Authenticated successfully",
        user: req.user
    });
});
router.get(
    "/admin-test",
    authenticate,
    authorize("ADMIN"),
    (req, res) => {
        res.status(200).json({
            message: "Admin access granted"
        });
    }
);

module.exports = router;