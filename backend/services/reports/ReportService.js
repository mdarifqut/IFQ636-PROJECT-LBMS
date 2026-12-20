// LBMS-50 Strategy pattern: the context. It owns the list of strategies and
// chooses one from the report type in the request (borrowing, overdue, reservations).
const BorrowingReportStrategy = require('./BorrowingReportStrategy');
const OverdueReportStrategy = require('./OverdueReportStrategy');
const ReservationReportStrategy = require('./ReservationReportStrategy');

class UnknownReportError extends Error {
    constructor(type) {
        super(`Unknown report type: ${type}`);
        this.name = 'UnknownReportError';
    }
}

const strategies = new Map(
    [new BorrowingReportStrategy(), new OverdueReportStrategy(), new ReservationReportStrategy()]
        .map(s => [s.key, s])
);

// Strategy selection happens here, on the server
const getStrategy = (type) => {
    const strategy = strategies.get(type);
    if (!strategy) throw new UnknownReportError(type);
    return strategy;
};

const generate = (type, now = new Date()) => getStrategy(type).generate(now);

const types = () => [...strategies.keys()];

module.exports = { generate, getStrategy, types, UnknownReportError };
