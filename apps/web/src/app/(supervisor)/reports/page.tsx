'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { notFound } from 'next/navigation';
import { Card, Title, Grid, Col, Text, Flex, Metric } from '@tremor/react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

type ReportData = {
  agentPerformance: any[];
  slaBreachRate: any[];
  volumeByChannel: any[];
  volumeByPriority: any[];
  resolutionTime: any[];
  csatScores: any[];
  queueBacklog: any[];
};

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export default function ReportsDashboard() {
  const { data: session, status } = useSession();
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Protect route
  if (status === 'loading') return <div className="p-8 text-white">Loading...</div>;
  if (!session?.user) return null;

  const role = session.user.role;
  if (role !== 'SUPERVISOR' && role !== 'OPERATIONS_MANAGER' && role !== 'ADMIN') {
    notFound();
  }

  useEffect(() => {
    const fetchReports = async () => {
      try {
        setLoading(true);
        // Using Promise.all to fetch all 7 endpoints asynchronously
        const endpoints = [
          'agent_performance',
          'sla_breach_rate',
          'volume_by_channel',
          'volume_by_priority',
          'resolution_time',
          'csat_scores',
          'queue_backlog',
        ];

        const [
          agentPerformance,
          slaBreachRate,
          volumeByChannel,
          volumeByPriority,
          resolutionTime,
          csatScores,
          queueBacklog,
        ] = await Promise.all(
          endpoints.map((ep) =>
            fetch(`/api/v1/reports/${ep}`, {
              headers: { Authorization: `Bearer ${session.accessToken}` },
            }).then((res) => {
              if (!res.ok) throw new Error(`Failed to fetch ${ep}`);
              return res.json();
            })
          )
        );

        setData({
          agentPerformance,
          slaBreachRate,
          volumeByChannel,
          volumeByPriority,
          resolutionTime,
          csatScores,
          queueBacklog,
        });
      } catch (err: any) {
        setError(err.message || 'Failed to load reports');
      } finally {
        setLoading(false);
      }
    };

    fetchReports();
  }, [session]);

  if (loading) return <div className="p-8 text-white">Loading metrics...</div>;
  if (error) return <div className="p-8 text-red-500">Error: {error}</div>;
  if (!data) return null;

  const totalBacklog = data.queueBacklog.reduce((acc, curr) => acc + curr.volume, 0);

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto space-y-8">
      <Flex alignItems="center" justifyContent="between">
        <div>
          <Title className="text-3xl text-white font-bold tracking-tight">Analytics Command Center</Title>
          <Text className="text-gray-400 mt-1">Real-time intelligence from read-replica aggregations</Text>
        </div>
        <div className="flex space-x-4">
          <button
            onClick={() => window.open(`/api/v1/reports/export?type=sla_breach_rate&format=csv`, '_blank')}
            className="px-4 py-2 bg-slate-800 text-slate-300 rounded-md hover:bg-slate-700 transition"
          >
            Export SLA CSV
          </button>
          <button
            onClick={() => window.open(`/api/v1/reports/export?type=agent_performance&format=csv`, '_blank')}
            className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-500 transition"
          >
            Export Agents CSV
          </button>
        </div>
      </Flex>

      <Grid numItemsSm={1} numItemsLg={3} className="gap-6">
        <Col numColSpan={1} numColSpanLg={2}>
          <Card className="bg-slate-900 border-slate-800 h-96">
            <Title className="text-white mb-4">CSAT Scores Over Time</Title>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.csatScores} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="date" stroke="#94a3b8" />
                <YAxis stroke="#94a3b8" domain={[0, 5]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#1e293b', border: 'none', color: '#fff' }}
                />
                <Legend />
                <Line type="monotone" dataKey="averageScore" stroke="#3b82f6" strokeWidth={3} activeDot={{ r: 8 }} />
              </LineChart>
            </ResponsiveContainer>
          </Card>
        </Col>

        <Card className="bg-slate-900 border-slate-800 flex flex-col justify-center items-center h-96">
          <Text className="text-gray-400">Total Global Backlog</Text>
          <Metric className="text-6xl text-white mt-4">{totalBacklog}</Metric>
          <Text className="text-gray-500 mt-4">Across {data.queueBacklog.length} queues</Text>
        </Card>

        {/* Channel Volume */}
        <Card className="bg-slate-900 border-slate-800 h-80">
          <Title className="text-white mb-4">Volume by Channel</Title>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data.volumeByChannel}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={80}
                paddingAngle={5}
                dataKey="volume"
                nameKey="channel"
              >
                {data.volumeByChannel.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        {/* Priority Volume */}
        <Card className="bg-slate-900 border-slate-800 h-80">
          <Title className="text-white mb-4">Volume by Priority</Title>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.volumeByPriority}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
              <XAxis dataKey="priority" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} cursor={{ fill: '#334155' }} />
              <Bar dataKey="volume" fill="#f59e0b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        {/* Resolution Time Buckets */}
        <Card className="bg-slate-900 border-slate-800 h-80">
          <Title className="text-white mb-4">Resolution Distribution</Title>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.resolutionTime} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
              <XAxis type="number" stroke="#94a3b8" />
              <YAxis dataKey="bucket" type="category" stroke="#94a3b8" width={80} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} cursor={{ fill: '#334155' }} />
              <Bar dataKey="volume" fill="#10b981" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Col numColSpan={1} numColSpanLg={3}>
          <Grid numItemsSm={1} numItemsLg={2} className="gap-6">
            {/* Agent Performance */}
            <Card className="bg-slate-900 border-slate-800 h-96">
              <Title className="text-white mb-4">Agent Performance</Title>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.agentPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="agentName" stroke="#94a3b8" />
                  <YAxis stroke="#94a3b8" />
                  <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} cursor={{ fill: '#334155' }} />
                  <Legend />
                  <Bar dataKey="resolvedCases" stackId="a" fill="#3b82f6" name="Resolved" />
                  <Bar dataKey="breachedCases" stackId="a" fill="#ef4444" name="Breached" />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            {/* SLA Breach Rate */}
            <Card className="bg-slate-900 border-slate-800 h-96">
              <Title className="text-white mb-4">SLA Breach Rate (%)</Title>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.slaBreachRate}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="date" stroke="#94a3b8" />
                  <YAxis stroke="#94a3b8" domain={[0, 100]} />
                  <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} />
                  <Legend />
                  <Line type="monotone" dataKey="breachRatePct" stroke="#ef4444" strokeWidth={3} name="Breach %" />
                </LineChart>
              </ResponsiveContainer>
            </Card>
          </Grid>
        </Col>
      </Grid>
    </div>
  );
}
