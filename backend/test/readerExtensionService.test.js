const { expect } = require('chai');
const sinon = require('sinon');

const ReaderExtensionService = require('../services/extensionApproval/ReaderExtensionService');
const ExtensionRequestError = require('../services/extensionApproval/ExtensionRequestError');
const buildApprovalChain = require('../services/extensionApproval/buildApprovalChain');

// LBMS-53 ReaderExtensionService, tested with fake models no database
const NOW = new Date('2026-12-15T10:00:00Z');
const LOAN_ID = '64b000000000000000000002';
const READER_ID = '64b000000000000000000004';
const OTHER_READER_ID = '64b000000000000000000005';
const DUE = new Date('2026-12-20T10:00:00Z');

const activeLoan = (overrides = {}) => ({
    _id: LOAN_ID,
    bookCopyID: 'BC-1',
    readerID: READER_ID,
    status: 'Approved',
    dueDate: DUE,
    ...overrides
});

// Fake for a Mongoose query such as find().sort().select().lean().
const fakeQuery = (result) => {
    const query = {
        sort: sinon.stub().returnsThis(),
        select: sinon.stub().returnsThis(),
        lean: async () => result
    };
    return query;
};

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

describe('LBMS-53 ReaderExtensionService', () => {
    let ExtensionRequest;
    let BorrowingTransaction;
    let approvalChain;
    let service;

    beforeEach(() => {
        ExtensionRequest = {
            find: sinon.stub(),
            exists: sinon.stub().resolves(null),
            create: sinon.stub().callsFake(async (doc) => ({
                _id: 'new-request', status: 'Pending', ...doc
            }))
        };
        BorrowingTransaction = {
            findById: sinon.stub().resolves(activeLoan())
        };
        approvalChain = { handle: sinon.stub().resolves({ approved: true }) };

        service = new ReaderExtensionService({
            ExtensionRequest,
            BorrowingTransaction,
            approvalChain,
            clock: () => NOW
        });
    });

    describe('requestExtension', () => {
        it('creates a Pending request with the loan current due date', async () => {
            const request = await service.requestExtension(LOAN_ID, READER_ID);

            const [doc] = ExtensionRequest.create.firstCall.args;
            expect(doc).to.deep.equal({
                borrowingId: LOAN_ID,
                readerID: READER_ID,
                bookCopyID: 'BC-1',
                currentDueDate: DUE,
                requestDate: NOW
            });
            expect(request.status).to.equal('Pending');
        });

        it('passes the loan and current time to the approval rules', async () => {
            await service.requestExtension(LOAN_ID, READER_ID);
            const [context] = approvalChain.handle.firstCall.args;
            expect(context.borrowing._id).to.equal(LOAN_ID);
            expect(context.now).to.equal(NOW);
        });

        it('returns 400 for an invalid ID', async () => {
            await expectServiceError(service.requestExtension('bad', READER_ID), 400);
            expect(BorrowingTransaction.findById.called).to.equal(false);
        });

        it('returns 400 when no ID is sent', async () => {
            await expectServiceError(service.requestExtension(undefined, READER_ID), 400);
        });

        it('returns 404 when the loan does not exist', async () => {
            BorrowingTransaction.findById.resolves(null);
            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 404, /not found/);
        });

        it('returns 403 for another reader loan', async () => {
            await expectServiceError(
                service.requestExtension(LOAN_ID, OTHER_READER_ID), 403, /your own loan/
            );
            expect(ExtensionRequest.create.called).to.equal(false);
        });

        it('returns 409 when a request is already pending for the loan', async () => {
            ExtensionRequest.exists.resolves({ _id: 'existing' });
            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 409, /already pending/);
            const [filter] = ExtensionRequest.exists.firstCall.args;
            expect(filter).to.deep.equal({ borrowingId: LOAN_ID, status: 'Pending' });
            expect(ExtensionRequest.create.called).to.equal(false);
        });

        it('returns 409 and creates nothing when a rule refuses', async () => {
            approvalChain.handle.resolves({
                approved: false, statusCode: 409, message: 'Book is overdue'
            });
            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 409, /overdue/);
            expect(ExtensionRequest.create.called).to.equal(false);
        });

        it('returns 409 when two requests are made at the same time', async () => {
            ExtensionRequest.create.rejects(Object.assign(new Error('E11000'), { code: 11000 }));
            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 409, /already pending/);
        });

        it('rethrows other database errors', async () => {
            ExtensionRequest.create.rejects(new Error('db down'));
            let error;
            try {
                await service.requestExtension(LOAN_ID, READER_ID);
            } catch (err) {
                error = err;
            }
            expect(error.message).to.equal('db down');
            expect(error).to.not.be.instanceOf(ExtensionRequestError);
        });
    });

    describe('requestExtension with the real approval rules', () => {
        beforeEach(() => {
            service = new ReaderExtensionService({
                ExtensionRequest,
                BorrowingTransaction,
                approvalChain: buildApprovalChain(),
                clock: () => NOW
            });
        });

        it('allows an active loan that is not overdue', async () => {
            await service.requestExtension(LOAN_ID, READER_ID);
            expect(ExtensionRequest.create.calledOnce).to.equal(true);
        });

        it('refuses an overdue loan', async () => {
            BorrowingTransaction.findById.resolves(
                activeLoan({ dueDate: new Date('2026-12-01T00:00:00Z') })
            );
            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 409, /overdue/);
        });

        it('refuses a returned loan', async () => {
            BorrowingTransaction.findById.resolves(activeLoan({ status: 'Returned' }));
            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 409, /returned/);
        });

        it('refuses a loan that was never approved', async () => {
            BorrowingTransaction.findById.resolves(activeLoan({ status: 'Pending' }));
            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 409, /active loan/);
        });

        it('refuses when another reader has an active reservation', async () => {
            const hasActiveReservation = sinon.stub().resolves(true);
            service = new ReaderExtensionService({
                ExtensionRequest,
                BorrowingTransaction,
                approvalChain: buildApprovalChain({ hasActiveReservation }),
                clock: () => NOW
            });

            await expectServiceError(service.requestExtension(LOAN_ID, READER_ID), 409, /reservation/);
            expect(hasActiveReservation.calledWith({ bookCopyID: 'BC-1', readerID: READER_ID }))
                .to.equal(true);
        });
    });

    describe('listMyRequests', () => {
        it('returns only the reader requests, newest first', async () => {
            const rows = [{ _id: 'r1', borrowingId: LOAN_ID, status: 'Pending' }];
            const query = fakeQuery(rows);
            ExtensionRequest.find.returns(query);

            const result = await service.listMyRequests(READER_ID);

            expect(ExtensionRequest.find.calledWith({ readerID: READER_ID })).to.equal(true);
            expect(query.sort.calledWith({ requestDate: -1 })).to.equal(true);
            expect(result).to.equal(rows);
        });
    });
});
