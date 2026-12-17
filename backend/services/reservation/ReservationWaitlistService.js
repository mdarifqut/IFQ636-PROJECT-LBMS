const ACTIVE_STATUSES = ['Waiting', 'Reserved'];

// LBMS-46: Reservation waitlist management.
// Design pattern: Facade.
// Encapsulates FIFO ordering and waitlist priority logic.
class ReservationWaitlistService {

    // Private method to identify active reservations
    // and arrange them in FIFO order.
    #getOrderedWaitlist(reservations) {
        return reservations
            .filter(reservation =>
                ACTIVE_STATUSES.includes(reservation.status)
            )
            .sort((a, b) => {
                const difference =
                    new Date(a.reservationDate).getTime() -
                    new Date(b.reservationDate).getTime();

                if (difference !== 0) {
                    return difference;
                }

                return String(a._id)
                    .localeCompare(String(b._id));
            });
    }

    // Calculate waitlist positions dynamically.
    calculateWaitlistPositions(reservations) {
        return this.#getOrderedWaitlist(reservations)
            .map((reservation, index) => ({
                ...reservation,
                waitlistPosition: index + 1
            }));
    }

    // Identify the first waiting reservation
    // when a borrowed book is returned.
    getFirstWaitingReservation(reservations) {
        const waitlist =
            this.#getOrderedWaitlist(reservations);

        return waitlist.find(
            reservation => reservation.status === 'Waiting'
        ) || null;
    }

    // Identify the highest-priority active reservation.
    getHighestPriorityReservation(reservations) {
        const waitlist =
            this.#getOrderedWaitlist(reservations);

        return waitlist[0] || null;
    }
}

module.exports = ReservationWaitlistService;
