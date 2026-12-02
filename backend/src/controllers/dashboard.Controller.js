const { RFI } = require("../models");

const {
    getAccessiblePackages,
    getRFIWhere,
    getPackageProgress,
    getMonthlyProgress,
    getStuckStretches,
    getChainageStrip,
    getScheduleDelay,
    getHistoricalProgress,
    getWeeklyProgress
} = require("../services/progress.service");

const {
    generateWeeklyProgressPDF
} = require("../services/pdf.service");

const handleError = (res, error) => {
    if (error.statusCode) {
        return res.status(error.statusCode).json({
            message: error.message
        });
    }

    console.error(error);

    return res.status(500).json({
        message: "Internal server error"
    });
};

const getDashboardOverview = async (req, res) => {
    try {
        const packages = await getAccessiblePackages(
            req.user,
            req.query.packageId
        );

        const packageIds = packages.map(pkg => pkg.id);

        const rfis = await RFI.findAll({
            where: getRFIWhere(req.user, packageIds),
            raw: true
        });

        const rfiCounts = {
            DRAFT: 0,
            SUBMITTED: 0,
            SCHEDULED: 0,
            INSPECTED: 0,
            APPROVED: 0,
            PARTIALLY_APPROVED: 0,
            REJECTED: 0
        };

        for (const rfi of rfis) {
            if (Object.hasOwn(rfiCounts, rfi.status)) {
                rfiCounts[rfi.status]++;
            }
        }

        const packageProgress = [];

        for (const pkg of packages) {
            packageProgress.push(
                await getPackageProgress(pkg, req.user)
            );
        }

        const totalWorkLength = packageProgress.reduce(
            (sum, pkg) => sum + pkg.totalWorkLength,
            0
        );

        const totalApprovedLength = packageProgress.reduce(
            (sum, pkg) => sum + pkg.totalApprovedLength,
            0
        );

        const totalPlannedToDate = packageProgress.reduce(
            (sum, pkg) => sum + pkg.totalPlannedToDate,
            0
        );

        const totalApprovedToDate = packageProgress.reduce(
            (sum, pkg) => sum + pkg.totalApprovedToDate,
            0
        );

        const progressPercentage = totalWorkLength > 0
            ? Number(
                (
                    totalApprovedLength /
                    totalWorkLength * 100
                ).toFixed(2)
            )
            : 0;

        const response = {
            role: req.user.role,

            summary: {
                totalPackages: packages.length,
                totalRFIs: rfis.length,
                pendingRFIs:
                    rfiCounts.SUBMITTED +
                    rfiCounts.SCHEDULED +
                    rfiCounts.INSPECTED,
                totalWorkLength,
                totalApprovedLength,
                totalPlannedToDate,
                totalApprovedToDate,
                progressPercentage,
                scheduleVariance:
                    totalApprovedToDate - totalPlannedToDate
            },

            rfiCounts,
            packages: packageProgress
        };

        if (req.user.role === "CONTRACTOR") {
            response.draftRFIs = rfis.filter(
                rfi => rfi.status === "DRAFT"
            );

            response.revisionDrafts = rfis.filter(rfi =>
                rfi.status === "DRAFT" &&
                rfi.parentRfiId !== null
            );
        }

        if (req.user.role === "ENGINEER") {
            response.pendingScheduling = rfis.filter(
                rfi => rfi.status === "SUBMITTED"
            );

            response.upcomingInspections = rfis.filter(rfi =>
                rfi.status === "SCHEDULED" &&
                rfi.engineerId === req.user.id
            );

            response.pendingApprovals = rfis.filter(rfi =>
                rfi.status === "INSPECTED" &&
                rfi.engineerId === req.user.id
            );
        }

        if (["MANAGER", "ADMIN"].includes(req.user.role)) {
            response.behindSchedulePackages =
                packageProgress.filter(
                    pkg => pkg.scheduleVariance < 0
                );

            response.stuckStretches = [];

            for (const pkg of packages) {
                const stuck = await getStuckStretches(
                    pkg,
                    req.user
                );

                response.stuckStretches.push(...stuck);
            }
        }

        return res.status(200).json(response);

    } catch (error) {
        return handleError(res, error);
    }
};

