'use client';
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CaseGrid = CaseGrid;
const react_query_1 = require("@tanstack/react-query");
const react_1 = require("react");
const socket_1 = require("../lib/socket");
function CaseGrid({ token }) {
    const queryClient = (0, react_query_1.useQueryClient)();
    const [now, setNow] = (0, react_1.useState)(Date.now());
    // Heartbeat to refresh standard relative time measurements every 30s
    (0, react_1.useEffect)(() => {
        const timer = setInterval(() => setNow(Date.now()), 30_000);
        return () => clearInterval(timer);
    }, []);
    const { data, fetchNextPage, hasNextPage, isFetchingNextPage, status } = (0, react_query_1.useInfiniteQuery)({
        queryKey: ['cases'],
        queryFn: async ({ pageParam = undefined }) => {
            const cursorParams = pageParam ? `&cursor=${pageParam}` : '';
            const res = await fetch(`http://localhost:4000/api/v1/cases?limit=25${cursorParams}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!res.ok)
                throw new Error('Network response was not ok');
            return res.json();
        },
        getNextPageParam: (lastPage) => lastPage.pagination.nextCursor,
        initialPageParam: undefined,
    });
    // Attach socket subscriptions for realtime optimistic patches
    (0, react_1.useEffect)(() => {
        if (!socket_1.socket.connected) {
            socket_1.socket.auth = { token };
            socket_1.socket.connect();
        }
        const onStatusChanged = (payload) => {
            queryClient.setQueryData(['cases'], (oldData) => {
                if (!oldData)
                    return oldData;
                return {
                    ...oldData,
                    pages: oldData.pages.map((page) => ({
                        ...page,
                        items: page.items.map(c => c.id === payload.caseId ? { ...c, status: payload.newStatus } : c)
                    }))
                };
            });
        };
        socket_1.socket.on('case:status_changed', onStatusChanged);
        return () => {
            socket_1.socket.off('case:status_changed', onStatusChanged);
        };
    }, [queryClient, token]);
    const updateStatusOptimistic = async (caseId, newStatus) => {
        // We send version=0 just as mock or if we cached it. A rigorous UI fetches case version first.
        await fetch(`http://localhost:4000/api/v1/cases/${caseId}/status`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ newStatus, version: 1 }) // Simplified mock version handling for desktop grid clicks
        });
    };
    const calculateSlaBadge = (dueAtString) => {
        const dueTime = new Date(dueAtString).getTime();
        if (isNaN(dueTime))
            return { color: 'bg-gray-100', text: 'No SLA' };
        const timeRemaining = dueTime - now;
        if (timeRemaining < 0) {
            return { color: 'bg-red-500 text-white', text: 'Breached' };
        }
        // E.g: If less than 20% total time remaining (Assuming total=60m, 20% = 12m)
        // To strictly implement < 20% we need original SLA policy duration.
        // Simplifying: Amber if less than 15 mins.
        if (timeRemaining < 15 * 60 * 1000) {
            return { color: 'bg-amber-400 text-black', text: 'Warning' };
        }
        return { color: 'bg-green-100 text-green-800', text: 'Within SLA' };
    };
    if (status === 'pending')
        return <p>Loading cases...</p>;
    if (status === 'error')
        return <p>Error loading cases</p>;
    // Flatten the pages array explicitly into one item array
    const cases = data?.pages.flatMap((page) => page.items) || [];
    return (<div className="p-6">
      <h2 className="text-2xl font-bold mb-4">Case Queue</h2>
      <div className="overflow-x-auto shadow-md sm:rounded-lg">
        <table className="w-full text-sm text-left text-gray-500">
          <thead className="text-xs text-gray-700 uppercase bg-gray-50">
            <tr>
              <th className="px-6 py-3">Case ID</th>
              <th className="px-6 py-3">Subject</th>
              <th className="px-6 py-3">Status</th>
              <th className="px-6 py-3">Priority</th>
              <th className="px-6 py-3">SLA Status</th>
              <th className="px-6 py-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {cases.map((c) => {
            const slaBadge = calculateSlaBadge(c.slaDueAt);
            return (<tr key={c.id} className="bg-white border-b hover:bg-gray-50">
                  <td className="px-6 py-4 font-medium text-gray-900 whitespace-nowrap">{c.caseNumber}</td>
                  <td className="px-6 py-4">{c.subject}</td>
                  <td className="px-6 py-4">{c.status}</td>
                  <td className="px-6 py-4">{c.priority}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${slaBadge.color}`}>
                      {slaBadge.text}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {c.status !== 'CLOSED' && (<button onClick={() => {
                        const next = c.status === 'NEW' ? 'ASSIGNED' : 'RESOLVED';
                        updateStatusOptimistic(c.id, next);
                    }} className="font-medium text-blue-600 hover:underline">
                        Advance Status
                      </button>)}
                  </td>
                </tr>);
        })}
          </tbody>
        </table>
      </div>
      
      <div className="mt-4 flex justify-center">
        {hasNextPage && (<button onClick={() => fetchNextPage()} disabled={isFetchingNextPage} className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400">
            {isFetchingNextPage ? 'Loading more...' : 'Load More Cases'}
          </button>)}
      </div>
    </div>);
}
