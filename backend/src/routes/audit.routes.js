const express = require("express");
const router = express.Router();

const  authenticate  = require("../middleware/auth.middleware");
const  authorize  = require("../middleware/role.middleware");

const {
    getAuditLogs,
    getAuditLogById
} = require("../controllers/audit.controller");

router.use(authenticate);
router.use(authorize("ADMIN"));

router.get("/", getAuditLogs);

router.get("/:id", getAuditLogById);

module.exports = router;