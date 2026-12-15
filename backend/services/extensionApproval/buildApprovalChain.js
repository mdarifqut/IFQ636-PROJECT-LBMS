const AlreadyReturnedRule = require('./AlreadyReturnedRule');
const OverdueRule = require('./OverdueRule');
const ActiveReservationRule = require('./ActiveReservationRule');

// Links the approval rules in the order they are checked.
// To add a new check write a new ApprovalRule subclass and add it here
const buildApprovalChain = ({ hasActiveReservation } = {}) => {
    const firstRule = new AlreadyReturnedRule();

    firstRule
        .setNext(new OverdueRule())
        .setNext(new ActiveReservationRule(hasActiveReservation));

    return firstRule;
};

module.exports = buildApprovalChain;
