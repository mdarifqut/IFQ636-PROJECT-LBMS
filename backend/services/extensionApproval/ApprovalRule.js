// LBMS-55: Base class for the checks run before an extension is approved
// Design pattern: Chain of Responsibility / Middleware
// Each rule checks one condition. If the check fails then chain stops and the return false. 
// If it passes then request moves to the next rule
// OOP: Abstraction
// ApprovalRule defines how every rule behaves but cannot be created on its own. 
// Each subclass only has to say what it checks, in check().
class ApprovalRule {
    constructor() {
        if (new.target === ApprovalRule) {
            throw new TypeError(
                'ApprovalRule is abstract and cannot be created directly'
            );
        }
        this.nextRule = null;
    }

    // Links the next rule and returns it, so rules can be chained like first.setNext(second).setNext(third)
    setNext(rule) {
        if (!(rule instanceof ApprovalRule)) {
            throw new TypeError('Next rule must be an ApprovalRule');
        }
        this.nextRule = rule;
        return rule;
    }

    // Runs this rule, then passes the request along the chain.
    async handle(context) {
        const result = await this.check(context);

        if (!result.approved) {
            return result;
        }

        return this.nextRule
            ? this.nextRule.handle(context)
            : ApprovalRule.pass();
    }

    // Subclasses must override this and return pass or refuse.
    async check(context) {
        throw new Error(`${this.constructor.name} must implement check()`);
    }

    static pass() {
        return { approved: true };
    }

    static refuse(message) {
        return { approved: false, statusCode: 409, message };
    }
}

module.exports = ApprovalRule;
