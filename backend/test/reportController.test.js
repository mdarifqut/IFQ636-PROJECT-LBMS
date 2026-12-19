const { expect } = require('chai');
const sinon = require('sinon');

const BorrowingTransaction = require('../models/BorrowingTransaction');
const Book = require('../models/Book');
const Reservation = require('../models/Reservation');
const {
    getBorrowingReport,
    getOverdueReport,
    getReservationReport
} = require('../controllers/reportController');

// LBMS-50 GET /api/reports/*, tested with fake database calls
const DAY = 24 * 60 * 60 * 1000;

const fakeRes = () => {
    const res = {};
    res.status = sinon.stub().returns(res);
    res.json = sinon.stub().returns(res);
    return res;
};

// Fake for find().populate().sort().lean()
const fakeQuery = (result) => {
    const query = {
        populate: () => query,
        sort: () => query,
        lean: async () => result
    };
    return query;
};

const stubBooks = (books) =>
    sinon.stub(Book, 'find').returns({ lean: async () => books });

const BOOKS = [
    { bookCopyID: 'BC-1', title: 'Clean Code', author: 'Robert C. Martin', isbn: '111' },
    { bookCopyID: 'BC-2', title: 'Refactoring', author: 'Martin Fowler', isbn: '222' }
];
const READER = { _id: 'r1', name: 'Alice Reader' };

