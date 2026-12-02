const express = require("express");
const router = express.Router();

const  authenticate  = require("../middleware/auth.middleware");
const authorize  = require("../middleware/role.middleware");
const { uploadCSV } = require("../middleware/upload.middleware");

const {
    createMonthlyPlan,
    getMonthlyPlans,
    getMonthlyPlanById,
    updateMonthlyPlan,
    deleteMonthlyPlan,
    uploadMonthlyPlans
} = require("../controllers/monthlyPlan.Controller");

router.use(authenticate);

router.post(
    "/upload",
    authorize("ADMIN", "MANAGER"),
    uploadCSV,
    uploadMonthlyPlans
);

router.post(
    "/",
    authorize("ADMIN", "MANAGER"),
    createMonthlyPlan
);

router.get("/", getMonthlyPlans);

router.get("/:id", getMonthlyPlanById);

router.patch(
    "/:id",
    authorize("ADMIN", "MANAGER"),
    updateMonthlyPlan
);

router.delete(
    "/:id",
    authorize("ADMIN", "MANAGER"),
    deleteMonthlyPlan
);

module.exports = router;