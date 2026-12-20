const ReportService = require('../services/reports/ReportService');

// GET /api/reports/:type  (borrowing | overdue | reservations)
// The controller only handles HTTP. ReportService picks the report strategy.
const getReport = async (req, res) => {
    const type = req.params.type;
    try {
        res.json(await ReportService.generate(type));
    } catch (error) {
        if (error instanceof ReportService.UnknownReportError) {
            return res.status(404).json({ message: error.message });
        }
        console.error(`${type} report error:`, error);
        res.status(500).json({ message: ReportService.getStrategy(type).failureMessage });
    }
};

// Named handlers kept so existing callers and tests still work
const forType = (type) => (req, res) => getReport({ ...req, params: { type } }, res);

const getBorrowingReport = forType('borrowing');
const getOverdueReport = forType('overdue');
const getReservationReport = forType('reservations');

module.exports = { getReport, getBorrowingReport, getOverdueReport, getReservationReport };
