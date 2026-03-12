import React, { useState, useEffect, useRef } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const CommandCenter = () => {
    // Stats State
    // Stats with defensive defaults
    const [stats, setStats] = useState({ 
        total_emails: 0, 
        sent_count: 0, 
        error_count: 0,
        campaign_name: '' 
    });
    const [speed, setSpeed] = useState(0);
    const [chartData, setChartData] = useState([]);
    const [isFinished, setIsFinished] = useState(false);
    const previousSentRef = useRef(0);

    // Form States - Ensuring recipientEmail is always a string to avoid uncontrolled warning
    const [recipientEmail, setRecipientEmail] = useState('');
    const [csvFile, setCsvFile] = useState(null);
    const [actionStatus, setActionStatus] = useState({ type: '', message: '' });
    const [activeTab, setActiveTab] = useState('single');

    const INVOKE_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com';

    // --- Stats Polling (Sync with Ledger) ---
    useEffect(() => {
        let intervalId;
        const fetchLiveStats = async () => {
            try {
                const response = await fetch(`${INVOKE_URL}/campaign-stats`);
                const rawData = await response.json();
                
                // 1. Improved Body Parsing (Handle Lambda stringified or direct JSON)
                let data = rawData;
                if (rawData.body) {
                    data = typeof rawData.body === 'string' ? JSON.parse(rawData.body) : rawData.body;
                }

                // 2. Select Most Recent (Handle array or single object)
                let activeCampaign = data;
                if (Array.isArray(data)) {
                    activeCampaign = data.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
                }

                // 3. Robust Verification - Ensure data matches ledger expectations
                if (activeCampaign && (activeCampaign.total_emails !== undefined || activeCampaign.total_emails?.N !== undefined)) {
                    const total = Number(activeCampaign.total_emails?.N || activeCampaign.total_emails || 0);
                    const sent = Number(activeCampaign.sent_count?.N || activeCampaign.sent_count || 0);
                    const errors = Number(activeCampaign.error_count?.N || activeCampaign.error_count || 0);
                    const name = activeCampaign.campaign_name?.S || activeCampaign.campaign_name || 'Active Campaign';

                    const updatedStats = { total_emails: total, sent_count: sent, error_count: errors, campaign_name: name };
                    setStats(updatedStats);

                    // 4. Speed calculation (Emails per interval / seconds)
                    const diff = updatedStats.sent_count - previousSentRef.current;
                    const currentSpeed = diff > 0 ? (diff / 2).toFixed(1) : 0;
                    setSpeed(currentSpeed);
                    previousSentRef.current = updatedStats.sent_count;

                    // 5. Graph update (Speed Spikes)
                    setChartData(prev => [
                        ...prev.slice(-14),
                        { time: new Date().toLocaleTimeString().split(' ')[0], Speed: Number(currentSpeed) }
                    ]);

                    // 6. Completion Detection
                    if (total > 0 && (sent + errors) >= total) {
                        setIsFinished(true);
                        clearInterval(intervalId);
                        setSpeed("0.0");
                    }
                }
            } catch (error) {
                console.error("Dashboard Sync Error:", error);
            }
        };

        fetchLiveStats();
        if (!isFinished) {
            intervalId = setInterval(fetchLiveStats, 2000);
        }
        return () => clearInterval(intervalId);
    }, [isFinished]);

    // --- Failed Emails Download Logic ---
    const downloadFailedEmails = async () => {
        try {
            setActionStatus({ type: 'info', message: 'Fetching failed emails...' });
            const response = await fetch(`${INVOKE_URL}/failed-emails`);
            const data = await response.json();
            
            if (!data || data.length === 0) {
                setActionStatus({ type: 'error', message: 'No failed emails found.' });
                return;
            }

            // Client-side CSV Generation
            const headers = ['Email Address', 'Error Reason', 'Timestamp'];
            const csvRows = [headers.join(',')];

            data.forEach(item => {
                const email = `"${item.email || ''}"`;
                const reason = `"${item.error_reason || ''}"`;
                const time = `"${item.timestamp || ''}"`;
                csvRows.push([email, reason, time].join(','));
            });

            const csvString = csvRows.join('\n');
            const blob = new Blob([csvString], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.setAttribute('hidden', '');
            a.setAttribute('href', url);
            a.setAttribute('download', `failed_emails_${new Date().getTime()}.csv`);
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            setActionStatus({ type: 'success', message: '✅ Failed emails list downloaded.' });
        } catch (error) {
            console.error("Error downloading failed emails:", error);
            setActionStatus({ type: 'error', message: '❌ Failed to download error list.' });
        }
    };

    // --- Handlers ---
    const handleSingleSubmit = async (e) => {
        e.preventDefault();
        setActionStatus({ type: 'info', message: 'Sending single email...' });
        try {
            const response = await fetch(`${INVOKE_URL}/send-email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: recipientEmail }),
            });
            if (response.ok) {
                setActionStatus({ type: 'success', message: '✅ Success! Email added to queue.' });
                setRecipientEmail('');
            } else {
                setActionStatus({ type: 'error', message: '❌ Failed to send email.' });
            }
        } catch (error) {
            setActionStatus({ type: 'error', message: '❌ Connection error.' });
        }
    };

    const handleCsvUpload = async (e) => {
        e.preventDefault();
        if (!csvFile) {
            setActionStatus({ type: 'error', message: 'Please select a CSV file.' });
            return;
        }
        setActionStatus({ type: 'info', message: 'Getting upload authorization...' });
        try {
            const res = await fetch(`${INVOKE_URL}/get-upload-url`);
            const { uploadURL } = await res.json();
            
            setActionStatus({ type: 'info', message: 'Uploading CSV to S3...' });
            const uploadRes = await fetch(uploadURL, {
                method: 'PUT',
                headers: { 'Content-Type': 'text/csv' },
                body: csvFile,
            });

            if (uploadRes.ok) {
                setActionStatus({ type: 'success', message: '✅ Bulk campaign started successfully!' });
                setCsvFile(null);
            } else {
                setActionStatus({ type: 'error', message: '❌ S3 Upload failed.' });
            }
        } catch (error) {
            setActionStatus({ type: 'error', message: '❌ System error during upload.' });
        }
    };

    const progress = stats.total_emails > 0 
        ? Math.round(((stats.sent_count + stats.error_count) / stats.total_emails) * 100) 
        : 0;

    return (
        <div style={{ padding: '40px', maxWidth: '1200px', margin: 'auto' }}>
            {/* Header */}
            <header style={{ marginBottom: '40px', textAlign: 'center' }}>
                <h1 style={{ fontSize: '2.5rem', fontWeight: '800', marginBottom: '10px', background: 'linear-gradient(to right, #3b82f6, #10b981)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                    Email Command Center {isFinished && "✅"}
                </h1>
                <p style={{ color: 'var(--text-secondary)' }}>
                    {isFinished ? "Campaign Successfully Completed" : "Advanced AWS Serverless Distribution System"}
                </p>
                {isFinished && <div className="badge badge-success" style={{ marginTop: '10px' }}>COMPLETED</div>}
            </header>

            {/* Stats Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '40px' }}>
                <StatCard title="Total Queued" value={stats.total_emails} icon="📥" color="var(--accent-primary)" />
                <StatCard title="Delivered" value={stats.sent_count} icon="✅" color="var(--accent-success)" />
                <StatCard title="Failures" value={stats.error_count} icon="⚠️" color="var(--accent-error)" />
                <StatCard title="Transmission Speed" value={`${speed}/s`} icon="⚡" color="#8b5cf6" />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '30px', marginBottom: '40px' }}>
                {/* Dispatcher Card */}
                <div className="glass-card" style={{ padding: '30px' }}>
                    <div style={{ display: 'flex', gap: '10px', marginBottom: '25px' }}>
                        <button 
                            className={activeTab === 'single' ? 'btn-primary' : 'btn-secondary'} 
                            onClick={() => setActiveTab('single')}
                            style={{ flex: 1 }}
                        >
                            Single Dispatch
                        </button>
                        <button 
                            className={activeTab === 'bulk' ? 'btn-primary' : 'btn-secondary'} 
                            onClick={() => setActiveTab('bulk')}
                            style={{ flex: 1 }}
                        >
                            Bulk CSV
                        </button>
                    </div>

                    {activeTab === 'single' ? (
                        <form onSubmit={handleSingleSubmit}>
                             <div style={{ marginBottom: '20px' }}>
                                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)', fontSize: '14px' }}>Recipient Email</label>
                                <input 
                                    type="email" 
                                    placeholder="name@company.com" 
                                    value={recipientEmail || ''}
                                    onChange={(e) => setRecipientEmail(e.target.value)}
                                    required 
                                    style={{ width: '100%', boxSizing: 'border-box' }}
                                />
                            </div>
                            <button type="submit" className="btn-primary" style={{ width: '100%' }}>Send Single Email</button>
                        </form>
                    ) : (
                        <form onSubmit={handleCsvUpload}>
                             <div style={{ marginBottom: '20px' }}>
                                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)', fontSize: '14px' }}>Upload Contact List (CSV)</label>
                                <input 
                                    type="file" 
                                    accept=".csv"
                                    onChange={(e) => setCsvFile(e.target.files[0])}
                                    style={{ width: '100%', boxSizing: 'border-box' }}
                                />
                            </div>
                            <button type="submit" className="btn-primary" style={{ width: '100%' }}>Initialize Bulk Campaign</button>
                        </form>
                    )}

                    {actionStatus.message && (
                        <div style={{ 
                            marginTop: '20px', padding: '12px', borderRadius: '8px', 
                            background: actionStatus.type === 'error' ? 'rgba(244, 63, 94, 0.1)' : 'rgba(59, 130, 246, 0.1)',
                            color: actionStatus.type === 'error' ? 'var(--accent-error)' : 'var(--accent-primary)',
                            fontSize: '14px', border: `1px solid ${actionStatus.type === 'error' ? 'rgba(244, 63, 94, 0.2)' : 'rgba(59, 130, 246, 0.2)'}`
                        }}>
                            {actionStatus.message}
                        </div>
                    )}
                </div>

                {/* Activity Chart Card */}
                <div className="glass-card" style={{ padding: '30px', minHeight: '350px' }}>
                    <h3 style={{ marginTop: 0, marginBottom: '20px' }}>Transmission Speed (Emails/s)</h3>
                    <div style={{ width: '100%', height: '280px' }}>
                        <ResponsiveContainer>
                            <LineChart data={chartData}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                                <XAxis dataKey="time" stroke="var(--text-secondary)" fontSize={10} />
                                <YAxis stroke="var(--text-secondary)" fontSize={10} allowDecimals={false} />
                                <Tooltip 
                                    contentStyle={{ background: 'var(--bg-color)', border: '1px solid var(--glass-border)', borderRadius: '8px' }}
                                    itemStyle={{ fontSize: '12px' }}
                                />
                                <Legend wrapperStyle={{ fontSize: '12px', marginTop: '10px' }} />
                                <Line type="monotone" dataKey="Speed" stroke="#8b5cf6" strokeWidth={3} isAnimationActive={true} dot={false} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* Campaign Progress Card */}
            <div className="glass-card" style={{ padding: '25px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '15px', alignItems: 'flex-end' }}>
                    <div>
                        <h3 style={{ margin: 0 }}>Campaign Progress</h3>
                        <p style={{ margin: '5px 0 0 0', color: 'var(--text-secondary)', fontSize: '14px' }}>
                            {stats.sent_count + stats.error_count} of {stats.total_emails} processed
                        </p>
                    </div>
                    <div style={{ fontSize: '24px', fontWeight: '800', color: isFinished ? 'var(--accent-success)' : 'var(--accent-primary)' }}>{progress}%</div>
                </div>
                <div style={{ width: '100%', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '10px', height: '12px', overflow: 'hidden' }}>
                    <div style={{ 
                        width: `${progress}%`, 
                        backgroundColor: isFinished ? 'var(--accent-success)' : 'var(--accent-primary)', 
                        height: '100%', 
                        transition: 'width 0.8s cubic-bezier(0.4, 0, 0.2, 1)',
                        boxShadow: isFinished ? '0 0 20px rgba(16, 185, 129, 0.4)' : '0 0 20px rgba(59, 130, 246, 0.4)'
                    }}></div>
                </div>
            </div>

            {/* Error Actions Section */}
            {stats.error_count > 0 && (
                <div style={{ 
                    marginTop: '40px', padding: '30px', textAlign: 'center', 
                    background: 'rgba(244, 63, 94, 0.05)', border: '1px solid rgba(244, 63, 94, 0.2)', 
                    borderRadius: '16px', backdropFilter: 'blur(10px)'
                }}>
                    <h3 style={{ color: 'var(--accent-error)', margin: '0 0 10px 0' }}>⚠️ Action Required: Dispatch Failures</h3>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '20px' }}>
                        The system encountered errors for {stats.error_count} recipients. Download the report for analysis.
                    </p>
                    <button 
                        onClick={downloadFailedEmails}
                        className="btn-primary"
                        style={{ backgroundColor: 'var(--accent-error)', boxShadow: '0 4px 14px 0 rgba(244, 63, 94, 0.4)' }}
                    >
                        ⬇️ Download Failed Emails (CSV)
                    </button>
                </div>
            )}
        </div>
    );
};

const StatCard = ({ title, value, icon, color }) => (
    <div className="glass-card" style={{ padding: '20px', borderTop: `4px solid ${color}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontSize: '24px' }}>{icon}</span>
            <span style={{ color: 'var(--text-secondary)', fontSize: '12px', textTransform: 'uppercase', fontWeight: '700', letterSpacing: '0.05em' }}>{title}</span>
        </div>
        <div style={{ fontSize: '32px', fontWeight: '800' }}>{value}</div>
    </div>
);

export default CommandCenter;
