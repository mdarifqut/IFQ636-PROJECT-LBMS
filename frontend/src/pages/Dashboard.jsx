import { useEffect, useState } from 'react';  
import { Link } from 'react-router-dom';  
import { useAuth } from '../context/AuthContext';
import axiosInstance from '../axiosConfig';

const CARDS = [
  ['activeBooks', 'Active books'],
  ['availableBooks', 'Available books'],
  ['borrowedBooks', 'Currently borrowed'],
  ['overdueBooks', 'Overdue books'],
  ['pendingRequests', 'Pending borrowing requests'],
  ['activeReservations', 'Active reservations'],
  ['pendingExtensions', 'Pending extension requests']
];

const Dashboard = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.role !== 'Librarian') return;
    axiosInstance
      .get('/api/dashboard', {
        headers: { Authorization: `Bearer ${user.token}` }
      })
      .then((res) => setStats(res.data))
      .catch(() => setError('Failed to load dashboard'));
  }, [user]);

  if (user?.role !== 'Librarian') {
    return <div className="p-6">Librarian access only.</div>;
  }
  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!stats) return <div className="p-6">Loading...</div>;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <h1 className="text-2xl font-bold mb-4">Dashboard</h1>
  <Link to="/reports" className="inline-block mb-4 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
  View Reports
</Link>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {CARDS.map(([key, label]) => (
          <div key={key} className="bg-white p-4 rounded shadow-md border">
            <p className="text-gray-600">{label}</p>
            <p className="text-2xl font-bold">
              {stats[key] ?? 'Not yet available'}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Dashboard;