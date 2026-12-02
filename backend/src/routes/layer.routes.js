const express = require("express");
const router = express.Router();

const { 
    createLayer,
    getLayers 
} = require("../controllers/layer.controller");

const  authenticate  = require("../middleware/auth.middleware");
const  authorize  = require("../middleware/role.middleware");

router.post("/", authenticate, authorize("ADMIN"), createLayer);

router.get("/", authenticate, getLayers);

module.exports = router;