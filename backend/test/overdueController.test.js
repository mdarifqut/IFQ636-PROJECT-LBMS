const { expect } = require('chai');
const sinon = require('sinon');

const BorrowingTransaction = require('../models/BorrowingTransaction');
const Book = require('../models/Book');
const { getOverdueBooks } = require('../controllers/overdueController');

// LBMS-52 GET /api/overdue, tested with fake database calls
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

const LOAN = {
    _id: 'loan1',
    bookCopyID: 'BC-1',
    readerID: { _id: 'reader1', name: 'Alice Reader', email: 'alice@example.com' },
    status: 'Approved',
    dueDate: new Date('2026-12-01T00:00:00Z')
};

describe('LBMS-52 overdueController', () => {
    let loanFind;

    beforeEach(() => {
        loanFind = sinon.stub(BorrowingTransaction, 'find').returns(fakeQuery([LOAN]));
        sinon.stub(Book, 'find').returns({
            lean: async () => [{ bookCopyID: 'BC-1', title: 'Clean Code', author: 'Robert C. Martin' }]
        });
    });

    afterEach(() => sinon.restore());

    it('Reader only gets their own overdue books', async () => {
        await getOverdueBooks({ user: { _id: 'reader1', role: 'Reader' } }, fakeRes());

        const [filter] = loanFind.firstCall.args;
        expect(filter.readerID).to.equal('reader1');
        expect(filter.status).to.equal('Approved');
        expect(filter.dueDate.$lt).to.be.instanceOf(Date);
    });

    it('Librarian gets overdue books for every reader', async () => {
        await getOverdueBooks({ user: { _id: 'lib1', role: 'Librarian' } }, fakeRes());

        const [filter] = loanFind.firstCall.args;
        expect(filter).to.not.have.property('readerID');
        expect(filter.status).to.equal('Approved');
    });

    it('returns 200 with book details and isOverdue', async () => {
        const res = fakeRes();

        await getOverdueBooks({ user: { _id: 'reader1', role: 'Reader' } }, res);

        expect(res.status.calledWith(200)).to.equal(true);
        const [row] = res.json.firstCall.args[0];
        expect(row.book.title).to.equal('Clean Code');
        expect(row.readerID.name).to.equal('Alice Reader');
        expect(row.isOverdue).to.equal(true);
    });

    it('returns 500 when the database fails', async () => {
        sinon.stub(console, 'error');
        loanFind.throws(new Error('db down'));
        const res = fakeRes();

        await getOverdueBooks({ user: { _id: 'reader1', role: 'Reader' } }, res);

        expect(res.status.calledWith(500)).to.equal(true);
        expect(res.json.calledWith({ message: 'Failed to load overdue books' })).to.equal(true);
    });
});
