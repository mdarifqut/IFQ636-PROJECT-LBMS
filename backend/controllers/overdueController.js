const Book = require('../models/Book');
const BorrowingTransaction = require('../models/BorrowingTransaction');
const { overdueFilter } = require('../services/overdueService');

// GET /api/overdue
// LBMS-52: Readers see only their own overdue books, Librarians see everyone's.
// Most overdue first.
const getOverdueBooks = async (req, res) => {
    try {
        const filter = overdueFilter();

        if (req.user.role === 'Reader') {
            filter.readerID = req.user._id;
        }

        const loans = await BorrowingTransaction.find(filter)
            .populate('readerID', 'name email')
            .sort({ dueDate: 1 })
            .lean();

        const books = await Book.find({
            bookCopyID: { $in: loans.map(loan => loan.bookCopyID) }
        }).lean();

        const bookMap = new Map(
            books.map(book => [book.bookCopyID, book])
        );

        const result = loans.map(loan => ({
            ...loan,
            book: bookMap.get(loan.bookCopyID) || null,
            isOverdue: true
        }));

        return res.status(200).json(result);
    } catch (error) {
        console.error('Overdue books error:', error);
        return res.status(500).json({
            message: 'Failed to load overdue books'
        });
    }
};

module.exports = { getOverdueBooks };
