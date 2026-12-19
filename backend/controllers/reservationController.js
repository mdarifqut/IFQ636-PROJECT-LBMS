const Reservation = require('../models/Reservation');
const Book = require('../models/Book');
const mongoose = require('mongoose');
const BorrowingTransaction = require('../models/BorrowingTransaction');
const ReservationWorkflowService = require('../services/reservation/ReservationWorkflowService');
const workflow = new ReservationWorkflowService({ Book, Reservation, BorrowingTransaction });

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

// POST /api/borrowing/reservations (LBMS-57)
const reserveBook = async (req, res) => {
    const { bookCopyID } = req.body;
    if (typeof bookCopyID !== 'string' || !bookCopyID.trim()) {
        return res.status(400).json({ message: 'Book Copy ID is required' });
    }
    let session;
    try {
        session = await mongoose.startSession();
        let result;
        await session.withTransaction(async () => {
            result = await workflow.reserve(bookCopyID.trim(), req.user._id, session);
        });
        return res.status(201).json({ message: 'Book reserved on waitlist', ...result });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
        if (error.code === 11000) return res.status(409).json({ message: 'Duplicate active reservation' });
        console.error('Reserve book error:', error);
        return res.status(500).json({ message: 'Failed to reserve book' });
    } finally {
        if (session) await session.endSession();
    }
};

module.exports = {
    reserveBook,
    getReservationWaitlist
};
