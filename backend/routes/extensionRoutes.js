const express = require('express');

const { protect, authorize } = require('../middleware/authMiddleware');

const {
    getExtensionRequests,
    approveExtension,
    rejectExtension
} = require('../controllers/extensionRequestController');

const router = express.Router();

// LBMS-55 Librarian review extension requests.
router.get('/', protect, authorize('Librarian'), getExtensionRequests);
router.put('/:id/approve', protect, authorize('Librarian'), approveExtension);
router.put('/:id/reject', protect, authorize('Librarian'), rejectExtension);

// LBMS-42 Reader to be added here

module.exports = router;
