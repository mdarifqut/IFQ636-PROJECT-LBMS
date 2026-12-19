// LBMS-52: A book is overdue when it is still borrowed (status Approved)
// and its due date has passed. Pending, Rejected and Returned are never overdue.
// Nothing is saved to the database, overdue is worked out each time loans are read.

// For one loan, e.g. when building a list
const isOverdue = (loan, now = new Date()) =>
    loan.status === 'Approved' &&
    Boolean(loan.dueDate) &&
    new Date(loan.dueDate) < now;

// The same rule as a MongoDB filter, so the database returns only overdue loans
const overdueFilter = (now = new Date()) => ({
    status: 'Approved',
    dueDate: { $lt: now }
});

module.exports = { isOverdue, overdueFilter };
