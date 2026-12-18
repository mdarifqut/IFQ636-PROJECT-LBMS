const mongoose = require('mongoose');

const reservationSchema = new mongoose.Schema(
    {
        bookCopyID: { type: String, required: true, ref: 'Book' },
        readerID: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        reservationDate: { type: Date, default: Date.now },
        status: {
            type: String,
            enum: ['Active', 'Fulfilled', 'Cancelled', 'Expired'],
            default: 'Active',
            required: true
        }
    },
    { timestamps: true, collection: 'reservations' }
);

module.exports = mongoose.model('Reservation', reservationSchema);