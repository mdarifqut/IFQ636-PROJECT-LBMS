import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import axiosInstance from '../axiosConfig';

// LBMS-46: View active reservation waitlists in FIFO order.
const ReservationWaitlist = ({ refreshKey = 0 }) => {
  const { user } = useAuth();
  const token = user?.token;
  const isLibrarian = user?.role === 'Librarian';

  const [reservations, setReservations] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [refreshCount, setRefreshCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isLibrarian || !token) return;

    const controller = new AbortController();

    const fetchWaitlist = async () => {
      setLoading(true);
      setError('');

      try {
        const response = await axiosInstance.get(
          '/api/borrowing/waitlist',
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal
          }
        );

        if (!controller.signal.aborted) {
          setReservations(response.data);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setReservations([]);
          setError(
            err.response?.data?.message ||
            'Failed to load reservation waitlist'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchWaitlist();

    return () => controller.abort();
  }, [isLibrarian, token, refreshCount, refreshKey]);

  const searchText = search.trim().toLowerCase();

  // Retain the positions and ordering calculated by the backend.
  const filteredReservations = reservations.filter((reservation) => {
    const matchesStatus =
      filter === 'All' || reservation.status === filter;

    const matchesSearch = [
      reservation.bookCopyID,
      reservation.book?.title,
      reservation.book?.author,
      reservation.book?.isbn,
      reservation.reader?.name,
      reservation.reader?.email
    ].some((value) =>
      String(value || '').toLowerCase().includes(searchText)
    );

    return matchesStatus && matchesSearch;
  });

  const formatDate = (value) =>
    value
      ? new Date(value).toLocaleString('en-AU', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        })
      : '-';

  const statusClass = (status) => {
    switch (status) {
      case 'Waiting':
        return 'bg-yellow-100 text-yellow-800';
      case 'Reserved':
        return 'bg-green-100 text-green-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  if (!isLibrarian || !token) return null;

  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold mb-2">
        Reservation Waitlist
      </h2>

      <p className="text-gray-600 mb-6">
        View active reservations in first-in, first-out order
        for each physical book copy.
      </p>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {['All', 'Waiting', 'Reserved'].map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
            className={`px-4 py-2 rounded ${
              filter === item
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700'
            }`}
          >
            {item} ({item === 'All'
              ? reservations.length
              : reservations.filter((r) => r.status === item).length})
          </button>
        ))}

        <button
          type="button"
          onClick={() => setRefreshCount((previous) => previous + 1)}
          disabled={loading}
          className="ml-auto px-4 py-2 bg-gray-600 text-white rounded disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      <div className="mb-6">
        <label htmlFor="reservation-search" className="block font-medium mb-1">
          Search reservations
        </label>
        <input
          id="reservation-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by title, author, ISBN, copy ID or reader"
          className="w-full max-w-lg p-2 border rounded"
        />
      </div>

      {loading ? (
        <p role="status">Loading reservation waitlist...</p>
      ) : error ? (
        <div role="alert" className="mb-4 p-3 bg-red-100 text-red-800 rounded">
          {error}
        </div>
      ) : filteredReservations.length === 0 ? (
        <p role="status" className="text-gray-500">
          {reservations.length === 0
            ? 'No active reservations found.'
            : 'No reservations match your search or filter.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border">
            <thead className="bg-gray-100">
              <tr>
                <th scope="col" className="border p-3 text-left">Book</th>
                <th scope="col" className="border p-3 text-left">Reader</th>
                <th scope="col" className="border p-3 text-left">Reservation Date</th>
                <th scope="col" className="border p-3 text-left">Waitlist Position</th>
                <th scope="col" className="border p-3 text-left">Reservation Status</th>
                <th scope="col" className="border p-3 text-left">Book Availability</th>
              </tr>
            </thead>

            <tbody>
              {filteredReservations.map((reservation) => (
                <tr key={reservation._id}>
                  <td className="border p-3">
                    <div className="font-semibold">
                      {reservation.book?.title || 'Book unavailable'}
                    </div>
                    <div className="text-sm text-gray-500">
                      {reservation.book?.author || ''}
                    </div>
                    <div className="text-sm text-gray-500 break-all">
                      {reservation.bookCopyID}
                    </div>
                  </td>

                  <td className="border p-3">
                    <div className="font-semibold">
                      {reservation.reader?.name || 'Unknown Reader'}
                    </div>
                    <div className="text-sm text-gray-500">
                      {reservation.reader?.email || ''}
                    </div>
                  </td>

                  <td className="border p-3">
                    {formatDate(reservation.reservationDate)}
                  </td>

                  <td className="border p-3">
                    <div className="font-semibold tabular-nums">
                      {reservation.waitlistPosition ?? '-'}
                    </div>
                    {reservation.waitlistPosition === 1 && (
                      <div className="text-sm text-blue-700">
                        Highest priority
                      </div>
                    )}
                  </td>

                  <td className="border p-3">
                    <span className={`px-2 py-1 rounded text-sm ${statusClass(reservation.status)}`}>
                      {reservation.status}
                    </span>
                  </td>

                  <td className="border p-3">
                    {reservation.book?.availabilityStatus || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default ReservationWaitlist;
