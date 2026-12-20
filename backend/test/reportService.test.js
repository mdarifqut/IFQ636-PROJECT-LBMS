const { expect } = require('chai');
const sinon = require('sinon');

const BorrowingTransaction = require('../models/BorrowingTransaction');
const Book = require('../models/Book');
const Reservation = require('../models/Reservation');
const ReportService = require('../services/reports/ReportService');
const ReportStrategy = require('../services/reports/ReportStrategy');
const { getReport } = require('../controllers/reportController');

// LBMS-50 Strategy pattern: ReportService picks the report strategy on the server
const fakeRes = () => {
    const res = {};
    res.status = sinon.stub().returns(res);
    res.json = sinon.stub().returns(res);
    return res;
};

describe('LBMS-50 ReportService (Strategy pattern)', () => {
    afterEach(() => sinon.restore());

    describe('getStrategy', () => {
        it('picks a strategy for each report type', () => {
            ['borrowing', 'overdue', 'reservations'].forEach(type => {
                const strategy = ReportService.getStrategy(type);
                expect(strategy).to.be.instanceOf(ReportStrategy);
                expect(strategy.key).to.equal(type);
            });
        });

        it('lists the available report types', () => {
            expect(ReportService.types()).to.have.members(['borrowing', 'overdue', 'reservations']);
        });

        it('throws UnknownReportError for an unknown type', () => {
            expect(() => ReportService.getStrategy('payroll'))
                .to.throw(ReportService.UnknownReportError);
        });
    });

    describe('generate', () => {
        it('runs the overdue strategy for type overdue', async () => {
            const query = { populate: () => query, sort: () => query, lean: async () => [] };
            const find = sinon.stub(BorrowingTransaction, 'find').returns(query);
            sinon.stub(Book, 'find').returns({ lean: async () => [] });

            const rows = await ReportService.generate('overdue', new Date('2026-12-20T00:00:00Z'));

            expect(rows).to.deep.equal([]);
            expect(find.firstCall.args[0].status).to.equal('Approved');
            expect(find.firstCall.args[0].dueDate.$lt).to.deep.equal(new Date('2026-12-20T00:00:00Z'));
        });

        it('runs the reservation strategy for type reservations', async () => {
            const query = { populate: () => query, sort: () => query, lean: async () => [] };
            const find = sinon.stub(Reservation, 'find').returns(query);
            sinon.stub(Book, 'find').returns({ lean: async () => [] });

            await ReportService.generate('reservations');

            expect(find.calledOnce).to.equal(true);
        });
    });

    describe('reportController getReport', () => {
        it('returns 404 for an unknown report type', async () => {
            const res = fakeRes();

            await getReport({ params: { type: 'payroll' } }, res);

            expect(res.status.calledWith(404)).to.equal(true);
        });

        it('returns 500 with the strategy message when the database fails', async () => {
            sinon.stub(console, 'error');
            sinon.stub(Reservation, 'find').throws(new Error('db down'));
            const res = fakeRes();

            await getReport({ params: { type: 'reservations' } }, res);

            expect(res.status.calledWith(500)).to.equal(true);
            expect(res.json.firstCall.args[0]).to.deep.equal({ message: 'Failed to load reservation report' });
        });
    });
});