const getAllPackageProgress = async (req, res) => {
    try {
        const packages = await getAccessiblePackages(
            req.user,
            req.query.packageId
        );

        const progress = [];

        for (const pkg of packages) {
            progress.push(
                await getPackageProgress(pkg, req.user)
            );
        }

        return res.status(200).json({
            count: progress.length,
            progress
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getPackageProgressById = async (req, res) => {
    try {
        const [pkg] = await getAccessiblePackages(
            req.user,
            req.params.packageId
        );

        const progress = await getPackageProgress(
            pkg,
            req.user
        );

        return res.status(200).json({ progress });

    } catch (error) {
        return handleError(res, error);
    }
};

const getMonthlyProgressReport = async (req, res) => {
    try {
        const [pkg] = await getAccessiblePackages(
            req.user,
            req.params.packageId
        );

        const progress = await getMonthlyProgress(
            pkg,
            req.user,
            req.query.layerId
        );

        return res.status(200).json({
            packageId: pkg.id,
            packageName: pkg.name,
            progress
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getStuckStretchesReport = async (req, res) => {
    try {
        const thresholdDays = Number(
            req.query.days || 30
        );

        if (
            !Number.isInteger(thresholdDays) ||
            thresholdDays < 1 ||
            thresholdDays > 3650
        ) {
            return res.status(400).json({
                message: "Invalid days threshold"
            });
        }

        const packages = await getAccessiblePackages(
            req.user,
            req.query.packageId
        );

        const stretches = [];

        for (const pkg of packages) {
            const result = await getStuckStretches(
                pkg,
                req.user,
                thresholdDays
            );

            stretches.push(...result);
        }

        stretches.sort(
            (a, b) => b.ageDays - a.ageDays
        );

        return res.status(200).json({
            thresholdDays,
            count: stretches.length,
            stretches
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getChainageStripReport = async (req, res) => {
    try {
        const [pkg] = await getAccessiblePackages(
            req.user,
            req.params.packageId
        );

        const layers = await getChainageStrip(
            pkg,
            req.user,
            req.query.layerId
        );

        return res.status(200).json({
            packageId: pkg.id,
            packageName: pkg.name,
            startChainage: pkg.startChainage,
            endChainage: pkg.endChainage,
            layers
        });

    } catch (error) {
        return handleError(res, error);
    }
};

const getScheduleDelayReport = async (req, res) => {
    try {
        const packages = await getAccessiblePackages(
            req.user,
            req.query.packageId
        );

        const report = [];

        for (const pkg of packages) {
            const layers = await getScheduleDelay(
                pkg,
                req.user
            );

            report.push({
                packageId: pkg.id,
                packageName: pkg.name,
                maxDelayDays: Math.max(
                    0,
                    ...layers.map(layer => layer.delayDays)
                ),
                layers
            });
        }

        return res.status(200).json({
            count: report.length,
            report
        });

    } catch (error) {
        return handleError(res, error);
    }
};
const getHistoricalProgressReport = async (req, res) => {
    try {console.log("Authenticated user:", req.user);
        const { packageId, date } = req.query;

        if (!packageId) {
            return res.status(400).json({
                message: "Package ID is required"
            });
        }

        const packages = await getAccessiblePackages(
            req.user,
            packageId
        );

        const result = await getHistoricalProgress(
            packages[0],
            req.user,
            date
        );

        return res.status(200).json(result);

    } catch (error) {
        return handleError(res, error);
    }
};
const downloadWeeklyProgressPDF = async (req, res) => {
    try {
        const { packageId, date } = req.query;

        if (!packageId) {
            return res.status(400).json({
                message: "Package ID is required"
            });
        }

        const packages = await getAccessiblePackages(
            req.user,
            packageId
        );

        const pkg = packages[0];

        const report = await getWeeklyProgress(
            pkg,
            req.user,
            date
        );

        res.setHeader(
            "Content-Type",
            "application/pdf"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="weekly-progress-${pkg.id}-${date}.pdf"`
        );

        generateWeeklyProgressPDF(report, res);

    } catch (error) {
        if (res.headersSent) {
            return res.destroy(error);
        }

        res.removeHeader("Content-Disposition");
        res.removeHeader("Content-Type");

        return handleError(res, error);
    }
};
module.exports = {
    getDashboardOverview,
    getAllPackageProgress,
    getPackageProgressById,
    getMonthlyProgressReport,
    getStuckStretchesReport,
    getChainageStripReport,
    getScheduleDelayReport,
    getHistoricalProgressReport,
    downloadWeeklyProgressPDF
};
