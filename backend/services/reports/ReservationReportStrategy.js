const ReportStrategy = require('./ReportStrategy');
const Reservation = require('../../models/Reservation');
const { bookMapFor, bookInfo } = require('./reportHelpers');

// All reservations with a waitlist position per book, newest first
class ReservationReportStrategy extends ReportStrategy {
    get key() { return 'reservations'; }
    get failureMessage() { return 'Failed to load reservation report'; }

    async generate() {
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
        return rows.reverse(); // newest first
    }
}

module.exports = ReservationReportStrategy;
