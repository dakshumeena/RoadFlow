const express = require("express");
const router = express.Router();

const {
    createRFI,
    getAllRFIs,
    getRFIById,
    updateRFI,
    deleteRFI,
    submitRFI,
    scheduleInspection,
    completeInspection,
    approveRFI,
    getRFIApprovals,
    revokeApproval,
    generateRevisions,
    getRFIRevisions
} = require("../controllers/rfi.controller");

const 
    authenticate
 = require("../middleware/auth.middleware");

const 
    authorize
 = require("../middleware/role.middleware");


// Create RFI
router.post(
    "/",
    authenticate,
    authorize("CONTRACTOR"),
    createRFI
);


// Get all RFIs
router.get(
    "/",
    authenticate,
    authorize(
        "ADMIN",
        "CONTRACTOR",
        "ENGINEER",
        "MANAGER"
    ),
    getAllRFIs
);


// Get RFI by ID
router.get(
    "/:id",
    authenticate,
    authorize(
        "ADMIN",
        "CONTRACTOR",
        "ENGINEER",
        "MANAGER"
    ),
    getRFIById
);


// Update draft
router.patch(
    "/:id",
    authenticate,
    authorize("CONTRACTOR"),
    updateRFI
);


// Delete draft
router.delete(
    "/:id",
    authenticate,
    authorize("CONTRACTOR"),
    deleteRFI
);


// Submit RFI
router.post(
    "/:id/submit",
    authenticate,
    authorize("CONTRACTOR"),
    submitRFI
);


// Schedule inspection
router.post(
    "/:id/schedule",
    authenticate,
    authorize("ENGINEER"),
    scheduleInspection
);


// Complete inspection
router.post(
    "/:id/inspect",
    authenticate,
    authorize("ENGINEER"),
    completeInspection
);


// Approval workflow
router.post(
    "/:id/approve",
    authenticate,
    authorize("ENGINEER"),
    approveRFI
);


// Get approval history
router.get(
    "/:id/approvals",
    authenticate,
    authorize(
        "ADMIN",
        "CONTRACTOR",
        "ENGINEER",
        "MANAGER"
    ),
    getRFIApprovals
);
router.post("/:id/approvals/:approvalId/revoke", authenticate, authorize("ENGINEER"), revokeApproval);
// Generate missing revision drafts
router.post(
    "/:id/revisions",
    authenticate,
    authorize("CONTRACTOR"),
    generateRevisions
);


// Get revision history
router.get(
    "/:id/revisions",
    authenticate,
    authorize(
        "ADMIN",
        "CONTRACTOR",
        "ENGINEER",
        "MANAGER"
    ),
    getRFIRevisions
);

module.exports = router;
