const ReservationWaitlistService = require(
    './ReservationWaitlistService'
);

// LBMS-46: Retrieve reservation waitlists.
// OOP: Encapsulation and dependency injection.
// Reuses the FIFO waitlist service.
class ReservationQueryService {

    #Reservation;
    #Book;
    #waitlistService;

    constructor({
        Reservation,
        Book,
        waitlistService = new ReservationWaitlistService()
    }) {
        this.#Reservation = Reservation;
        this.#Book = Book;
        this.#waitlistService = waitlistService;
    }

    async listWaitlists() {

        const reservations = await this.#Reservation.find({
            status: { $in: ['Waiting', 'Reserved'] }
        })
            .populate('readerID', 'name email')
            .sort({
                bookCopyID: 1,
                reservationDate: 1,
                _id: 1
            })
            .lean();

        if (reservations.length === 0) {
            return [];
        }

        const bookCopyIDs = [
            ...new Set(
                reservations.map(r => r.bookCopyID)
            )
        ];

        const books = await this.#Book.find({
            bookCopyID: { $in: bookCopyIDs }
        })
            .select('bookCopyID title author isbn availabilityStatus')
            .lean();

        const bookMap = new Map(
            books.map(book => [book.bookCopyID, book])
        );

        // Group reservations by physical book copy.
        const reservationGroups = new Map();

        for (const reservation of reservations) {

            if (!reservationGroups.has(reservation.bookCopyID)) {
                reservationGroups.set(
                    reservation.bookCopyID,
                    []
                );
            }

            reservationGroups
                .get(reservation.bookCopyID)
                .push(reservation);
        }

        const result = [];

        for (const [bookCopyID, waitlist] of reservationGroups) {

            const orderedWaitlist =
                this.#waitlistService.calculateWaitlistPositions(
                    waitlist
                );

            for (const reservation of orderedWaitlist) {

                result.push({
                    _id: reservation._id,
                    bookCopyID,
                    book: bookMap.get(bookCopyID) || null,
                    reader: reservation.readerID || null,
                    reservationDate: reservation.reservationDate,
                    waitlistPosition: reservation.waitlistPosition,
                    status: reservation.status
                });
            }
        }

        return result;
    }
}

module.exports = ReservationQueryService;