const express = require("express");
const router = express.Router();

const {
    deleteUser,
    createUser,
    getAllUsers,
    getUserById,
    updateUser,
    updateUserStatus
} = require("../controllers/user.controller");

const authenticate = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");

router.post(
    "/",
    authenticate,
    authorize("ADMIN"),
    createUser
);
router.get(
    "/",
    authenticate,
    authorize("ADMIN"),
    getAllUsers
);
router.get(
    "/:id",
    authenticate,
    authorize("ADMIN"),
    getUserById
);
router.patch(
    "/:id",
    authenticate,
    authorize("ADMIN"),
    updateUser
);
router.patch(
    "/:id/status",
    authenticate,
    authorize("ADMIN"),
    updateUserStatus
);
router.delete("/:id", authenticate, authorize("ADMIN"), deleteUser);
module.exports = router;