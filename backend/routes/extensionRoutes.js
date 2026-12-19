const express = require('express');

const { protect, authorize } = require('../middleware/authMiddleware');

const {
    getExtensionRequests,
    approveExtension,
    rejectExtension,
    requestExtension,
    getMyExtensionRequests
} = require('../controllers/extensionRequestController');

const router = express.Router();

// LBMS-55 Librarian review extension requests.
router.get('/', protect, authorize('Librarian'), getExtensionRequests);
router.put('/:id/approve', protect, authorize('Librarian'), approveExtension);
router.put('/:id/reject', protect, authorize('Librarian'), rejectExtension);
router.post('/', protect, authorize('Reader'), requestExtension);
router.get('/my', protect, authorize('Reader'), getMyExtensionRequests);

module.exports = router;
