const sequelize = require("../config/database");

const User = require("./User");
const Package = require("./Package");
const PackageMember = require("./PackageMember");
const Layer = require("./Layer");
const LayerCuringTime = require("./LayerCuringTime");
const RFI = require("./RFI");
const Approval = require("./Approval");
const ApprovalRevocation = require("./ApprovalRevocation");
const MonthlyPlan = require("./MonthlyPlan");
const AuditLog = require("./AuditLog");

User.belongsToMany(Package, {
    through: PackageMember,
    foreignKey: "userId",
    otherKey: "packageId"
});

Package.belongsToMany(User, {
    through: PackageMember,
    foreignKey: "packageId",
    otherKey: "userId"
});

// Package and RFI
Package.hasMany(RFI, {
    foreignKey: "packageId"
});

RFI.belongsTo(Package, {
    foreignKey: "packageId"
});

// Layer and RFI
Layer.hasMany(RFI, {
    foreignKey: "layerId"
});

RFI.belongsTo(Layer, {
    foreignKey: "layerId"
});

Layer.hasOne(LayerCuringTime, {
    as: "curingTime",
    foreignKey: "layerId",
    onDelete: "CASCADE"
});

// Contractor and RFI
User.hasMany(RFI, {
    foreignKey: "contractorId",
    as: "contractorRFIs"
});

RFI.belongsTo(User, {
    foreignKey: "contractorId",
    as: "contractor"
});

// Engineer and RFI
User.hasMany(RFI, {
    foreignKey: "engineerId",
    as: "engineerRFIs"
});

RFI.belongsTo(User, {
    foreignKey: "engineerId",
    as: "engineer"
});

// RFI and Approval
RFI.hasMany(Approval, {
    foreignKey: "rfiId"
});

Approval.belongsTo(RFI, {
    foreignKey: "rfiId"
});

Approval.hasOne(ApprovalRevocation, {
    as: "revocation",
    foreignKey: "approvalId",
    onDelete: "RESTRICT"
});

User.hasMany(ApprovalRevocation, {
    foreignKey: "engineerId",
    onDelete: "RESTRICT"
});

// Engineer and Approval
User.hasMany(Approval, {
    foreignKey: "engineerId",
    as: "engineerApprovals"
});

Approval.belongsTo(User, {
    foreignKey: "engineerId",
    as: "engineer"
});

// Package and MonthlyPlan
Package.hasMany(MonthlyPlan, {
    foreignKey: "packageId"
});

MonthlyPlan.belongsTo(Package, {
    foreignKey: "packageId"
});

// Layer and MonthlyPlan
Layer.hasMany(MonthlyPlan, {
    foreignKey: "layerId"
});

MonthlyPlan.belongsTo(Layer, {
    foreignKey: "layerId"
});

// User and MonthlyPlan
User.hasMany(MonthlyPlan, {
    foreignKey: "createdBy"
});

MonthlyPlan.belongsTo(User, {
    foreignKey: "createdBy"
});

User.hasMany(AuditLog, {
    foreignKey: "userId"
});

AuditLog.belongsTo(User, {
    foreignKey: "userId"
});
PackageMember.belongsTo(User, {
    foreignKey: "userId"
});

PackageMember.belongsTo(Package, {
    foreignKey: "packageId"
});
// RFI and its revisions

RFI.hasMany(RFI, {
    foreignKey: "parentRfiId",
    as: "revisions",
    onDelete: "RESTRICT"
});

RFI.belongsTo(RFI, {
    foreignKey: "parentRfiId",
    as: "parentRFI",
    onDelete: "RESTRICT"
});

module.exports = {
    sequelize,
    User,
    Package,
    PackageMember,
    Layer,
    LayerCuringTime,
    RFI,
    Approval,
    ApprovalRevocation,
    MonthlyPlan,
    AuditLog
};
