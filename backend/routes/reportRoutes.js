const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const {
    getBorrowingReport, getOverdueReport, getReservationReport
} = require('../controllers/reportController');

const router = express.Router();
router.use(protect, authorize('Librarian'));

router.get('/borrowing', getBorrowingReport);
router.get('/overdue', getOverdueReport);
router.get('/reservations', getReservationReport);

module.exports = router;