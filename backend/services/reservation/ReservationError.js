// LBMS-46: Custom exception for reservation operations.
class ReservationError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.name = 'ReservationError';
        this.statusCode = statusCode;
    }
}

module.exports = ReservationError;
