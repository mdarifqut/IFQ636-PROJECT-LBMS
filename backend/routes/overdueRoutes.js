const express = require('express');

const { protect, authorize } = require('../middleware/authMiddleware');
const { getOverdueBooks } = require('../controllers/overdueController');

const router = express.Router();

// LBMS-52: Must be logged in as a Reader or Librarian
router.get('/', protect, authorize('Reader', 'Librarian'), getOverdueBooks);

module.exports = router;
