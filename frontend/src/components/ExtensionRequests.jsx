import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import axiosInstance from '../axiosConfig';

const ExtensionRequests = ({ onChange }) => {
  const { user } = useAuth();

  const [requests, setRequests] = useState([]);
  const [filter, setFilter] = useState('Pending');
  const [loading, setLoading] = useState(false);
  const [processingID, setProcessingID] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const authHeaders = useCallback(
    () => ({
      Authorization: `Bearer ${user?.token}`,
    }),
    [user?.token]
  );

  const fetchRequests = useCallback(async () => {
    if (!user?.token) return;

    setLoading(true);

    try {
      const response = await axiosInstance.get('/api/extension-requests', {
        headers: authHeaders(),
        params: { status: filter },
      });

      setRequests(response.data);
      setError('');
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Failed to load extension requests'
      );
    } finally {
      setLoading(false);
    }
  }, [user?.token, authHeaders, filter]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleAction = async () => {
    if (!confirmAction) return;

    const { request, action } = confirmAction;
    setConfirmAction(null);
    setProcessingID(request._id);
    setSuccess('');
    setError('');

    try {
      await axiosInstance.put(
        `/api/extension-requests/${request._id}/${action}`,
        {},
        { headers: authHeaders() }
      );

      setSuccess(
        action === 'approve'
          ? 'Extension approved. The due date has been extended by 14 days.'
          : 'Extension request rejected.'
      );

      await fetchRequests();

      if (typeof onChange === 'function') {
        onChange();
      }
    } catch (err) {
      const message =
        err.response?.data?.message ||
        `Failed to ${action} extension request`;

      // Reload so a request decided elsewhere stops showing as Pending
      await fetchRequests();
      setError(message);
    } finally {
      setProcessingID(null);
    }
  };

  const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-AU') : '-';

  const statusClass = (status) => {
    switch (status) {
      case 'Pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'Approved':
        return 'bg-green-100 text-green-800';
      case 'Rejected':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const filters = ['Pending', 'Approved', 'Rejected'];

  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold mb-2">
        Extension Requests
      </h2>

      <p className="text-gray-600 mb-6">
        Review due-date extension requests, approve or reject them.
      </p>

      {success && (
        <div className="mb-4 p-3 bg-green-100 text-green-800 rounded">
          {success}
        </div>
      )}

      {error && (
        <div className="mb-4 p-3 bg-red-100 text-red-800 rounded">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6">
        {filters.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setFilter(item);
              setSuccess('');
              setError('');
            }}
            className={`px-4 py-2 rounded ${
              filter === item
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700'
            }`}
          >
            {item}
          </button>
        ))}

        <button
          type="button"
          onClick={fetchRequests}
          disabled={loading}
          className="ml-auto px-4 py-2 bg-gray-600 text-white rounded disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {loading ? (
        <p>Loading extension requests...</p>
      ) : requests.length === 0 ? (
        <p className="text-gray-500">
          No {filter.toLowerCase()} extension requests found.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border">
            <thead className="bg-gray-100">
              <tr>
                <th className="border p-3 text-left">Reader</th>
                <th className="border p-3 text-left">Book</th>
                <th className="border p-3 text-left">Current Due Date</th>
                <th className="border p-3 text-left">Request Date</th>
                <th className="border p-3 text-left">Status</th>
                <th className="border p-3 text-left">New Due Date</th>
                <th className="border p-3 text-left">Actions</th>
              </tr>
            </thead>

            <tbody>
              {requests.map((request) => (
                <tr key={request._id}>
                  <td className="border p-3">
                    <div className="font-semibold">
                      {request.reader?.name || 'Unknown Reader'}
                    </div>
                    <div className="text-sm text-gray-500">
                      {request.reader?.email || ''}
                    </div>
                  </td>

                  <td className="border p-3">
                    <div className="font-semibold">
                      {request.book?.title || 'Book unavailable'}
                    </div>
                    <div className="text-sm text-gray-500">
                      {request.book?.author || ''}
                    </div>
                    <div className="text-sm text-gray-500">
                      {request.book?.bookCopyID || ''}
                    </div>
                  </td>

                  <td className="border p-3">
                    {formatDate(request.currentDueDate)}
                  </td>

                  <td className="border p-3">
                    {formatDate(request.requestDate)}
                  </td>

                  <td className="border p-3">
                    <span
                      className={`px-2 py-1 rounded text-sm ${statusClass(
                        request.status
                      )}`}
                    >
                      {request.status}
                    </span>
                  </td>

                  <td className="border p-3">
                    {formatDate(request.newDueDate)}
                  </td>

                  <td className="border p-3">
                    <div className="flex flex-wrap gap-2">
                      {request.status === 'Pending' && (
                        <>
                          <button
                            type="button"
                            disabled={processingID !== null}
                            onClick={() =>
                              setConfirmAction({ request, action: 'approve' })
                            }
                            className="px-3 py-2 bg-green-600 text-white rounded disabled:opacity-50"
                          >
                            Approve
                          </button>

                          <button
                            type="button"
                            disabled={processingID !== null}
                            onClick={() =>
                              setConfirmAction({ request, action: 'reject' })
                            }
                            className="px-3 py-2 bg-red-600 text-white rounded disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {request.status !== 'Pending' && (
                        <span className="text-gray-500">No actions</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmAction && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="extension-confirm-title"
            className="bg-white rounded-xl shadow-xl p-6 w-full max-w-md mx-4"
          >
            <h2
              id="extension-confirm-title"
              className="text-xl font-bold mb-3"
            >
              Confirm{' '}
              {confirmAction.action === 'approve' ? 'Approval' : 'Rejection'}
            </h2>

            <p className="text-gray-700 mb-2">
              Are you sure you want to {confirmAction.action} the extension
              request for{' '}
              <strong>
                {confirmAction.request.book?.title || 'this book'}
              </strong>
              ?
            </p>

            <p className="text-sm text-gray-500 mb-6">
              Reader: {confirmAction.request.reader?.name || 'Unknown Reader'}
            </p>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 border rounded-lg"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleAction}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg"
              >
                Yes, {confirmAction.action === 'approve' ? 'Approve' : 'Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default ExtensionRequests;
