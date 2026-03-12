import React, { useState, useEffect, useRef } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const LiveDashboard = () => {
    const [stats, setStats] = useState({ total_emails: 0, sent_count: 0, error_count: 0 });
    const [speed, setSpeed] = useState(0);
    const [chartData, setChartData] = useState([]);
    
    // Store previous sent count for speed calculation
    const previousSentRef = useRef(0);

    // API Gateway URL for stats
    const STATS_API_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com/campaign-stats'; 

    useEffect(() => {
        const fetchStats = async () => {
            try {
                const response = await fetch(STATS_API_URL);
                const data = await response.json();
                
                setStats(data);

                // 1. Speed Calculation (Emails per second)
                // Since we poll every 2 seconds, we divide the difference by 2
                const sentDiff = data.sent_count - previousSentRef.current;
                const currentSpeed = sentDiff > 0 ? (sentDiff / 2).toFixed(1) : 0;
                setSpeed(currentSpeed);
                previousSentRef.current = data.sent_count;

                // 2. Add data to Chart (Keep history and add new points)
                setChartData(prevData => {
                    const newDataPoint = {
                        time: new Date().toLocaleTimeString(),
                        Sent: data.sent_count,
                        Errors: data.error_count
                    };
                    // Keep the last 15 data points for the chart
                    return [...prevData.slice(-15), newDataPoint];
                });

            } catch (error) {
                console.error("Error fetching stats:", error);
            }
        };

        // Live Polling every 2 seconds
        fetchStats();
        const intervalId = setInterval(fetchStats, 2000);

        return () => clearInterval(intervalId); // Cleanup loop on unmount
    }, []);

    // Progress percentage calculation
    const progressPercentage = stats.total_emails > 0 
        ? Math.round(((stats.sent_count + stats.error_count) / stats.total_emails) * 100) 
        : 0;

    return (
        <div style={{ padding: '30px', maxWidth: '800px', margin: 'auto', fontFamily: 'sans-serif' }}>
            <h2 style={{ color: '#1e3a8a', borderBottom: '2px solid #ccc', paddingBottom: '10px' }}>
                🚀 Live Campaign Dashboard
            </h2>

            {/* Top Stat Cards */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '30px' }}>
                <StatCard title="Total Queued" value={stats.total_emails} color="#3b82f6" />
                <StatCard title="Successfully Sent" value={stats.sent_count} color="#10b981" />
                <StatCard title="Failed / Errors" value={stats.error_count} color="#ef4444" />
                <StatCard title="Current Speed" value={`${speed} /sec`} color="#8b5cf6" />
            </div>

            {/* Progress Bar */}
            <div style={{ marginBottom: '40px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                    <strong>Campaign Progress</strong>
                    <strong>{progressPercentage}%</strong>
                </div>
                <div style={{ width: '100%', backgroundColor: '#e5e7eb', borderRadius: '10px', height: '20px' }}>
                    <div style={{ 
                        width: `${progressPercentage}%`, 
                        backgroundColor: '#10b981', 
                        height: '100%', 
                        borderRadius: '10px',
                        transition: 'width 0.5s ease-in-out'
                    }}></div>
                </div>
            </div>

            {/* Real-time Line Chart */}
            <div style={{ height: '300px', backgroundColor: '#f9fafb', padding: '20px', borderRadius: '10px', border: '1px solid #e5e7eb' }}>
                <h4 style={{ marginTop: 0, textAlign: 'center', color: '#4b5563' }}>Real-Time Sending Activity</h4>
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="time" tick={{fontSize: 12}} />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        <Line type="monotone" dataKey="Sent" stroke="#10b981" strokeWidth={3} isAnimationActive={false} />
                        <Line type="monotone" dataKey="Errors" stroke="#ef4444" strokeWidth={3} isAnimationActive={false} />
                    </LineChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
};

// Simple Stat Card Component
const StatCard = ({ title, value, color }) => (
    <div style={{ 
        flex: 1, margin: '0 10px', padding: '20px', 
        backgroundColor: 'white', borderTop: `4px solid ${color}`, 
        borderRadius: '8px', boxShadow: '0 4px 6px rgba(0,0,0,0.1)', textAlign: 'center' 
    }}>
        <h4 style={{ margin: '0 0 10px 0', color: '#6b7280', fontSize: '14px' }}>{title}</h4>
        <h2 style={{ margin: 0, color: '#111827', fontSize: '28px' }}>{value}</h2>
    </div>
);

export default LiveDashboard;
