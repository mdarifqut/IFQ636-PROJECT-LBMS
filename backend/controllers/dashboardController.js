const Book = require('../models/Book');
const BorrowingTransaction = require('../models/BorrowingTransaction');

const getDashboard = async (req, res) => {
  try {
    const [availableBooks, borrowedBooks, overdueBooks, pendingRequests] =
      await Promise.all([
        Book.countDocuments({ availabilityStatus: 'Available' }),
        Book.countDocuments({ availabilityStatus: 'Borrowed' }),
        BorrowingTransaction.countDocuments({
          status: 'Approved',
          dueDate: { $lt: new Date() }
        }),
        BorrowingTransaction.countDocuments({ status: 'Pending' })
      ]);

    res.json({
      activeBooks: availableBooks + borrowedBooks,
      availableBooks,
      borrowedBooks,
      overdueBooks,
      pendingRequests,
      activeReservations: null, // not recorded yet
      pendingExtensions: null   // not recorded yet
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ message: 'Failed to load dashboard' });
  }
};

module.exports = { getDashboard };