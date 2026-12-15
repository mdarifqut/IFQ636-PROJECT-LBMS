// LBMS-55: An expected error with the HTTP status the API should return, such as 404 not found or 409 request cannot be approved
// OOP Inheritance extends the built-in Error class.
class ExtensionRequestError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.name = 'ExtensionRequestError';
        this.statusCode = statusCode;
    }
}

module.exports = ExtensionRequestError;
