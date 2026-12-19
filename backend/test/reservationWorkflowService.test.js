const assert = require('node:assert/strict');
const ReservationWorkflowService = require('../services/reservation/ReservationWorkflowService');

describe('LBMS-57 / LBMS-59 ReservationWorkflowService', () => {
    const session = {};
    const reader = 'reader-1';
    const copy = { _id: 'book-1', bookCopyID: 'BC-1', availabilityStatus: 'Borrowed' };
    const first = { _id: '1', bookCopyID: 'BC-1', readerID: reader,
        status: 'Waiting', reservationDate: '2026-12-01T00:00:00Z' };
    const second = { ...first, _id: '2', readerID: 'reader-2',
        reservationDate: '2026-12-02T00:00:00Z' };
    const query = data => ({ session: () => ({ lean: async () => data,
        then: resolve => Promise.resolve(data).then(resolve) }), lean: async () => data });

    function setup({ book = copy, queue = [], loan = { readerID: 'borrower', status: 'Approved', bookCopyID: 'BC-1' } } = {}) {
        const writes = [];
        const Book = {
            findOneAndUpdate: async (filter, update, options) => {
                assert.equal(options.session, session);
                assert.deepEqual(update, { $inc: { __v: 1 } });
                return book;
            },
            updateOne: async (filter, update, options) => {
                assert.equal(options.session, session);
                writes.push(['book', update.$set.availabilityStatus]);
            }
        };
        const Reservation = {
            find: () => query(queue),
            create: async ([data], options) => {
                assert.equal(options.session, session);
                writes.push(['create', data]);
                const plain = { ...data, _id: '3', reservationDate: '2026-12-03T00:00:00Z' };
                return [{ ...plain, toObject: () => plain }];
            },
            findOneAndUpdate: async (filter, update, options) => {
                assert.equal(options.session, session);
                writes.push(['reservation', filter._id, update.$set.status]);
                return { _id: filter._id, ...update.$set };
            }
        };
        const BorrowingTransaction = {
            findOne: () => query(loan),
            find: () => query(loan ? [loan] : []),
            create: async ([data], options) => {
                assert.equal(options.session, session);
                writes.push(['request', data]);
                return [data];
            }
        };
        return { service: new ReservationWorkflowService({ Book, Reservation, BorrowingTransaction }), writes };
    }

    it('adds a reader to the end of the FIFO queue', async () => {
        const { service, writes } = setup({ queue: [first, second] });
        const result = await service.reserve('BC-1', 'reader-3', session);
        assert.equal(result.waitlistPosition, 3);
        assert.equal(writes[0][1].status, 'Waiting');
    });
    it('rejects reserving an available copy', async () => {
        const { service } = setup({ book: { ...copy, availabilityStatus: 'Available' } });
        await assert.rejects(service.reserve('BC-1', reader, session), { statusCode: 409 });
    });
    it('rejects reservation of own borrowing', async () => {
        const { service } = setup();
        await assert.rejects(service.reserve('BC-1', 'borrower', session), { statusCode: 409 });
    });
    it('rejects a duplicate active reservation', async () => {
        const { service } = setup({ queue: [first] });
        await assert.rejects(service.reserve('BC-1', reader, session), { statusCode: 409 });
    });
    it('rejects borrowed status without an approved loan', async () => {
        const { service } = setup({ loan: null });
        await assert.rejects(service.reserve('BC-1', reader, session), { statusCode: 409 });
    });
    it('allocates a returned book to the first FIFO reader', async () => {
        const { service, writes } = setup({ queue: [second, first] });
        await service.allocateReturnedBook(copy, session);
        assert.deepEqual(writes, [['reservation', '1', 'Reserved'], ['book', 'Reserved']]);
    });
    it('returns a book to Available when there is no queue', async () => {
        const { service, writes } = setup();
        assert.equal(await service.allocateReturnedBook(copy, session), null);
        assert.deepEqual(writes, [['book', 'Available']]);
    });
    it('permits only the highest-priority reader to request a reserved copy', async () => {
        const book = { ...copy, availabilityStatus: 'Reserved' };
        const { service } = setup({ book, queue: [{ ...first, status: 'Reserved' }, second], loan: null });
        await assert.rejects(service.request('BC-1', 'reader-2', session), { statusCode: 409 });
        const result = await service.request('BC-1', reader, session);
        assert.equal(result.status, 'Pending');
    });
    it('marks the allocated reservation fulfilled during approval', async () => {
        const { service, writes } = setup();
        await service.fulfill({ ...first, status: 'Reserved' }, session);
        assert.deepEqual(writes, [['reservation', '1', 'Fulfilled']]);
    });
    it('returns reader-specific catalogue permissions', async () => {
        const { service } = setup({ queue: [first] });
        const [mine] = await service.catalogue([copy], reader);
        const [other] = await service.catalogue([copy], 'reader-3');
        const [borrower] = await service.catalogue([copy], 'borrower');
        assert.equal(mine.canReserve, false);
        assert.equal(mine.waitlistPosition, 1);
        assert.equal(other.canReserve, true);
        assert.equal(borrower.canReserve, false);
        assert.equal(borrower.isBorrowedByMe, true);
    });
    it('exposes a reserved copy for borrowing only to its allocated reader', async () => {
        const book = { ...copy, availabilityStatus: 'Reserved' };
        const { service } = setup({ book, queue: [{ ...first, status: 'Reserved' }], loan: null });
        assert.equal((await service.catalogue([book], reader))[0].canBorrow, true);
        assert.equal((await service.catalogue([book], 'reader-2'))[0].canBorrow, false);
    });
});
