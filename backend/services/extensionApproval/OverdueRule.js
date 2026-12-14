const ApprovalRule = require('./ApprovalRule');

// LBMS-55 Prevent approval if the borrowed book is overdue.
// Uses the loan's current dueDate, which may already have been extended
// Inheritance extends ApprovalRule and polymorphism its own check() OOP priciples
class OverdueRule extends ApprovalRule {
    async check({ borrowing, now }) {
        if (!borrowing.dueDate) {
            return ApprovalRule.refuse('Loan has no due date');
        }

        if (new Date(borrowing.dueDate).getTime() < now.getTime()) {
            return ApprovalRule.refuse(
                'Book is overdue, so the loan cannot be extended'
            );
        }

        return ApprovalRule.pass();
    }
}

module.exports = OverdueRule;
