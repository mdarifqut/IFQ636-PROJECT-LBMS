const mongoose = require('mongoose');
const ExtensionRequestError = require('./ExtensionRequestError');

const EXTENSION_DAYS = 14;
const STATUSES = ['Pending', 'Approved', 'Rejected'];

const addDays = (date, days) => {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
};

// Runs work inside a MongoDB transaction so an approval updates the
// request and the loan together or not at all (NFR).
const runInMongoTransaction = async (work) => {
    const session = await mongoose.startSession();
    try {
        let result;
        await session.withTransaction(async () => {
            result = await work(session);
        });
        return result;
    } finally {
        await session.endSession();
    }
};

// LBMS-55 - Everything a Librarian can do with extension requests.
// Design pattern: Facade
// The controller calls three simple methods. This class hides the models the approval rules and the transaction behind them.
// OOP Encapsulation.
// The models, rules, clock and transaction helper are private fields #, so code outside this class cannot change them or skip the approval rules.
class ExtensionApprovalService {
    #ExtensionRequest;
    #BorrowingTransaction;
    #Book;
    #approvalChain;
    #clock;
    #runInTransaction;

    constructor({
        ExtensionRequest,
        BorrowingTransaction,
        Book,
        approvalChain,
        clock = () => new Date(),
        runInTransaction = runInMongoTransaction
    }) {
        this.#ExtensionRequest = ExtensionRequest;
        this.#BorrowingTransaction = BorrowingTransaction;
        this.#Book = Book;
        this.#approvalChain = approvalChain;
        this.#clock = clock;
        this.#runInTransaction = runInTransaction;
    }

    // GET requests with reader name, book details, current due date, request date and status
    async listRequests(status = 'Pending') {
        if (!STATUSES.includes(status)) {
            throw new ExtensionRequestError(
                400,
                'Status must be Pending, Approved or Rejected'
            );
        }

        const requests = await this.#ExtensionRequest.find({ status })
            .sort({ requestDate: 1 })
            .populate('readerID', 'name email')
            .populate('borrowingId', 'dueDate status')
            .lean();

        const books = await this.#Book.find({
            bookCopyID: { $in: requests.map(r => r.bookCopyID) }
        })
            .select('bookCopyID title author isbn')
            .lean();

        const bookMap = new Map(books.map(book => [book.bookCopyID, book]));

        return requests.map(request => {
            const book = bookMap.get(request.bookCopyID);
            const loan = request.borrowingId;

            return {
                _id: request._id,
                status: request.status,
                requestDate: request.requestDate,
                reader: request.readerID
                    ? {
                        _id: request.readerID._id,
                        name: request.readerID.name,
                        email: request.readerID.email
                    }
                    : null,
                book: {
                    bookCopyID: request.bookCopyID,
                    title: book ? book.title : null,
                    author: book ? book.author : null,
                    isbn: book ? book.isbn : null
                },
                borrowingId: loan ? loan._id : null,
                currentDueDate: loan && loan.dueDate
                    ? loan.dueDate
                    : request.currentDueDate,
                newDueDate: request.newDueDate,
                decisionDate: request.decisionDate
            };
        });
    }

    // PUT approve - run the approval rules, then extend the due date by 14 days and mark the request Approved, in one transaction
    async approve(requestId, librarianId) {
        this.#assertValidId(requestId);

        return this.#runInTransaction(async (session) => {
            const request = await this.#ExtensionRequest.findById(
                requestId, null, { session }
            );

            if (!request) {
                throw new ExtensionRequestError(
                    404, 'Extension request not found'
                );
            }

            if (request.status !== 'Pending') {
                throw new ExtensionRequestError(
                    409, 'Extension request has already been decided'
                );
            }

            const borrowing = await this.#BorrowingTransaction.findById(
                request.borrowingId, null, { session }
            );

            if (!borrowing) {
                throw new ExtensionRequestError(
                    404, 'Borrowing record not found'
                );
            }

            const now = this.#clock();
            const result = await this.#approvalChain.handle({
                request,
                borrowing,
                now
            });

            if (!result.approved) {
                throw new ExtensionRequestError(
                    result.statusCode, result.message
                );
            }

            const newDueDate = addDays(borrowing.dueDate, EXTENSION_DAYS);

            // Only update the loan if nobody changed it since it was read
            const loan = await this.#BorrowingTransaction.findOneAndUpdate(
                {
                    _id: borrowing._id,
                    status: 'Approved',
                    dueDate: borrowing.dueDate
                },
                { $set: { dueDate: newDueDate } },
                { new: true, session, runValidators: true }
            );

            if (!loan) {
                throw new ExtensionRequestError(
                    409, 'Loan changed while processing, please try again'
                );
            }

            // Only approve if the request is still Pending, so it cannot be decided twice
            const approved = await this.#ExtensionRequest.findOneAndUpdate(
                { _id: request._id, status: 'Pending' },
                {
                    $set: {
                        status: 'Approved',
                        newDueDate,
                        decidedBy: librarianId,
                        decisionDate: now
                    }
                },
                { new: true, session, runValidators: true }
            );

            if (!approved) {
                throw new ExtensionRequestError(
                    409, 'Extension request has already been decided'
                );
            }

            return { request: approved, loan };
        });
    }

    // PUT reject - mark a Pending request Rejected. The loan status is unchanged
    async reject(requestId, librarianId) {
        this.#assertValidId(requestId);

        const rejected = await this.#ExtensionRequest.findOneAndUpdate(
            { _id: requestId, status: 'Pending' },
            {
                $set: {
                    status: 'Rejected',
                    decidedBy: librarianId,
                    decisionDate: this.#clock()
                }
            },
            { new: true, runValidators: true }
        );

        if (rejected) {
            return rejected;
        }

        const exists = await this.#ExtensionRequest.exists({ _id: requestId });

        if (!exists) {
            throw new ExtensionRequestError(
                404, 'Extension request not found'
            );
        }

        throw new ExtensionRequestError(
            409, 'Extension request has already been decided'
        );
    }

    #assertValidId(id) {
        if (!mongoose.isValidObjectId(id)) {
            throw new ExtensionRequestError(
                400, 'Invalid extension request ID'
            );
        }
    }
}

ExtensionApprovalService.EXTENSION_DAYS = EXTENSION_DAYS;

module.exports = ExtensionApprovalService;
