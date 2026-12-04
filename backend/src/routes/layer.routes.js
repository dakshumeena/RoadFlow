const express = require("express");
const router = express.Router();

const { 
    createLayer,
    getLayers,
    changeLayer,
    updateCuringTime
} = require("../controllers/layer.controller");

const  authenticate  = require("../middleware/auth.middleware");
const  authorize  = require("../middleware/role.middleware");

router.post("/", authenticate, authorize("ADMIN"), createLayer);

router.get("/", authenticate, getLayers);
router.patch("/:id/curing-time", authenticate, authorize("ADMIN"), updateCuringTime);

router.patch("/:id", authenticate, authorize("ADMIN"), changeLayer);
router.delete("/:id", authenticate, authorize("ADMIN"), changeLayer);

module.exports = router;
