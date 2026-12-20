const ReportStrategy = require('./ReportStrategy');
const BorrowingTransaction = require('../../models/BorrowingTransaction');
const { bookMapFor, bookInfo } = require('./reportHelpers');

// All approved and returned loans, newest first
class BorrowingReportStrategy extends ReportStrategy {
    get key() { return 'borrowing'; }
    get failureMessage() { return 'Failed to load borrowing report'; }

    async generate(now = new Date()) {
        const records = await BorrowingTransaction.find({
            status: { $in: ['Approved', 'Returned'] }
        }).populate('readerID', 'name').sort({ approvalDate: -1 }).lean();
        const bookMap = await bookMapFor(records);

        return records.map(r => ({
            id: r._id,
            book: bookInfo(bookMap, r.bookCopyID),
            readerName: r.readerID?.name || 'Unknown',
            borrowingDate: r.approvalDate,
            dueDate: r.dueDate,
            returnDate: r.returnDate,
            status: r.status === 'Returned' ? 'Returned'
                : (r.dueDate && r.dueDate < now ? 'Overdue' : 'Borrowed')
        }));
    }
}

module.exports = BorrowingReportStrategy;
