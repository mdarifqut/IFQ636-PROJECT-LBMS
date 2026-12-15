const { expect } = require('chai');
const sinon = require('sinon');

const ExtensionApprovalService = require('../services/extensionApproval/ExtensionApprovalService');
const ExtensionRequestError = require('../services/extensionApproval/ExtensionRequestError');

// LBMS-55 ExtensionApprovalService, tested with fake models no database
const NOW = new Date('2026-12-15T10:00:00Z');
const REQUEST_ID = '64b000000000000000000001';
const LOAN_ID = '64b000000000000000000002';
const LIBRARIAN_ID = '64b000000000000000000003';
const DUE = new Date('2026-12-20T10:00:00Z');

// Fake for a Mongoose query such as find().sort().populate().lean().
const fakeQuery = (result) => {
    const query = {
        sort: () => query,
        populate: () => query,
        select: () => query,
        lean: async () => result
    };
    return query;
};

const pendingRequest = () => ({
    _id: REQUEST_ID,
    borrowingId: LOAN_ID,
    bookCopyID: 'BC-1',
    status: 'Pending'
});

const activeLoan = () => ({
    _id: LOAN_ID,
    bookCopyID: 'BC-1',
    readerID: 'reader1',
    status: 'Approved',
    dueDate: DUE
});

const expectServiceError = async (promise, statusCode, messagePattern) => {
    let error;
    try {
        await promise;
    } catch (err) {
        error = err;
    }
    expect(error, 'expected an error').to.be.instanceOf(ExtensionRequestError);
    expect(error.statusCode).to.equal(statusCode);
    if (messagePattern) {
        expect(error.message).to.match(messagePattern);
    }
};

