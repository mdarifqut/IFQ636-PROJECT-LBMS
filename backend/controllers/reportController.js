const Book = require('../models/Book');
const BorrowingTransaction = require('../models/BorrowingTransaction');
const Reservation = require('../models/Reservation');

const DAY_MS = 24 * 60 * 60 * 1000;

const bookMapFor = async (records) => {
    const books = await Book.find({
        bookCopyID: { $in: records.map(r => r.bookCopyID) }
    }).lean();
    return new Map(books.map(b => [b.bookCopyID, b]));
};

const bookInfo = (map, id) => {
    const b = map.get(id);
    return {
        bookCopyID: id,
        title: b?.title || 'Unknown',
        author: b?.author || 'Unknown',
        isbn: b?.isbn || ''
    };
};

// GET /api/reports/borrowing
const getBorrowingReport = async (req, res) => {
    try {
        const now = new Date();
        const records = await BorrowingTransaction.find({
            status: { $in: ['Approved', 'Returned'] }
        }).populate('readerID', 'name').sort({ approvalDate: -1 }).lean();
        const bookMap = await bookMapFor(records);

        res.json(records.map(r => ({
            id: r._id,
            book: bookInfo(bookMap, r.bookCopyID),
            readerName: r.readerID?.name || 'Unknown',
            borrowingDate: r.approvalDate,
            dueDate: r.dueDate,
            returnDate: r.returnDate,
            status: r.status === 'Returned' ? 'Returned'
                : (r.dueDate && r.dueDate < now ? 'Overdue' : 'Borrowed')
        })));
    } catch (error) {
        console.error('Borrowing report error:', error);
        res.status(500).json({ message: 'Failed to load borrowing report' });
    }
};

// GET /api/reports/overdue
const getOverdueReport = async (req, res) => {
    try {
        const now = new Date();
        const records = await BorrowingTransaction.find({
            status: 'Approved',
            dueDate: { $lt: now }
        }).populate('readerID', 'name').sort({ dueDate: 1 }).lean();
        const bookMap = await bookMapFor(records);

        res.json(records.map(r => ({
            id: r._id,
            book: bookInfo(bookMap, r.bookCopyID),
            readerName: r.readerID?.name || 'Unknown',
            dueDate: r.dueDate,
            daysOverdue: Math.max(1, Math.floor((now - r.dueDate) / DAY_MS))
        })));
    } catch (error) {
        console.error('Overdue report error:', error);
        res.status(500).json({ message: 'Failed to load overdue report' });
    }
};

// GET /api/reports/reservations
const getReservationReport = async (req, res) => {
    try {
        const records = await Reservation.find()
            .populate('readerID', 'name').sort({ reservationDate: 1 }).lean();
        const bookMap = await bookMapFor(records);

        const queue = new Map(); // bookCopyID -> active count so far
        const rows = records.map(r => {
            let waitlistPosition = null;
            if (['Waiting', 'Reserved'].includes(r.status)) {
                waitlistPosition = (queue.get(r.bookCopyID) || 0) + 1;
                queue.set(r.bookCopyID, waitlistPosition);
            }
            return {
                id: r._id,
                book: bookInfo(bookMap, r.bookCopyID),
                readerName: r.readerID?.name || 'Unknown',
                reservationDate: r.reservationDate,
                waitlistPosition,
                status: r.status
            };
        });
        res.json(rows.reverse()); // newest first
    } catch (error) {
        console.error('Reservation report error:', error);
        res.status(500).json({ message: 'Failed to load reservation report' });
    }
};

module.exports = { getBorrowingReport, getOverdueReport, getReservationReport };