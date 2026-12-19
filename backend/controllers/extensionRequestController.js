const ExtensionRequest = require('../models/ExtensionRequest');
const BorrowingTransaction = require('../models/BorrowingTransaction');
const Book = require('../models/Book');
const ExtensionApprovalService = require(
    '../services/extensionApproval/ExtensionApprovalService'
);
const ExtensionRequestError = require(
    '../services/extensionApproval/ExtensionRequestError'
);
const buildApprovalChain = require(
    '../services/extensionApproval/buildApprovalChain'
);
const ReaderExtensionService = require(
    '../services/extensionApproval/ReaderExtensionService'
);

const service = new ExtensionApprovalService({
    ExtensionRequest,
    BorrowingTransaction,
    Book,
    approvalChain: buildApprovalChain()
});

// LBMS-53 Reader side uses the same approval rules as the Librarian
const readerService = new ReaderExtensionService({
    ExtensionRequest,
    BorrowingTransaction,
    approvalChain: buildApprovalChain()
});

const sendError = (res, error) => {
    if (error instanceof ExtensionRequestError) {
        return res.status(error.statusCode).json({
            message: error.message
        });
    }

    if (error.name === 'ValidationError' || error.name === 'CastError') {
        return res.status(400).json({
            message: error.message
        });
    }

    console.error('Extension request error:', error);

    return res.status(500).json({
        message: 'Failed to process extension request'
    });
};

// GET /api/extension-requests?status=Pending
// LBMS-55: Librarian views extension requests, Pending is default view.
const getExtensionRequests = async (req, res) => {
    try {
        const status = String(req.query.status || 'Pending');
        const requests = await service.listRequests(status);
        return res.status(200).json(requests);
    } catch (error) {
        return sendError(res, error);
    }
};

// PUT /api/extension-requests/:id/approve
// LBMS-55: Librarian approves a request and due date moves 14 days later.
const approveExtension = async (req, res) => {
    try {
        const { request, loan } = await service.approve(
            req.params.id,
            req.user._id
        );
        return res.status(200).json({
            message: 'Extension approved',
            extensionRequest: request,
            transaction: loan
        });
    } catch (error) {
        return sendError(res, error);
    }
};

// PUT /api/extension-requests/:id/reject
// LBMS-55: Librarian rejects a request and the loan is unchanged.
const rejectExtension = async (req, res) => {
    try {
        const request = await service.reject(req.params.id, req.user._id);
        return res.status(200).json({
            message: 'Extension rejected',
            extensionRequest: request
        });
    } catch (error) {
        return sendError(res, error);
    }
};

// POST /api/extension-requests  body: { borrowingId }
// LBMS-53 Reader requests an extension for an active loaned book that's not over due.
const requestExtension = async (req, res) => {
    try {
        const request = await readerService.requestExtension(
            req.body?.borrowingId,
            req.user._id
        );
        return res.status(201).json({
            message: 'Extension requested',
            extensionRequest: request
        });
    } catch (error) {
        return sendError(res, error);
    }
};

// GET /api/extension-requests/my
// LBMS-53: Reader views their own extension requests
const getMyExtensionRequests = async (req, res) => {
    try {
        const requests = await readerService.listMyRequests(req.user._id);
        return res.status(200).json(requests);
    } catch (error) {
        return sendError(res, error);
    }
};

module.exports = {
    getExtensionRequests,
    approveExtension,
    rejectExtension,
    requestExtension,
    getMyExtensionRequests,
    // exposed so unit tests can stub the services
    service,
    readerService
};
