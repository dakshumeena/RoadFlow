const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");
const Package = require("./Package");
const Layer = require("./Layer");

const RFI = sequelize.define(
  "RFI",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },

    rfiNumber: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },

    revision: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        min: 0,
      },
    },

    parentRfiId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
    },

    packageId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    layerId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    contractorId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    startChainage: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: {
        min: 0,
      },
    },

    endChainage: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    status: {
      type: DataTypes.ENUM(
        "DRAFT",
        "SUBMITTED",
        "SCHEDULED",
        "INSPECTED",
        "APPROVED",
        "PARTIALLY_APPROVED",
        "REJECTED",
      ),
      defaultValue: "DRAFT",
      allowNull: false,
    },

    remarks: {
      type: DataTypes.TEXT,
    },

    submittedAt: {
      type: DataTypes.DATE,
    },

    scheduledAt: {
      type: DataTypes.DATE,
    },

    inspectedAt: {
      type: DataTypes.DATE,
    },

    engineerId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    tableName: "rfis",
    timestamps: true,

   hooks: {
    async afterCreate(rfi, options) {

        const transaction = options.transaction;

        let originalRFI = rfi;
        const visited = new Set();

        // Find original RFI
        while (originalRFI.parentRfiId != null) {

            if (visited.has(originalRFI.id)) {
                throw new Error(
                    "Invalid circular RFI revision history"
                );
            }

            visited.add(originalRFI.id);

            const parent = await RFI.findByPk(
                originalRFI.parentRfiId,
                { transaction }
            );

            if (!parent) {
                throw new Error("Parent RFI not found");
            }

            originalRFI = parent;
        }

        let baseNumber;

        // Preserve original RFI number for revisions
        if (
            originalRFI.rfiNumber &&
            originalRFI.rfiNumber.endsWith("/R0")
        ) {
            baseNumber = originalRFI.rfiNumber.replace(
                /\/R0$/,
                ""
            );
        } else {

            const Package = require("./Package");
            const Layer = require("./Layer");

            const pkg = await Package.findByPk(
                originalRFI.packageId,
                { transaction }
            );

            const layer = await Layer.findByPk(
                originalRFI.layerId,
                { transaction }
            );

            if (!pkg || !layer) {
                throw new Error("Package or layer not found");
            }

            const packageCode = pkg.code.toUpperCase();
            const layerName = layer.name.toUpperCase();

            const sequence = String(originalRFI.id)
                .padStart(4, "0");

            baseNumber =
                `${packageCode}/${layerName}/${sequence}`;
        }

        let rfiNumber = `${baseNumber}/R${rfi.revision}`;

        // Handle multiple rejected stretches
        const existingRFI = await RFI.findOne({
            where: { rfiNumber },
            transaction
        });

        if (existingRFI) {
            rfiNumber = `${rfiNumber}-${rfi.id}`;
        }

        await rfi.update(
            { rfiNumber },
            { transaction }
        );
    }
},

    validate: {
      validChainage() {
        if (this.endChainage <= this.startChainage) {
          throw new Error("End chainage must be greater than start chainage");
        }
      },
    },
  },
);

module.exports = RFI;
