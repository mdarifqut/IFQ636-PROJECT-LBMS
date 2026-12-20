import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import axiosInstance from '../axiosConfig';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-AU') : '—');
const bookCell = (r) => `${r.book.title} (${r.book.bookCopyID})`;

// Display only: columns and labels for the table. The backend (ReportService)
// chooses the report strategy from the type in the URL.
const REPORTS = {
  borrowing: {
    label: 'Borrowing Report',
    columns: [
      ['Book', bookCell], ['Author', (r) => r.book.author],
      ['Reader', (r) => r.readerName], ['Borrowed', (r) => fmt(r.borrowingDate)],
      ['Due', (r) => fmt(r.dueDate)], ['Returned', (r) => fmt(r.returnDate)],
      ['Status', (r) => r.status]
    ]
  },
  overdue: {
    label: 'Overdue Books Report',
    columns: [
      ['Book', bookCell], ['Author', (r) => r.book.author],
      ['Reader', (r) => r.readerName], ['Due', (r) => fmt(r.dueDate)],
      ['Days overdue', (r) => r.daysOverdue]
    ]
  },
  reservations: {
    label: 'Reservation Report',
    columns: [
      ['Book', bookCell], ['Author', (r) => r.book.author],
      ['Reader', (r) => r.readerName], ['Reserved', (r) => fmt(r.reservationDate)],
      ['Waitlist position', (r) => r.waitlistPosition ?? '—'],
      ['Status', (r) => r.status]
    ]
  }
};

const Reports = () => {
  const { user } = useAuth();
  const [type, setType] = useState('borrowing');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.role !== 'Librarian') return;
    setRows(null);
    setError('');
    axiosInstance
      .get(`/api/reports/${type}`, {
        headers: { Authorization: `Bearer ${user.token}` }
      })
      .then((res) => setRows(res.data))
      .catch(() => setError('Failed to load report'));
  }, [user, type]);

  if (user?.role !== 'Librarian') {
    return <div className="p-6">Librarian access only.</div>;
  }

  const { columns } = REPORTS[type];

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <h1 className="text-2xl font-bold mb-4">Reports</h1>
      <div className="flex gap-2 mb-4">
        {Object.entries(REPORTS).map(([key, { label }]) => (
          <button
            key={key}
            type="button"
            onClick={() => setType(key)}
            className={`px-4 py-2 rounded ${
              type === key ? 'bg-blue-600 text-white' : 'bg-gray-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="text-red-600">{error}</p>}
      {!error && !rows && <p>Loading...</p>}
      {rows && rows.length === 0 && <p>No records found.</p>}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto bg-white rounded shadow-md border">
          <table className="w-full text-left">
            <thead className="bg-gray-100">
              <tr>
                {columns.map(([h]) => <th key={h} className="p-3">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  {columns.map(([h, get]) => <td key={h} className="p-3">{get(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default Reports;