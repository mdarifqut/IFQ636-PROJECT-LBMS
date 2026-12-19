const mongoose = require('mongoose');
const ExtensionRequestError = require('./ExtensionRequestError');

// LBMS-53 - What a Reader can do with extension requests.
// Design pattern: Facade
// The controller calls two simple methods. This class hides the models and the approval rules behind them.
// Reuse: the same approval chain the Librarian uses decides if a loaned book can be extended, so a Reader cannot request what a Librarian would be blocked from approving.
// Encapsulation models, rules and clock are private fields # for oop principles.
class ReaderExtensionService {
    #ExtensionRequest;
    #BorrowingTransaction;
    #approvalChain;
    #clock;

    constructor({
        ExtensionRequest,
        BorrowingTransaction,
        approvalChain,
        clock = () => new Date()
    }) {
        this.#ExtensionRequest = ExtensionRequest;
        this.#BorrowingTransaction = BorrowingTransaction;
        this.#approvalChain = approvalChain;
        this.#clock = clock;
    }

    async requestExtension(borrowingId, readerId) {
        if (!mongoose.isValidObjectId(borrowingId)) {
            throw new ExtensionRequestError(400, 'Invalid borrowing ID');
        }

        const borrowing = await this.#BorrowingTransaction.findById(borrowingId);

        if (!borrowing) {
            throw new ExtensionRequestError(404, 'Borrowing record not found');
        }

        if (String(borrowing.readerID) !== String(readerId)) {
            throw new ExtensionRequestError(
                403, 'You can only request an extension for your own loan'
            );
        }

        const alreadyPending = await this.#ExtensionRequest.exists({
            borrowingId: borrowing._id,
            status: 'Pending'
        });

        if (alreadyPending) {
            throw new ExtensionRequestError(
                409, 'An extension request is already pending for this loan'
            );
        }

        const now = this.#clock();
        const result = await this.#approvalChain.handle({ borrowing, now });

        if (!result.approved) {
            throw new ExtensionRequestError(result.statusCode, result.message);
        }

        try {
            return await this.#ExtensionRequest.create({
                borrowingId: borrowing._id,
                readerID: borrowing.readerID,
                bookCopyID: borrowing.bookCopyID,
                currentDueDate: borrowing.dueDate,
                requestDate: now
            });
        } catch (error) {
            if (error.code === 11000) {
                throw new ExtensionRequestError(
                    409, 'An extension request is already pending for this loan'
                );
            }
            throw error;
        }
    }

    async listMyRequests(readerId) {
        return this.#ExtensionRequest.find({ readerID: readerId })
            .sort({ requestDate: -1 })
            .select('borrowingId bookCopyID status requestDate currentDueDate newDueDate decisionDate')
            .lean();
    }
}

module.exports = ReaderExtensionService;
