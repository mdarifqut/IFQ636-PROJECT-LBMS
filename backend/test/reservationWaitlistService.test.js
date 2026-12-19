const { expect } = require('chai');

const ReservationWaitlistService = require(
    '../services/reservation/ReservationWaitlistService'
);

// LBMS-46: Unit tests for FIFO reservation waitlist.
// No database connection is required.

describe('LBMS-46 ReservationWaitlistService', () => {
    let service;
    let reservations;

    beforeEach(() => {
        service = new ReservationWaitlistService();

        reservations = [
            {
                _id: '003',
                readerID: 'Reader-C',
                reservationDate: '2026-12-17T10:00:00Z',
                status: 'Waiting'
            },
            {
                _id: '001',
                readerID: 'Reader-A',
                reservationDate: '2026-12-15T10:00:00Z',
                status: 'Waiting'
            },
            {
                _id: '002',
                readerID: 'Reader-B',
                reservationDate: '2026-12-16T10:00:00Z',
                status: 'Waiting'
            },
            {
                _id: '004',
                readerID: 'Reader-D',
                reservationDate: '2026-12-14T10:00:00Z',
                status: 'Cancelled'
            }
        ];
    });

    describe('calculateWaitlistPositions', () => {

        it('calculates waitlist positions in FIFO order', () => {
            const result =
                service.calculateWaitlistPositions(reservations);

            expect(result.map(r => r.readerID))
                .to.deep.equal([
                    'Reader-A', 'Reader-B', 'Reader-C'
                ]);

            expect(result.map(r => r.waitlistPosition))
                .to.deep.equal([1, 2, 3]);
        });

        it('recalculates positions after cancellation', () => {
            reservations[2].status = 'Cancelled';

            const result =
                service.calculateWaitlistPositions(reservations);

            expect(result.map(r => r.readerID))
                .to.deep.equal(['Reader-A', 'Reader-C']);

            expect(result.map(r => r.waitlistPosition))
                .to.deep.equal([1, 2]);
        });

        it('excludes fulfilled reservations', () => {
            reservations[0].status = 'Fulfilled';

            const result =
                service.calculateWaitlistPositions(reservations);

            expect(result.map(r => r.readerID))
                .to.deep.equal(['Reader-A', 'Reader-B']);
        });

        it('excludes cancelled reservations', () => {
            const result =
                service.calculateWaitlistPositions(reservations);

            expect(result.map(r => r.readerID))
                .not.to.include('Reader-D');
        });

        it('uses deterministic ordering for equal timestamps', () => {
            reservations[0].reservationDate =
                reservations[1].reservationDate;

            const result =
                service.calculateWaitlistPositions(reservations);

            expect(result.map(r => r._id))
                .to.deep.equal(['001', '003', '002']);
        });

        it('returns an empty array for an empty waitlist', () => {
            const result =
                service.calculateWaitlistPositions([]);

            expect(result).to.deep.equal([]);
        });

        it('does not modify the original reservations', () => {
            const original = reservations.map(r => ({ ...r }));

            service.calculateWaitlistPositions(reservations);

            expect(reservations).to.deep.equal(original);
        });
    });

    describe('getFirstWaitingReservation', () => {

        it('identifies the first waiting reader', () => {
            const result =
                service.getFirstWaitingReservation(reservations);

            expect(result.readerID).to.equal('Reader-A');
        });

        it('skips a reader who is already reserved', () => {
            reservations[1].status = 'Reserved';

            const result =
                service.getFirstWaitingReservation(reservations);

            expect(result.readerID).to.equal('Reader-B');
        });

        it('returns null when the waitlist is empty', () => {
            expect(service.getFirstWaitingReservation([]))
                .to.equal(null);
        });

        it('returns null when no reservation is waiting', () => {
            reservations[0].status = 'Fulfilled';
            reservations[1].status = 'Reserved';
            reservations[2].status = 'Cancelled';

            expect(
                service.getFirstWaitingReservation(reservations)
            ).to.equal(null);
        });
    });

    describe('getHighestPriorityReservation', () => {

        it('identifies the highest priority reader', () => {
            const result =
                service.getHighestPriorityReservation(reservations);

            expect(result.readerID).to.equal('Reader-A');
        });

        it('retains the priority of the first reserved reader', () => {
            reservations[1].status = 'Reserved';

            const result =
                service.getHighestPriorityReservation(reservations);

            expect(result.readerID).to.equal('Reader-A');
        });

        it('returns null when the waitlist is empty', () => {
            expect(service.getHighestPriorityReservation([]))
                .to.equal(null);
        });
    });
});