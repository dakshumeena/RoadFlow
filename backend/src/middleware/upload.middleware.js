const multer = require("multer");

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 2 * 1024 * 1024,
        files: 1
    },

    fileFilter: (req, file, cb) => {
        if (!file.originalname.toLowerCase().endsWith(".csv")) {
            return cb(new Error("Only CSV files are allowed"));
        }

        cb(null, true);
    }
});

const uploadCSV = (req, res, next) => {
    upload.single("file")(req, res, error => {
        if (error) {
            return res.status(400).json({
                message: error.message
            });
        }

        next();
    });
};

module.exports = { uploadCSV };