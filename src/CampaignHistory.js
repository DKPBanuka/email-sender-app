import React, { useState, useEffect } from 'react';

const CampaignHistory = () => {
    const [campaigns, setCampaigns] = useState([]);
    const [loading, setLoading] = useState(true);

    const INVOKE_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com';
    const HISTORY_API_URL = `${INVOKE_URL}/campaign-history`;
    const FAILED_API_URL = `${INVOKE_URL}/failed-emails`;

    useEffect(() => {
        fetchHistory();
    }, []);

    const fetchHistory = async () => {
        try {
            const response = await fetch(HISTORY_API_URL);
            const data = await response.json();
            setCampaigns(data || []);
            setLoading(false);
        } catch (error) {
            console.error("Error fetching history:", error);
            setLoading(false);
        }
    };

    const downloadErrors = async (campaignId) => {
        try {
            const response = await fetch(FAILED_API_URL);
            const data = await response.json();
            
            // Filtering errors for the specific campaign
            const campaignErrors = data.filter(item => item.campaign_id === campaignId);
            
            if (campaignErrors.length === 0) {
                alert("No errors found for this campaign.");
                return;
            }

            const headers = ['Email Address', 'Error Reason', 'Timestamp'];
            const csvRows = [headers.join(',')];

            campaignErrors.forEach(item => {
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
            a.setAttribute('download', `errors_${campaignId}.csv`);
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

        } catch (error) {
            console.error("Error downloading errors:", error);
            alert("Failed to download errors. Please try again.");
        }
    };

    if (loading) return (
        <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <div className="loader" style={{ marginBottom: '20px' }}>⏳</div>
            <p style={{ fontSize: '18px', fontWeight: '600' }}>Synchronizing Campaign History...</p>
        </div>
    );

    return (
        <div className="glass-card" style={{ padding: '40px', maxWidth: '1200px', margin: '40px auto', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
                <h2 style={{ margin: 0, fontSize: '1.8rem', fontWeight: '800', background: 'linear-gradient(to right, #3b82f6, #8b5cf6)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                    🗄️ Campaign Ledger
                </h2>
                <button 
                    onClick={fetchHistory} 
                    className="btn-secondary" 
                    style={{ padding: '8px 16px', fontSize: '13px' }}
                >
                    🔄 Refresh Records
                </button>
            </div>
            
            <div style={{ overflowX: 'auto', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                        <tr style={{ background: 'rgba(255, 255, 255, 0.03)', color: 'var(--text-secondary)', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            <th style={thStyle}>Date & Time</th>
                            <th style={thStyle}>Campaign Name / ID</th>
                            <th style={thStyle}>Total</th>
                            <th style={thStyle}>Sent</th>
                            <th style={thStyle}>Failed</th>
                            <th style={thStyle}>Status</th>
                            <th style={thStyle}>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {campaigns.map((camp, index) => {
                            const date = new Date(camp.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
                            const isComplete = (camp.sent_count + camp.error_count) >= camp.total_emails && camp.total_emails > 0;
                            
                            return (
                                <tr key={index} style={{ borderBottom: '1px solid var(--glass-border)', transition: 'background 0.2s' }}>
                                    <td style={tdStyle}>{date !== 'Invalid Date' ? date : 'N/A'}</td>
                                    <td style={tdStyle}>
                                        <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{camp.campaign_name || camp.id}</div>
                                        {camp.campaign_name && <div style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>{camp.id}</div>}
                                    </td>
                                    <td style={tdStyle}>{camp.total_emails}</td>
                                    <td style={tdStyle}><span style={{ color: 'var(--accent-success)', fontWeight: '700' }}>{camp.sent_count}</span></td>
                                    <td style={tdStyle}><span style={{ color: 'var(--accent-error)', fontWeight: '700' }}>{camp.error_count}</span></td>
                                    <td style={tdStyle}>
                                        <span className={`badge ${isComplete ? 'badge-success' : 'badge-blue'}`}>
                                            {isComplete ? 'Finalized' : 'Processing'}
                                        </span>
                                    </td>
                                    <td style={tdStyle}>
                                        {camp.error_count > 0 && (
                                            <button 
                                                onClick={() => downloadErrors(camp.id)}
                                                className="btn-secondary"
                                                style={{ padding: '6px 12px', fontSize: '11px', color: 'var(--accent-error)', borderColor: 'rgba(244, 63, 94, 0.2)' }}
                                            >
                                                ⬇️ Export Failures
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                        {campaigns.length === 0 && (
                            <tr>
                                <td colSpan="7" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
                                    No archive records found. Start a campaign to see it here.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const thStyle = { padding: '16px', fontWeight: '700' };
const tdStyle = { padding: '16px', fontSize: '14px', color: 'var(--text-secondary)' };

export default CampaignHistory;
