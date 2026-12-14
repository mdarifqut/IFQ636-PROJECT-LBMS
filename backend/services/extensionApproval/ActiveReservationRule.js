const ApprovalRule = require('./ApprovalRule');

// Placeholder until the Reservation model exists LBMS-45.
// Replace with a real query e.g Reservation.exists({ bookCopyID, readerID: { $ne: readerID }, status: 'Active' })
const noReservationModelYet = async () => false;

// LBMS-55 Prevent approval if another reader has an active reservation.
// Inheritance extends ApprovalRule and polymorphism its own check() for OOP priciples
class ActiveReservationRule extends ApprovalRule {
    constructor(hasActiveReservation = noReservationModelYet) {
        super();
        this.hasActiveReservation = hasActiveReservation;
    }

    async check({ borrowing }) {
        const reserved = await this.hasActiveReservation({
            bookCopyID: borrowing.bookCopyID,
            readerID: borrowing.readerID
        });

        if (reserved) {
            return ApprovalRule.refuse(
                'Another reader has an active reservation for this book'
            );
        }

        return ApprovalRule.pass();
    }
}

module.exports = ActiveReservationRule;
