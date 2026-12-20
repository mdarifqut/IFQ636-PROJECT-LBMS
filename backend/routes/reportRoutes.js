const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const { getReport } = require('../controllers/reportController');

const router = express.Router();
router.use(protect, authorize('Librarian'));

// One route: the report type in the URL selects the strategy
router.get('/:type', getReport);

module.exports = router;
