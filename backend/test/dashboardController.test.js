const { expect } = require('chai');
const sinon = require('sinon');

const Book = require('../models/Book');
const BorrowingTransaction = require('../models/BorrowingTransaction');
const { getDashboard } = require('../controllers/dashboardController');

// LBMS-49 GET /api/dashboard, tested with fake database calls
const fakeRes = () => {
    const res = {};
    res.status = sinon.stub().returns(res);
    res.json = sinon.stub().returns(res);
    return res;
};

describe('LBMS-49 dashboardController', () => {
    let bookCount;
    let loanCount;

    beforeEach(() => {
        // Available = 7, Borrowed = 3
        bookCount = sinon.stub(Book, 'countDocuments').callsFake(async (filter) =>
            filter.availabilityStatus === 'Available' ? 7 : 3);
        // Pending = 4, Approved and past due (overdue) = 2
        loanCount = sinon.stub(BorrowingTransaction, 'countDocuments').callsFake(async (filter) =>
            filter.status === 'Pending' ? 4 : 2);
    });

    afterEach(() => sinon.restore());

    it('returns the dashboard counts', async () => {
        const res = fakeRes();

        await getDashboard({}, res);

        expect(res.json.calledOnce).to.equal(true);
        const body = res.json.firstCall.args[0];
        expect(body.availableBooks).to.equal(7);
        expect(body.borrowedBooks).to.equal(3);
        expect(body.overdueBooks).to.equal(2);
        expect(body.pendingRequests).to.equal(4);
    });

    it('activeBooks is available plus borrowed', async () => {
        const res = fakeRes();

        await getDashboard({}, res);

        expect(res.json.firstCall.args[0].activeBooks).to.equal(10);
    });

    it('overdue count only looks at Approved loans past their due date', async () => {
        await getDashboard({}, fakeRes());

        const overdueFilter = loanCount.getCalls()
            .map(c => c.args[0])
            .find(f => f.status === 'Approved');
        expect(overdueFilter).to.not.equal(undefined);
        expect(overdueFilter.dueDate.$lt).to.be.instanceOf(Date);
    });

    it('pending requests count Pending loans', async () => {
        await getDashboard({}, fakeRes());

        expect(loanCount.calledWith({ status: 'Pending' })).to.equal(true);
    });

    it('reservations and extensions are null until they are recorded', async () => {
        const res = fakeRes();

        await getDashboard({}, res);

        const body = res.json.firstCall.args[0];
        expect(body.activeReservations).to.equal(null);
        expect(body.pendingExtensions).to.equal(null);
    });

    it('returns 500 when the database fails', async () => {
        sinon.stub(console, 'error');
        bookCount.rejects(new Error('db down'));
        const res = fakeRes();

        await getDashboard({}, res);

        expect(res.status.calledWith(500)).to.equal(true);
        expect(res.json.calledWith({ message: 'Failed to load dashboard' })).to.equal(true);
    });
});
