const express = require("express");
const router = express.Router();

const authenticate  = require("../middleware/auth.middleware");
const  authorize  = require("../middleware/role.middleware");

const {
    createPackage,
    getAllPackages,
    getPackageById,
    updatePackage,
    deletePackage,
    addPackageMember,
    getPackageMembers,
    removePackageMember
} = require("../controllers/package.controller");

router.use(authenticate);

router.post("/", authorize("ADMIN"), createPackage);

router.get("/", getAllPackages);

router.get("/:id", getPackageById);

router.patch("/:id", authorize("ADMIN"), updatePackage);

router.put("/:id", authorize("ADMIN"), updatePackage);

router.delete("/:id", authorize("ADMIN"), deletePackage);

router.post(
    "/:id/members",
    authorize("ADMIN"),
    addPackageMember
);

router.get("/:id/members", getPackageMembers);

router.delete(
    "/:id/members/:userId",
    authorize("ADMIN"),
    removePackageMember
);

module.exports = router;