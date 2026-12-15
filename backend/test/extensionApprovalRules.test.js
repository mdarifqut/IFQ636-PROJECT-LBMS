const { expect } = require('chai');

const ApprovalRule = require('../services/extensionApproval/ApprovalRule');
const AlreadyReturnedRule = require('../services/extensionApproval/AlreadyReturnedRule');
const OverdueRule = require('../services/extensionApproval/OverdueRule');
const ActiveReservationRule = require('../services/extensionApproval/ActiveReservationRule');
const buildApprovalChain = require('../services/extensionApproval/buildApprovalChain');

// LBMS-55 approval rules
const NOW = new Date('2026-12-15T10:00:00Z');

const activeLoan = (overrides = {}) => ({
    _id: 'loan1',
    bookCopyID: 'BC-1',
    readerID: 'reader1',
    status: 'Approved',
    dueDate: new Date('2026-12-20T10:00:00Z'),
    ...overrides
});

describe('LBMS-55 ApprovalRule (abstract base class)', () => {
    it('cannot be created directly', () => {
        expect(() => new ApprovalRule()).to.throw(TypeError, /abstract/);
    });

    it('requires subclasses to implement check()', async () => {
        class EmptyRule extends ApprovalRule {}
        let error;
        try {
            await new EmptyRule().handle({});
        } catch (err) {
            error = err;
        }
        expect(error.message).to.match(/must implement check\(\)/);
    });

    it('only accepts another ApprovalRule as the next rule', () => {
        expect(() => new OverdueRule().setNext({})).to.throw(TypeError);
    });

    it('setNext returns the next rule so rules can be chained', () => {
        const first = new AlreadyReturnedRule();
        const second = new OverdueRule();
        expect(first.setNext(second)).to.equal(second);
    });
});

describe('LBMS-55 AlreadyReturnedRule', () => {
    const rule = new AlreadyReturnedRule();

    it('passes an active (Approved) loan', async () => {
        const result = await rule.check({ borrowing: activeLoan(), now: NOW });
        expect(result.approved).to.equal(true);
    });

    it('refuses a returned loan with 409', async () => {
        const result = await rule.check({
            borrowing: activeLoan({ status: 'Returned' }),
            now: NOW
        });
        expect(result).to.include({ approved: false, statusCode: 409 });
        expect(result.message).to.match(/already been returned/);
    });

    it('refuses a loan that is not active', async () => {
        const result = await rule.check({
            borrowing: activeLoan({ status: 'Pending' }),
            now: NOW
        });
        expect(result.approved).to.equal(false);
        expect(result.message).to.match(/active loan/);
    });
});

describe('LBMS-55 OverdueRule', () => {
    const rule = new OverdueRule();

    it('passes a loan that is not yet due', async () => {
        const result = await rule.check({ borrowing: activeLoan(), now: NOW });
        expect(result.approved).to.equal(true);
    });

    it('passes a loan due at exactly the current time', async () => {
        const result = await rule.check({
            borrowing: activeLoan({ dueDate: new Date(NOW) }),
            now: NOW
        });
        expect(result.approved).to.equal(true);
    });

    it('refuses an overdue loan with 409', async () => {
        const result = await rule.check({
            borrowing: activeLoan({ dueDate: new Date('2026-12-14T10:00:00Z') }),
            now: NOW
        });
        expect(result).to.include({ approved: false, statusCode: 409 });
        expect(result.message).to.match(/overdue/);
    });

    it('refuses a loan without a due date', async () => {
        const result = await rule.check({
            borrowing: activeLoan({ dueDate: null }),
            now: NOW
        });
        expect(result.approved).to.equal(false);
    });
});

describe('LBMS-55 ActiveReservationRule', () => {
    it('passes when no other reader has reserved the book', async () => {
        const rule = new ActiveReservationRule(async () => false);
        const result = await rule.check({ borrowing: activeLoan(), now: NOW });
        expect(result.approved).to.equal(true);
    });

    it('refuses with 409 when another reader has reserved the book', async () => {
        const rule = new ActiveReservationRule(async () => true);
        const result = await rule.check({ borrowing: activeLoan(), now: NOW });
        expect(result).to.include({ approved: false, statusCode: 409 });
        expect(result.message).to.match(/reservation/);
    });

    it('asks about the right book and the current borrower', async () => {
        let askedWith;
        const rule = new ActiveReservationRule(async (query) => {
            askedWith = query;
            return false;
        });
        await rule.check({ borrowing: activeLoan(), now: NOW });
        expect(askedWith).to.deep.equal({ bookCopyID: 'BC-1', readerID: 'reader1' });
    });

    it('passes by default until the Reservation model exists', async () => {
        const rule = new ActiveReservationRule();
        const result = await rule.check({ borrowing: activeLoan(), now: NOW });
        expect(result.approved).to.equal(true);
    });
});

describe('LBMS-55 buildApprovalChain', () => {
    it('approves when every rule passes', async () => {
        const chain = buildApprovalChain({ hasActiveReservation: async () => false });
        const result = await chain.handle({ borrowing: activeLoan(), now: NOW });
        expect(result).to.deep.equal({ approved: true });
    });

    it('stops at the first failing rule', async () => {
        let reservationChecked = false;
        const chain = buildApprovalChain({
            hasActiveReservation: async () => {
                reservationChecked = true;
                return true;
            }
        });
        const result = await chain.handle({
            borrowing: activeLoan({ status: 'Returned' }),
            now: NOW
        });
        expect(result.message).to.match(/already been returned/);
        expect(reservationChecked).to.equal(false);
    });

    it('refuses an overdue loan before checking reservations', async () => {
        const chain = buildApprovalChain({ hasActiveReservation: async () => true });
        const result = await chain.handle({
            borrowing: activeLoan({ dueDate: new Date('2026-12-01T00:00:00Z') }),
            now: NOW
        });
        expect(result.message).to.match(/overdue/);
    });

    it('refuses when the book is reserved by another reader', async () => {
        const chain = buildApprovalChain({ hasActiveReservation: async () => true });
        const result = await chain.handle({ borrowing: activeLoan(), now: NOW });
        expect(result.message).to.match(/reservation/);
    });
});
