const ApprovalRule = require('./ApprovalRule');

// LBMS-55 Prevent approval if the book has already been returned.
// Also refuses loaning book that were never active i.e. still Pending or Rejected.
//Inheritance extends ApprovalRule and polymorphism its own check() Oop Priciples
class AlreadyReturnedRule extends ApprovalRule {
    async check({ borrowing }) {
        if (borrowing.status === 'Returned') {
            return ApprovalRule.refuse(
                'Book has already been returned, so the loan cannot be extended'
            );
        }

        if (borrowing.status !== 'Approved') {
            return ApprovalRule.refuse(
                'Only an active loan can be extended'
            );
        }

        return ApprovalRule.pass();
    }
}

module.exports = AlreadyReturnedRule;
