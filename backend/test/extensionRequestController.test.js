const { expect } = require('chai');
const sinon = require('sinon');

const controller = require('../controllers/extensionRequestController');
const ExtensionRequestError = require('../services/extensionApproval/ExtensionRequestError');

// LBMS-55 controller turns service results and errors into HTTP responses
const fakeRes = () => {
    const res = {};
    res.status = sinon.stub().returns(res);
    res.json = sinon.stub().returns(res);
    return res;
};

const LIBRARIAN = { _id: 'librarian1', role: 'Librarian' };

describe('LBMS-55 extensionRequestController', () => {
    afterEach(() => sinon.restore());

    describe('getExtensionRequests', () => {
        it('returns 200 with the list', async () => {
            const rows = [{ _id: 'r1', status: 'Pending' }];
            const list = sinon.stub(controller.service, 'listRequests').resolves(rows);
            const res = fakeRes();

            await controller.getExtensionRequests({ query: {} }, res);

            expect(list.calledWith('Pending')).to.equal(true);
            expect(res.status.calledWith(200)).to.equal(true);
            expect(res.json.calledWith(rows)).to.equal(true);
        });

        it('passes the status filter through', async () => {
            const list = sinon.stub(controller.service, 'listRequests').resolves([]);
            await controller.getExtensionRequests({ query: { status: 'Approved' } }, fakeRes());
            expect(list.calledWith('Approved')).to.equal(true);
        });

        it('returns 400 for an invalid status', async () => {
            sinon.stub(controller.service, 'listRequests')
                .rejects(new ExtensionRequestError(400, 'Status must be Pending, Approved or Rejected'));
            const res = fakeRes();

            await controller.getExtensionRequests({ query: { status: 'x' } }, res);

            expect(res.status.calledWith(400)).to.equal(true);
        });

        it('returns 500 for an unexpected error', async () => {
            sinon.stub(console, 'error');
            sinon.stub(controller.service, 'listRequests').rejects(new Error('db down'));
            const res = fakeRes();

            await controller.getExtensionRequests({ query: {} }, res);

            expect(res.status.calledWith(500)).to.equal(true);
            expect(res.json.firstCall.args[0].message).to.equal('Failed to process extension request');
        });
    });

    describe('approveExtension', () => {
        it('returns 200 and passes the librarian ID to the service', async () => {
            const approve = sinon.stub(controller.service, 'approve')
                .resolves({ request: { status: 'Approved' }, loan: { dueDate: 'd' } });
            const res = fakeRes();

            await controller.approveExtension({ params: { id: 'r1' }, user: LIBRARIAN }, res);

            expect(approve.calledWith('r1', 'librarian1')).to.equal(true);
            expect(res.status.calledWith(200)).to.equal(true);
            expect(res.json.firstCall.args[0]).to.deep.equal({
                message: 'Extension approved',
                extensionRequest: { status: 'Approved' },
                transaction: { dueDate: 'd' }
            });
        });

        it('returns 404 when the request is not found', async () => {
            sinon.stub(controller.service, 'approve')
                .rejects(new ExtensionRequestError(404, 'Extension request not found'));
            const res = fakeRes();

            await controller.approveExtension({ params: { id: 'r1' }, user: LIBRARIAN }, res);

            expect(res.status.calledWith(404)).to.equal(true);
            expect(res.json.calledWith({ message: 'Extension request not found' })).to.equal(true);
        });

        it('returns 409 when an approval rule refuses', async () => {
            sinon.stub(controller.service, 'approve')
                .rejects(new ExtensionRequestError(409, 'Book is overdue, so the loan cannot be extended'));
            const res = fakeRes();

            await controller.approveExtension({ params: { id: 'r1' }, user: LIBRARIAN }, res);

            expect(res.status.calledWith(409)).to.equal(true);
        });

        it('returns 400 for a Mongoose validation error', async () => {
            const error = new Error('bad data');
            error.name = 'ValidationError';
            sinon.stub(controller.service, 'approve').rejects(error);
            const res = fakeRes();

            await controller.approveExtension({ params: { id: 'r1' }, user: LIBRARIAN }, res);

            expect(res.status.calledWith(400)).to.equal(true);
        });
    });

    describe('rejectExtension', () => {
        it('returns 200 with the rejected request', async () => {
            const reject = sinon.stub(controller.service, 'reject').resolves({ status: 'Rejected' });
            const res = fakeRes();

            await controller.rejectExtension({ params: { id: 'r1' }, user: LIBRARIAN }, res);

            expect(reject.calledWith('r1', 'librarian1')).to.equal(true);
            expect(res.status.calledWith(200)).to.equal(true);
            expect(res.json.firstCall.args[0].message).to.equal('Extension rejected');
        });

        it('returns 409 when the request was already decided', async () => {
            sinon.stub(controller.service, 'reject')
                .rejects(new ExtensionRequestError(409, 'Extension request has already been decided'));
            const res = fakeRes();

            await controller.rejectExtension({ params: { id: 'r1' }, user: LIBRARIAN }, res);

            expect(res.status.calledWith(409)).to.equal(true);
        });
    });
});