describe('LBMS-55 ExtensionApprovalService', () => {
    let ExtensionRequest;
    let BorrowingTransaction;
    let Book;
    let approvalChain;
    let runInTransaction;
    let service;

    beforeEach(() => {
        ExtensionRequest = {
            find: sinon.stub(),
            findById: sinon.stub().resolves(pendingRequest()),
            findOneAndUpdate: sinon.stub().callsFake(async (filter, update) => ({
                ...pendingRequest(),
                ...update.$set
            })),
            exists: sinon.stub().resolves(null)
        };
        BorrowingTransaction = {
            findById: sinon.stub().resolves(activeLoan()),
            findOneAndUpdate: sinon.stub().callsFake(async (filter, update) => ({
                ...activeLoan(),
                ...update.$set
            }))
        };
        Book = { find: sinon.stub() };
        approvalChain = { handle: sinon.stub().resolves({ approved: true }) };
        runInTransaction = sinon.stub().callsFake(async (work) => work('session'));

        service = new ExtensionApprovalService({
            ExtensionRequest,
            BorrowingTransaction,
            Book,
            approvalChain,
            clock: () => NOW,
            runInTransaction
        });
    });

    describe('listRequests', () => {
        it('returns requests with reader, book, due date, request date and status', async () => {
            ExtensionRequest.find.returns(fakeQuery([{
                _id: REQUEST_ID,
                status: 'Pending',
                requestDate: NOW,
                bookCopyID: 'BC-1',
                currentDueDate: new Date('2026-12-01T00:00:00Z'),
                readerID: { _id: 'reader1', name: 'Ava Reader', email: 'ava@example.com' },
                borrowingId: { _id: LOAN_ID, dueDate: DUE, status: 'Approved' },
                newDueDate: null,
                decisionDate: null
            }]));
            Book.find.returns(fakeQuery([{
                bookCopyID: 'BC-1', title: 'Dune', author: 'Frank Herbert', isbn: '123'
            }]));

            const [row] = await service.listRequests('Pending');

            expect(ExtensionRequest.find.calledWith({ status: 'Pending' })).to.equal(true);
            expect(row.reader.name).to.equal('Ava Reader');
            expect(row.book).to.deep.equal({
                bookCopyID: 'BC-1', title: 'Dune', author: 'Frank Herbert', isbn: '123'
            });
            expect(row.currentDueDate).to.equal(DUE);
            expect(row.requestDate).to.equal(NOW);
            expect(row.status).to.equal('Pending');
        });

        it('defaults to Pending requests', async () => {
            ExtensionRequest.find.returns(fakeQuery([]));
            Book.find.returns(fakeQuery([]));
            await service.listRequests();
            expect(ExtensionRequest.find.calledWith({ status: 'Pending' })).to.equal(true);
        });

        it('still returns a request whose book or reader was deleted', async () => {
            ExtensionRequest.find.returns(fakeQuery([{
                _id: REQUEST_ID,
                status: 'Pending',
                bookCopyID: 'BC-GONE',
                currentDueDate: DUE,
                readerID: null,
                borrowingId: null
            }]));
            Book.find.returns(fakeQuery([]));

            const [row] = await service.listRequests('Pending');

            expect(row.reader).to.equal(null);
            expect(row.book.title).to.equal(null);
            expect(row.currentDueDate).to.equal(DUE);
        });

        it('rejects an unknown status with 400', async () => {
            await expectServiceError(service.listRequests('Cancelled'), 400, /Status/);
        });
    });

    describe('approve', () => {
        it('extends the due date by 14 days and marks the request Approved', async () => {
            const { request, loan } = await service.approve(REQUEST_ID, LIBRARIAN_ID);

            const expectedDue = new Date('2027-01-03T10:00:00Z');
            expect(loan.dueDate.getTime()).to.equal(expectedDue.getTime());
            expect(request.status).to.equal('Approved');
            expect(request.newDueDate.getTime()).to.equal(expectedDue.getTime());
            expect(request.decidedBy).to.equal(LIBRARIAN_ID);
            expect(request.decisionDate).to.equal(NOW);
        });

        it('runs inside one transaction', async () => {
            await service.approve(REQUEST_ID, LIBRARIAN_ID);
            expect(runInTransaction.calledOnce).to.equal(true);
            const [, , options] = BorrowingTransaction.findOneAndUpdate.firstCall.args;
            expect(options.session).to.equal('session');
        });

        it('only updates the loan if it is unchanged since it was read', async () => {
            await service.approve(REQUEST_ID, LIBRARIAN_ID);
            const [filter] = BorrowingTransaction.findOneAndUpdate.firstCall.args;
            expect(filter).to.deep.equal({ _id: LOAN_ID, status: 'Approved', dueDate: DUE });
        });

        it('passes the request, loan and current time to the approval rules', async () => {
            await service.approve(REQUEST_ID, LIBRARIAN_ID);
            const [context] = approvalChain.handle.firstCall.args;
            expect(context.now).to.equal(NOW);
            expect(context.borrowing._id).to.equal(LOAN_ID);
            expect(context.request._id).to.equal(REQUEST_ID);
        });

        it('returns 400 for an invalid ID', async () => {
            await expectServiceError(service.approve('not-an-id', LIBRARIAN_ID), 400);
            expect(ExtensionRequest.findById.called).to.equal(false);
        });

        it('returns 404 when the request does not exist', async () => {
            ExtensionRequest.findById.resolves(null);
            await expectServiceError(service.approve(REQUEST_ID, LIBRARIAN_ID), 404, /not found/);
        });

        it('returns 409 when the request was already decided', async () => {
            ExtensionRequest.findById.resolves({ ...pendingRequest(), status: 'Rejected' });
            await expectServiceError(service.approve(REQUEST_ID, LIBRARIAN_ID), 409, /already been decided/);
            expect(BorrowingTransaction.findOneAndUpdate.called).to.equal(false);
        });

        it('returns 404 when the loan does not exist', async () => {
            BorrowingTransaction.findById.resolves(null);
            await expectServiceError(service.approve(REQUEST_ID, LIBRARIAN_ID), 404, /Borrowing record/);
        });

        it('returns 409 and changes nothing when a rule refuses', async () => {
            approvalChain.handle.resolves({
                approved: false, statusCode: 409, message: 'Book is overdue'
            });
            await expectServiceError(service.approve(REQUEST_ID, LIBRARIAN_ID), 409, /overdue/);
            expect(BorrowingTransaction.findOneAndUpdate.called).to.equal(false);
            expect(ExtensionRequest.findOneAndUpdate.called).to.equal(false);
        });

        it('returns 409 when the loan changed while processing', async () => {
            BorrowingTransaction.findOneAndUpdate.resolves(null);
            await expectServiceError(service.approve(REQUEST_ID, LIBRARIAN_ID), 409, /Loan changed/);
            expect(ExtensionRequest.findOneAndUpdate.called).to.equal(false);
        });

        it('returns 409 when another librarian decided it at the same time', async () => {
            ExtensionRequest.findOneAndUpdate.resolves(null);
            await expectServiceError(service.approve(REQUEST_ID, LIBRARIAN_ID), 409, /already been decided/);
        });
    });

    describe('reject', () => {
        it('marks a Pending request Rejected and records who decided', async () => {
            const request = await service.reject(REQUEST_ID, LIBRARIAN_ID);
            expect(request.status).to.equal('Rejected');
            expect(request.decidedBy).to.equal(LIBRARIAN_ID);
            expect(request.decisionDate).to.equal(NOW);
            const [filter] = ExtensionRequest.findOneAndUpdate.firstCall.args;
            expect(filter).to.deep.equal({ _id: REQUEST_ID, status: 'Pending' });
        });

        it('does not change the loan', async () => {
            await service.reject(REQUEST_ID, LIBRARIAN_ID);
            expect(BorrowingTransaction.findOneAndUpdate.called).to.equal(false);
        });

        it('returns 400 for an invalid ID', async () => {
            await expectServiceError(service.reject('bad', LIBRARIAN_ID), 400);
        });

        it('returns 404 when the request does not exist', async () => {
            ExtensionRequest.findOneAndUpdate.resolves(null);
            ExtensionRequest.exists.resolves(null);
            await expectServiceError(service.reject(REQUEST_ID, LIBRARIAN_ID), 404);
        });

        it('returns 409 when the request was already decided', async () => {
            ExtensionRequest.findOneAndUpdate.resolves(null);
            ExtensionRequest.exists.resolves({ _id: REQUEST_ID });
            await expectServiceError(service.reject(REQUEST_ID, LIBRARIAN_ID), 409);
        });
    });
});