describe('LBMS-50 reportController', () => {
    afterEach(() => sinon.restore());

    describe('getBorrowingReport', () => {
        it('queries Approved and Returned loans only', async () => {
            const find = sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([]));
            stubBooks([]);

            await getBorrowingReport({}, fakeRes());

            expect(find.firstCall.args[0]).to.deep.equal({ status: { $in: ['Approved', 'Returned'] } });
        });

        it('labels each loan Returned, Overdue or Borrowed', async () => {
            sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([
                { _id: 'a', bookCopyID: 'BC-1', readerID: READER, status: 'Returned',
                  dueDate: new Date(Date.now() - 10 * DAY), returnDate: new Date() },
                { _id: 'b', bookCopyID: 'BC-1', readerID: READER, status: 'Approved',
                  dueDate: new Date(Date.now() - 2 * DAY) },
                { _id: 'c', bookCopyID: 'BC-2', readerID: READER, status: 'Approved',
                  dueDate: new Date(Date.now() + 10 * DAY) }
            ]));
            stubBooks(BOOKS);
            const res = fakeRes();

            await getBorrowingReport({}, res);

            const rows = res.json.firstCall.args[0];
            expect(rows.map(r => r.status)).to.deep.equal(['Returned', 'Overdue', 'Borrowed']);
        });

        it('includes book details and the reader name', async () => {
            sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([
                { _id: 'a', bookCopyID: 'BC-1', readerID: READER, status: 'Approved',
                  dueDate: new Date(Date.now() + DAY) }
            ]));
            stubBooks(BOOKS);
            const res = fakeRes();

            await getBorrowingReport({}, res);

            const [row] = res.json.firstCall.args[0];
            expect(row.book.title).to.equal('Clean Code');
            expect(row.book.author).to.equal('Robert C. Martin');
            expect(row.readerName).to.equal('Alice Reader');
        });

        it('falls back to Unknown when the book or reader is missing', async () => {
            sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([
                { _id: 'a', bookCopyID: 'BC-X', readerID: null, status: 'Approved',
                  dueDate: new Date(Date.now() + DAY) }
            ]));
            stubBooks([]);
            const res = fakeRes();

            await getBorrowingReport({}, res);

            const [row] = res.json.firstCall.args[0];
            expect(row.book.title).to.equal('Unknown');
            expect(row.readerName).to.equal('Unknown');
        });

        it('returns an empty list when there are no loans', async () => {
            sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([]));
            stubBooks([]);
            const res = fakeRes();

            await getBorrowingReport({}, res);

            expect(res.json.firstCall.args[0]).to.deep.equal([]);
        });

        it('returns 500 when the database fails', async () => {
            sinon.stub(console, 'error');
            sinon.stub(BorrowingTransaction, 'find').throws(new Error('db down'));
            const res = fakeRes();

            await getBorrowingReport({}, res);

            expect(res.status.calledWith(500)).to.equal(true);
            expect(res.json.calledWith({ message: 'Failed to load borrowing report' })).to.equal(true);
        });
    });

    describe('getOverdueReport', () => {
        it('queries Approved loans past their due date', async () => {
            const find = sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([]));
            stubBooks([]);

            await getOverdueReport({}, fakeRes());

            const [filter] = find.firstCall.args;
            expect(filter.status).to.equal('Approved');
            expect(filter.dueDate.$lt).to.be.instanceOf(Date);
        });

        it('calculates whole days overdue', async () => {
            sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([
                { _id: 'a', bookCopyID: 'BC-1', readerID: READER, status: 'Approved',
                  dueDate: new Date(Date.now() - 5 * DAY - 60 * 60 * 1000) }
            ]));
            stubBooks(BOOKS);
            const res = fakeRes();

            await getOverdueReport({}, res);

            const [row] = res.json.firstCall.args[0];
            expect(row.daysOverdue).to.equal(5);
            expect(row.book.title).to.equal('Clean Code');
            expect(row.readerName).to.equal('Alice Reader');
        });

        it('shows at least 1 day overdue when due less than a day ago', async () => {
            sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([
                { _id: 'a', bookCopyID: 'BC-1', readerID: READER, status: 'Approved',
                  dueDate: new Date(Date.now() - 60 * 60 * 1000) }
            ]));
            stubBooks(BOOKS);
            const res = fakeRes();

            await getOverdueReport({}, res);

            expect(res.json.firstCall.args[0][0].daysOverdue).to.equal(1);
        });

        it('returns 500 when the database fails', async () => {
            sinon.stub(console, 'error');
            sinon.stub(BorrowingTransaction, 'find').throws(new Error('db down'));
            const res = fakeRes();

            await getOverdueReport({}, res);

            expect(res.status.calledWith(500)).to.equal(true);
            expect(res.json.calledWith({ message: 'Failed to load overdue report' })).to.equal(true);
        });
    });

    describe('getReservationReport', () => {
        // Oldest first, as the database returns them
        const reservations = () => [
            { _id: 'r1', bookCopyID: 'BC-1', readerID: READER, status: 'Waiting',
              reservationDate: new Date('2026-12-01') },
            { _id: 'r2', bookCopyID: 'BC-1', readerID: READER, status: 'Reserved',
              reservationDate: new Date('2026-12-02') },
            { _id: 'r3', bookCopyID: 'BC-1', readerID: READER, status: 'Cancelled',
              reservationDate: new Date('2026-12-03') },
            { _id: 'r4', bookCopyID: 'BC-2', readerID: READER, status: 'Waiting',
              reservationDate: new Date('2026-12-04') }
        ];

        it('numbers the waitlist per book and leaves closed reservations null', async () => {
            sinon.stub(Reservation, 'find').returns(fakeQuery(reservations()));
            stubBooks(BOOKS);
            const res = fakeRes();

            await getReservationReport({}, res);

            const byId = Object.fromEntries(res.json.firstCall.args[0].map(r => [r.id, r.waitlistPosition]));
            expect(byId).to.deep.equal({ r1: 1, r2: 2, r3: null, r4: 1 });
        });

        it('returns newest reservations first', async () => {
            sinon.stub(Reservation, 'find').returns(fakeQuery(reservations()));
            stubBooks(BOOKS);
            const res = fakeRes();

            await getReservationReport({}, res);

            expect(res.json.firstCall.args[0].map(r => r.id)).to.deep.equal(['r4', 'r3', 'r2', 'r1']);
        });

        it('includes book details, reader name and status', async () => {
            sinon.stub(Reservation, 'find').returns(fakeQuery([reservations()[0]]));
            stubBooks(BOOKS);
            const res = fakeRes();

            await getReservationReport({}, res);

            const [row] = res.json.firstCall.args[0];
            expect(row.book.title).to.equal('Clean Code');
            expect(row.readerName).to.equal('Alice Reader');
            expect(row.status).to.equal('Waiting');
        });

        it('returns 500 when the database fails', async () => {
            sinon.stub(console, 'error');
            sinon.stub(Reservation, 'find').throws(new Error('db down'));
            const res = fakeRes();

            await getReservationReport({}, res);

            expect(res.status.calledWith(500)).to.equal(true);
            expect(res.json.calledWith({ message: 'Failed to load reservation report' })).to.equal(true);
        });
    });
});
