const { expect } = require('chai');
const sinon = require('sinon');

const ReservationQueryService = require(
    '../services/reservation/ReservationQueryService'
);

describe('LBMS-46 ReservationQueryService', () => {

    let Reservation;
    let Book;
    let service;
    let reservationQuery;
    let bookQuery;

    const reservations = [
        {
            _id: '002',
            bookCopyID: 'BC-001',
            readerID: { name: 'Reader B' },
            reservationDate: new Date('2026-12-16'),
            status: 'Waiting'
        },
        {
            _id: '001',
            bookCopyID: 'BC-001',
            readerID: { name: 'Reader A' },
            reservationDate: new Date('2026-12-15'),
            status: 'Reserved'
        },
        {
            _id: '003',
            bookCopyID: 'BC-002',
            readerID: { name: 'Reader C' },
            reservationDate: new Date('2026-12-17'),
            status: 'Waiting'
        }
    ];

    const books = [
        {
            bookCopyID: 'BC-001',
            title: 'Software Engineering',
            author: 'Ian Sommerville',
            availabilityStatus: 'Reserved'
        },
        {
            bookCopyID: 'BC-002',
            title: 'Design Patterns',
            availabilityStatus: 'Borrowed'
        }
    ];

    beforeEach(() => {

        reservationQuery = {
            populate: sinon.stub().returnsThis(),
            sort: sinon.stub().returnsThis(),
            lean: sinon.stub().resolves(reservations)
        };

        bookQuery = {
            select: sinon.stub().returnsThis(),
            lean: sinon.stub().resolves(books)
        };

        Reservation = {
            find: sinon.stub().returns(reservationQuery)
        };

        Book = {
            find: sinon.stub().returns(bookQuery)
        };

        service = new ReservationQueryService({
            Reservation,
            Book
        });
    });

    afterEach(() => {
        sinon.restore();
    });

    it('returns reservations in FIFO order', async () => {

        const result = await service.listWaitlists();

        expect(result.map(r => r._id))
            .to.deep.equal(['001', '002', '003']);
    });

    it('calculates positions separately for each book copy', async () => {

        const result = await service.listWaitlists();

        expect(result.map(r => r.waitlistPosition))
            .to.deep.equal([1, 2, 1]);
    });

    it('includes book details', async () => {

        const result = await service.listWaitlists();

        expect(result[0].book.title)
            .to.equal('Software Engineering');
    });

    it('includes reader details', async () => {

        const result = await service.listWaitlists();

        expect(result[0].reader.name)
            .to.equal('Reader A');
    });

    it('includes reservation date and status', async () => {

        const result = await service.listWaitlists();

        expect(result[0].status)
            .to.equal('Reserved');

        expect(result[0].reservationDate)
            .to.deep.equal(new Date('2026-12-15'));
    });

    it('queries only active reservations', async () => {

        await service.listWaitlists();

        sinon.assert.calledWithExactly(
            Reservation.find,
            {
                status: { $in: ['Waiting', 'Reserved'] }
            }
        );
    });

    it('returns an empty array when no reservations exist', async () => {

        reservationQuery.lean.resolves([]);

        const result = await service.listWaitlists();

        expect(result).to.deep.equal([]);

        sinon.assert.notCalled(Book.find);
    });

    it('handles missing book records', async () => {

        bookQuery.lean.resolves([]);

        const result = await service.listWaitlists();

        expect(result[0].book).to.equal(null);
        expect(result).to.have.lengthOf(3);
    });

    it('handles missing reader records', async () => {

        reservationQuery.lean.resolves([
            {
                ...reservations[0],
                readerID: null
            }
        ]);

        const result = await service.listWaitlists();

        expect(result[0].reader).to.equal(null);
    });

    it('propagates database errors to the controller', async () => {

        reservationQuery.lean.rejects(
            new Error('Database connection failed')
        );

        let caughtError;

        try {
            await service.listWaitlists();
        } catch (error) {
            caughtError = error;
        }

        expect(caughtError).to.be.instanceOf(Error);

        expect(caughtError.message)
            .to.equal('Database connection failed');
    });
});