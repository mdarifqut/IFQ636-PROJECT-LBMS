const ReportStrategy = require('./ReportStrategy');
const BorrowingTransaction = require('../../models/BorrowingTransaction');
const { DAY_MS, bookMapFor, bookInfo } = require('./reportHelpers');

// Approved loans past their due date, oldest due date first
class OverdueReportStrategy extends ReportStrategy {
    get key() { return 'overdue'; }
    get failureMessage() { return 'Failed to load overdue report'; }

    async generate(now = new Date()) {
        const records = await BorrowingTransaction.find({
            status: 'Approved',
            dueDate: { $lt: now }
        }).populate('readerID', 'name').sort({ dueDate: 1 }).lean();
        const bookMap = await bookMapFor(records);

        return records.map(r => ({
            id: r._id,
            book: bookInfo(bookMap, r.bookCopyID),
            readerName: r.readerID?.name || 'Unknown',
            dueDate: r.dueDate,
            daysOverdue: Math.max(1, Math.floor((now - r.dueDate) / DAY_MS))
        }));
    }
}

module.exports = OverdueReportStrategy;
