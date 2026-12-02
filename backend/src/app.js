const express = require("express");
const cors = require("cors");
const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const packageRoutes = require("./routes/package.routes");
const layerRoutes = require("./routes/layer.routes");
const rfiRoutes = require("./routes/rfi.routes");
const auditRoutes = require("./routes/audit.routes");




const monthlyPlanRoutes = require(
    "./routes/monthlyPlan.Routes"
);

const dashboardRoutes = require(
    "./routes/dashboard.Routes"
);

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({
    origin: "http://localhost:5173"
}));

app.get("/", (req, res) => {
    res.json({
        message: "RoadFlow API is running"
    });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/packages", packageRoutes);
app.use("/api/layers", layerRoutes);
app.use("/api/rfis", rfiRoutes);
app.use("/api/audit-logs", auditRoutes);

app.use("/api/monthly-plans", monthlyPlanRoutes);

app.use("/api/dashboard", dashboardRoutes);

module.exports = app;