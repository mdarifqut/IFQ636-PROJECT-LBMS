// LBMS-50: shared helpers used by the report strategies.
const Book = require('../../models/Book');

const DAY_MS = 24 * 60 * 60 * 1000;

const bookMapFor = async (records) => {
    const books = await Book.find({
        bookCopyID: { $in: records.map(r => r.bookCopyID) }
    }).lean();
    return new Map(books.map(b => [b.bookCopyID, b]));
};

const bookInfo = (map, id) => {
    const b = map.get(id);
    return {
        bookCopyID: id,
        title: b?.title || 'Unknown',
        author: b?.author || 'Unknown',
        isbn: b?.isbn || ''
    };
};

module.exports = { DAY_MS, bookMapFor, bookInfo };
