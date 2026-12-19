const ReservationWaitlistService = require('./ReservationWaitlistService');

const ACTIVE = ['Waiting', 'Reserved'];
const LOAN_ACTIVE = ['Pending', 'Approved'];
const deny = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
};
const sameReader = (a, b) => String(a) === String(b);

// LBMS-57 / LBMS-59: Facade for reservation state transitions.
// All mutating methods must be called inside a MongoDB transaction.
class ReservationWorkflowService {
    #Book;
    #Reservation;
    #BorrowingTransaction;
    #waitlist;

    constructor({ Book, Reservation, BorrowingTransaction,
        waitlist = new ReservationWaitlistService() }) {
        this.#Book = Book;
        this.#Reservation = Reservation;
        this.#BorrowingTransaction = BorrowingTransaction;
        this.#waitlist = waitlist;
    }

    // Serialize reservation, request, approval and return operations per copy.
    async lockBook(bookCopyID, session) {
        const book = await this.#Book.findOneAndUpdate(
            { bookCopyID }, { $inc: { __v: 1 } },
            { new: true, session }
        );
        if (!book) deny(404, 'Book not found');
        return book;
    }

    async activeReservations(bookCopyID, session) {
        return this.#Reservation.find({
            bookCopyID, status: { $in: ACTIVE }
        }).session(session).lean();
    }

    // LBMS-57: Reader joins the queue only for another reader's loan.
    async reserve(bookCopyID, readerID, session) {
        const book = await this.lockBook(bookCopyID, session);
        if (book.availabilityStatus !== 'Borrowed') {
            deny(409, 'Only currently borrowed books can be reserved');
        }
        const loan = await this.#BorrowingTransaction.findOne({
            bookCopyID, status: 'Approved'
        }).session(session);
        if (!loan) deny(409, 'No active loan exists for this book');
        if (sameReader(loan.readerID, readerID)) {
            deny(409, 'You cannot reserve a book you are borrowing');
        }
        const queue = await this.activeReservations(bookCopyID, session);
        if (queue.some(r => sameReader(r.readerID, readerID))) {
            deny(409, 'You already have an active reservation for this book');
        }
        const [reservation] = await this.#Reservation.create([{
            bookCopyID, readerID, status: 'Waiting'
        }], { session });
        return {
            reservation,
            waitlistPosition: this.#waitlist.calculateWaitlistPositions([
                ...queue, reservation.toObject()
            ]).find(r => String(r._id) === String(reservation._id)).waitlistPosition
        };
    }

    // No other reader may request or receive an allocated copy.
    async assertBorrowingPriority(book, readerID, session) {
        const queue = await this.activeReservations(book.bookCopyID, session);
        const first = this.#waitlist.getHighestPriorityReservation(queue);
        if (book.availabilityStatus === 'Available' && !first) return null;
        if (book.availabilityStatus === 'Reserved' && first &&
            first.status === 'Reserved' && sameReader(first.readerID, readerID)) {
            return first;
        }
        deny(409, 'Book is not available to this reader');
    }

    async request(bookCopyID, readerID, session) {
        const book = await this.lockBook(bookCopyID, session);
        await this.assertBorrowingPriority(book, readerID, session);
        const existing = await this.#BorrowingTransaction.findOne({
            bookCopyID, status: { $in: LOAN_ACTIVE }
        }).session(session);
        if (existing) deny(409, 'Book already has an active request or loan');
        const [transaction] = await this.#BorrowingTransaction.create([{
            bookCopyID, readerID, status: 'Pending'
        }], { session });
        return transaction;
    }

    // LBMS-59: Allocate the returned copy to the first FIFO reader.
    async allocateReturnedBook(book, session) {
        const queue = await this.activeReservations(book.bookCopyID, session);
        const first = this.#waitlist.getHighestPriorityReservation(queue);
        if (first && first.status !== 'Waiting') {
            deny(409, 'Book already has an allocated reservation');
        }
        if (first) {
            const reserved = await this.#Reservation.findOneAndUpdate(
                { _id: first._id, status: 'Waiting' },
                { $set: { status: 'Reserved' } },
                { new: true, session, runValidators: true }
            );
            if (!reserved) deny(409, 'Reservation changed; please retry');
        }
        await this.#Book.updateOne(
            { _id: book._id },
            { $set: { availabilityStatus: first ? 'Reserved' : 'Available' } },
            { session, runValidators: true }
        );
        return first || null;
    }

    async fulfill(reservation, session) {
        if (!reservation) return;
        const updated = await this.#Reservation.findOneAndUpdate(
            { _id: reservation._id, status: 'Reserved' },
            { $set: { status: 'Fulfilled' } },
            { new: true, session, runValidators: true }
        );
        if (!updated) deny(409, 'Reservation changed; please retry');
    }

    // Return per-reader permissions, not other readers' identities.
    async catalogue(books, readerID) {
        const ids = books.map(book => book.bookCopyID);
        const loans = await this.#BorrowingTransaction.find({
            bookCopyID: { $in: ids }, status: { $in: LOAN_ACTIVE }
        }).lean();
        const reservations = await this.#Reservation.find({
            bookCopyID: { $in: ids }, status: { $in: ACTIVE }
        }).lean();
        return books.map(book => {
            const loan = loans.find(l => l.bookCopyID === book.bookCopyID);
            const queue = reservations.filter(r => r.bookCopyID === book.bookCopyID);
            const first = this.#waitlist.getHighestPriorityReservation(queue);
            const mine = queue.find(r => sameReader(r.readerID, readerID));
            const ownLoan = loan?.status === 'Approved' && sameReader(loan.readerID, readerID);
            const reservedForMe = book.availabilityStatus === 'Reserved' &&
                first?.status === 'Reserved' && sameReader(first.readerID, readerID);
            return {
                ...book,
                canBorrow: !loan && (
                    (book.availabilityStatus === 'Available' && !first) || reservedForMe
                ),
                canReserve: book.availabilityStatus === 'Borrowed' &&
                    loan?.status === 'Approved' && !ownLoan && !mine,
                isBorrowedByMe: Boolean(ownLoan),
                reservationStatus: mine?.status || null,
                waitlistPosition: mine ? this.#waitlist.calculateWaitlistPositions(queue)
                    .find(r => sameReader(r.readerID, readerID)).waitlistPosition : null,
                hasPendingRequest: loan?.status === 'Pending',
                reservedForMe: Boolean(reservedForMe)
            };
        });
    }
}

module.exports = ReservationWorkflowService;
