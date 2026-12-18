const Reservation = require('../models/Reservation');
const Book = require('../models/Book');

const ReservationQueryService = require(
    '../services/reservation/ReservationQueryService'
);

const reservationQueryService = new ReservationQueryService({
    Reservation,
    Book
});

// GET /api/borrowing/waitlist
// LBMS-46: Librarian views active reservation waitlists.
const getReservationWaitlist = async (req, res) => {

    try {

        const waitlist =
            await reservationQueryService.listWaitlists();

        return res.status(200).json(waitlist);

    } catch (error) {

        console.error('Reservation waitlist error:', error);

        return res.status(500).json({
            message: 'Failed to retrieve reservation waitlist'
        });
    }
};

module.exports = {
    getReservationWaitlist
};