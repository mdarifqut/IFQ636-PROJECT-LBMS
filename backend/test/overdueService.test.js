const { expect } = require('chai');

const { isOverdue, overdueFilter } = require('../services/overdueService');

// LBMS-52 overdue rule
const NOW = new Date('2026-12-17T12:00:00Z');
const PAST = new Date('2026-12-15T12:00:00Z');
const FUTURE = new Date('2026-12-20T12:00:00Z');

describe('LBMS-52 overdueService', () => {
    describe('isOverdue', () => {
        it('borrowed book past its due date is overdue', () => {
            expect(isOverdue({ status: 'Approved', dueDate: PAST }, NOW)).to.equal(true);
        });

        it('borrowed book before its due date is not overdue', () => {
            expect(isOverdue({ status: 'Approved', dueDate: FUTURE }, NOW)).to.equal(false);
        });

        it('returned book is never overdue', () => {
            expect(isOverdue({ status: 'Returned', dueDate: PAST, returnDate: NOW }, NOW)).to.equal(false);
        });

        it('pending request is never overdue', () => {
            expect(isOverdue({ status: 'Pending', dueDate: PAST }, NOW)).to.equal(false);
        });

        it('rejected request is never overdue', () => {
            expect(isOverdue({ status: 'Rejected', dueDate: PAST }, NOW)).to.equal(false);
        });

        it('loan without a due date is not overdue', () => {
            expect(isOverdue({ status: 'Approved', dueDate: null }, NOW)).to.equal(false);
        });

        it('works with a due date stored as text', () => {
            expect(isOverdue({ status: 'Approved', dueDate: PAST.toISOString() }, NOW)).to.equal(true);
        });
    });

    describe('overdueFilter', () => {
        it('finds borrowed books whose due date is before now', () => {
            expect(overdueFilter(NOW)).to.deep.equal({
                status: 'Approved',
                dueDate: { $lt: NOW }
            });
        });
    });
});
