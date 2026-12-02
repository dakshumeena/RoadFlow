const express = require("express");
const router = express.Router();

const  authenticate  = require("../middleware/auth.middleware");
const authorize  = require("../middleware/role.middleware");

router.use(authenticate);

const {
    getDashboardOverview,
    getAllPackageProgress,
    getPackageProgressById,
    getMonthlyProgressReport,
    getStuckStretchesReport,
    getChainageStripReport,
    getScheduleDelayReport,
    getHistoricalProgressReport,
    downloadWeeklyProgressPDF

} = require("../controllers/dashboard.Controller");


router.get(
    "/overview",
    getDashboardOverview
);

router.get(
    "/progress",
    getAllPackageProgress
);
router.get(
    "/progress/historical",
    getHistoricalProgressReport
);

router.get(
    "/progress/:packageId",
    getPackageProgressById
);

router.get(
    "/monthly-progress/:packageId",
    authorize("ADMIN", "MANAGER", "ENGINEER"),
    getMonthlyProgressReport
);

router.get(
    "/stuck-stretches",
    authorize("ADMIN", "MANAGER", "ENGINEER"),
    getStuckStretchesReport
);

router.get(
    "/chainage-strip/:packageId",
    getChainageStripReport
);

router.get(
    "/schedule-delay",
    authorize("ADMIN", "MANAGER"),
    getScheduleDelayReport
);

router.get(
    "/weekly-progress/pdf",
    downloadWeeklyProgressPDF
);

module.exports = router;