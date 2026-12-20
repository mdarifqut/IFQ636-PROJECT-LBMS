// LBMS-50 Strategy pattern: the common interface for every librarian report.
// Each report is one strategy. ReportService picks the strategy at run time,
// so adding a new report means adding a class, not editing existing ones.
class ReportStrategy {
    // Route name, e.g. GET /api/reports/<key>
    get key() {
        throw new Error('ReportStrategy.key must be implemented by a subclass');
    }

    // Message sent with HTTP 500 when the report cannot be built
    get failureMessage() {
        throw new Error('ReportStrategy.failureMessage must be implemented by a subclass');
    }

    // Returns the report rows. `now` is passed in so tests can fix the time.
    async generate(now = new Date()) { // eslint-disable-line no-unused-vars
        throw new Error('ReportStrategy.generate must be implemented by a subclass');
    }
}

module.exports = ReportStrategy;