const READER = { _id: 'reader1', role: 'Reader' };

describe('LBMS-53 extensionRequestController reader routes', () => {
    afterEach(() => sinon.restore());

    describe('requestExtension', () => {
        it('returns 201 and passes the borrowing ID and reader ID to the service', async () => {
            const create = sinon.stub(controller.readerService, 'requestExtension')
                .resolves({ _id: 'r1', status: 'Pending' });
            const res = fakeRes();

            await controller.requestExtension({ body: { borrowingId: 'loan1' }, user: READER }, res);

            expect(create.calledWith('loan1', 'reader1')).to.equal(true);
            expect(res.status.calledWith(201)).to.equal(true);
            expect(res.json.firstCall.args[0]).to.deep.equal({
                message: 'Extension requested',
                extensionRequest: { _id: 'r1', status: 'Pending' }
            });
        });

        it('copes with a missing body', async () => {
            const create = sinon.stub(controller.readerService, 'requestExtension')
                .rejects(new ExtensionRequestError(400, 'Invalid borrowing ID'));
            const res = fakeRes();

            await controller.requestExtension({ user: READER }, res);

            expect(create.calledWith(undefined, 'reader1')).to.equal(true);
            expect(res.status.calledWith(400)).to.equal(true);
        });

        it('returns 403 for another reader loan', async () => {
            sinon.stub(controller.readerService, 'requestExtension')
                .rejects(new ExtensionRequestError(403, 'You can only request an extension for your own loan'));
            const res = fakeRes();

            await controller.requestExtension({ body: { borrowingId: 'loan1' }, user: READER }, res);

            expect(res.status.calledWith(403)).to.equal(true);
        });

        it('returns 409 with the rule message when the loan cannot be extended', async () => {
            sinon.stub(controller.readerService, 'requestExtension')
                .rejects(new ExtensionRequestError(409, 'An extension request is already pending for this loan'));
            const res = fakeRes();

            await controller.requestExtension({ body: { borrowingId: 'loan1' }, user: READER }, res);

            expect(res.status.calledWith(409)).to.equal(true);
            expect(res.json.calledWith({
                message: 'An extension request is already pending for this loan'
            })).to.equal(true);
        });
    });

    describe('getMyExtensionRequests', () => {
        it('returns 200 with the reader requests', async () => {
            const rows = [{ _id: 'r1', status: 'Pending' }];
            const list = sinon.stub(controller.readerService, 'listMyRequests').resolves(rows);
            const res = fakeRes();

            await controller.getMyExtensionRequests({ user: READER }, res);

            expect(list.calledWith('reader1')).to.equal(true);
            expect(res.status.calledWith(200)).to.equal(true);
            expect(res.json.calledWith(rows)).to.equal(true);
        });

        it('returns 500 for an unexpected error', async () => {
            sinon.stub(console, 'error');
            sinon.stub(controller.readerService, 'listMyRequests').rejects(new Error('db down'));
            const res = fakeRes();

            await controller.getMyExtensionRequests({ user: READER }, res);

            expect(res.status.calledWith(500)).to.equal(true);
        });
    });
});
