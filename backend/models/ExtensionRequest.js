const mongoose = require('mongoose');

// LBMS-55: Request to extend the due date of a loaned book.
const extensionRequestSchema = new mongoose.Schema(
    {
        borrowingId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'BorrowingTransaction',
            required: true
        },
        readerID: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true
        },
        bookCopyID: {
            type: String,
            required: true,
            trim: true
        },
        currentDueDate: {
            type: Date,
            required: true
        },
        status: {
            type: String,
            enum: ['Pending', 'Approved', 'Rejected'],
            default: 'Pending',
            required: true
        },
        requestDate: {
            type: Date,
            default: Date.now
        },
        newDueDate: {
            type: Date,
            default: null
        },
        decidedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null
        },
        decisionDate: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true,
        collection: 'extensionRequests'
    }
);

// Only one pending extension request per loaned book.
extensionRequestSchema.index(
    { borrowingId: 1 },
    {
        unique: true,
        partialFilterExpression: { status: 'Pending' }
    }
);

module.exports = mongoose.model('ExtensionRequest', extensionRequestSchema);