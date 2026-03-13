import React, { useState, useEffect } from 'react';

const CampaignHistory = ({ campaigns, fetchHistory }) => {
    const [loading, setLoading] = useState(false); // Kept as per user's provided edit, initialized to false
    const [selectedCampaignId, setSelectedCampaignId] = useState(null);
    const [selectedLogs, setSelectedLogs] = useState([]);
    const [isLoadingLogs, setIsLoadingLogs] = useState(false);
    const [isLogsModalOpen, setIsLogsModalOpen] = useState(false);

    const INVOKE_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com';
    const HISTORY_API_URL = `${INVOKE_URL}/campaign-history`;
    const FAILED_API_URL = `${INVOKE_URL}/failed-emails`;

    // Removed local fetchHistory and related useEffect

    const fetchCampaignLogs = async (campaignId) => {
        try {
            setSelectedCampaignId(campaignId);
            setIsLoadingLogs(true);
            setIsLogsModalOpen(true); // Open immediately to show loading state
            const response = await fetch(`${INVOKE_URL}/logs?campaignId=${campaignId}`);
            const data = await response.json();
            setSelectedLogs(data);
            setIsLoadingLogs(false);
        } catch (error) {
            console.error("Error fetching logs:", error);
            setIsLoadingLogs(false);
            alert("Failed to load logs. Please check console.");
        }
    };

    const handleDelete = async (campaignId) => {
        if (!window.confirm("Are you sure you want to delete this campaign record? This action cannot be undone.")) return;
        
        try {
            const response = await fetch(`${HISTORY_API_URL}?campaign_id=${campaignId}`, {
                method: 'DELETE'
            });
            
            if (response.ok) {
                fetchHistory();
            } else {
                alert("Failed to delete record from AWS.");
            }
        } catch (error) {
            console.error("Delete error:", error);
            alert("Connection error during deletion.");
        }
    };

    const getStatusBadge = (camp) => {
        const processed = camp.sent_count + camp.error_count;
        const total = camp.total_emails || 0;
        
        if (total === 0) return { label: 'Empty', class: 'badge-blue' };
        if (processed < total) return { label: 'In Progress', class: 'badge-blue' };
        if (camp.error_count > 0 && camp.sent_count === 0) return { label: 'Failed', class: 'badge-error' };
        if (camp.error_count > (total * 0.5)) return { label: 'Issues Detected', class: 'badge-error' };
        return { label: 'Success', class: 'badge-success' };
    };

    const downloadErrors = async (campaignId) => {
        // ... (existing logic)
        try {
            const response = await fetch(FAILED_API_URL);
            const data = await response.json();
            const campaignErrors = data.filter(item => item.campaign_id === campaignId);
            
            if (campaignErrors.length === 0) {
                alert("No errors found for this campaign.");
                return;
            }

            const headers = ['Email Address', 'Error Reason', 'Timestamp'];
            const csvRows = [headers.join(',')];
            campaignErrors.forEach(item => {
                csvRows.push([`"${item.email || ''}"`, `"${item.error_reason || ''}"`, `"${item.timestamp || ''}"`].join(','));
            });

            const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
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
        }
    };

    if (loading && campaigns.length === 0) return (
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
                <div style={{ display: 'flex', gap: '10px' }}>
                    <button onClick={fetchHistory} className="btn-secondary" style={{ padding: '8px 16px', fontSize: '13px' }}>
                        🔄 Refresh
                    </button>
                </div>
            </div>
            
            <div style={{ overflowX: 'auto', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                        <tr style={{ background: 'rgba(255, 255, 255, 0.03)', color: 'var(--text-secondary)', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            <th style={thStyle}>Date & Time</th>
                            <th style={thStyle}>Campaign Details</th>
                            <th style={thStyle}>Stats</th>
                            <th style={thStyle}>Status</th>
                            <th style={thStyle}>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {campaigns.map((camp, index) => {
                            const date = new Date(camp.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
                            const status = getStatusBadge(camp);
                            
                            return (
                                <tr key={index} style={{ borderBottom: '1px solid var(--glass-border)', transition: 'background 0.2s' }}>
                                    <td style={tdStyle}>{date !== 'Invalid Date' ? date : 'N/A'}</td>
                                    <td style={tdStyle}>
                                        <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{camp.campaign_name || camp.id}</div>
                                        <div style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>ID: {camp.id}</div>
                                    </td>
                                    <td style={tdStyle}>
                                        <div style={{ fontSize: '12px' }}>
                                            <span style={{ color: 'var(--text-secondary)' }}>Total:</span> {camp.total_emails} <br/>
                                            <span style={{ color: 'var(--accent-success)' }}>Sent:</span> {camp.sent_count} <br/>
                                            <span style={{ color: 'var(--accent-error)' }}>Fail:</span> {camp.error_count}
                                        </div>
                                    </td>
                                    <td style={tdStyle}>
                                        <span className={`badge ${status.class}`}>
                                            {status.label}
                                        </span>
                                    </td>
                                    <td style={tdStyle}>
                                        <div style={{ display: 'flex', gap: '8px' }}>
                                            <button 
                                                onClick={() => fetchCampaignLogs(camp.id)}
                                                className="btn-secondary"
                                                style={{ padding: '6px 12px', fontSize: '11px', color: 'var(--accent-primary)', borderColor: 'rgba(59, 130, 246, 0.2)' }}
                                            >
                                                📜 Details
                                            </button>
                                            {camp.error_count > 0 && (
                                                <button 
                                                    onClick={() => downloadErrors(camp.id)}
                                                    className="btn-secondary"
                                                    style={{ padding: '6px 12px', fontSize: '11px', color: 'var(--accent-error)', borderColor: 'rgba(244, 63, 94, 0.2)' }}
                                                >
                                                    ⬇️ Report
                                                </button>
                                            )}
                                            <button 
                                                onClick={() => handleDelete(camp.id)}
                                                className="btn-secondary"
                                                style={{ padding: '6px 12px', fontSize: '11px', color: 'rgba(255,255,255,0.4)', border: 'none' }}
                                            >
                                                🗑️ Delete
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {campaigns.length === 0 && (
                            <tr>
                                <td colSpan="5" style={{ textAlign: 'center', padding: '80px 40px' }}>
                                    <div style={{ fontSize: '48px', marginBottom: '20px', opacity: 0.3 }}>📂</div>
                                    <h3 style={{ margin: '0 0 10px 0', color: 'var(--text-primary)' }}>No Campaigns Found</h3>
                                    <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '14px' }}>
                                        Archives are currently empty. Upload a CSV at the dashboard <br/> to initialize your first distribution.
                                    </p>
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <EmailLogsModal 
                isOpen={isLogsModalOpen} 
                onClose={() => setIsLogsModalOpen(false)} 
                campaignId={selectedCampaignId}
                logs={selectedLogs}
                loading={isLoadingLogs}
            />
        </div>
    );
};

const thStyle = { padding: '16px', fontWeight: '700' };
const tdStyle = { padding: '16px', fontSize: '14px', color: 'var(--text-secondary)' };

export default CampaignHistory;

const EmailLogsModal = ({ isOpen, onClose, campaignId, logs, loading }) => {
    if (!isOpen) return null;

    return (
        <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(12px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 10000, padding: '20px'
        }}>
            <div className="glass-card" style={{ 
                width: '100%', maxWidth: '900px', maxHeight: '80vh', 
                overflow: 'hidden', display: 'flex', flexDirection: 'column',
                padding: '0', border: '1px solid var(--glass-border)'
            }}>
                {/* Modal Header */}
                <div style={{ 
                    padding: '25px 30px', borderBottom: '1px solid var(--glass-border)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    background: 'rgba(255,255,255,0.03)'
                }}>
                    <div>
                        <h3 style={{ margin: 0, fontSize: '1.4rem' }}>Transmission Logs</h3>
                        <p style={{ margin: '5px 0 0 0', color: 'var(--text-secondary)', fontSize: '12px' }}>
                            Detailed delivery report for Campaign: <span style={{ color: 'var(--accent-primary)', fontWeight: 'bold' }}>{campaignId}</span>
                        </p>
                    </div>
                    <button 
                        onClick={onClose}
                        className="btn-secondary"
                        style={{ padding: '8px 15px', borderRadius: '8px', border: 'none', background: 'rgba(244, 63, 94, 0.1)', color: 'var(--accent-error)' }}
                    >
                        Close
                    </button>
                </div>

                {/* Modal Content */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '30px' }}>
                    {loading ? (
                        <div style={{ textAlign: 'center', padding: '100px 0' }}>
                            <div className="loader" style={{ marginBottom: '15px' }}>⏳</div>
                            <p style={{ color: 'var(--text-secondary)' }}>Retrieving metadata from AWS...</p>
                        </div>
                    ) : logs.length > 0 ? (
                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                            <thead>
                                <tr style={{ color: 'var(--text-secondary)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                    <th style={modalThStyle}>Recipient Email</th>
                                    <th style={modalThStyle}>Sent At</th>
                                    <th style={modalThStyle}>Status</th>
                                    <th style={modalThStyle}>Message ID</th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.map((log, i) => (
                                    <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                        <td style={modalTdStyle}>{log.recipient_email || 'N/A'}</td>
                                        <td style={modalTdStyle}>
                                            {log.timestamp ? new Date(log.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'N/A'}
                                        </td>
                                        <td style={modalTdStyle}>
                                            <span className={`badge ${log.status === 'SUCCESS' ? 'badge-success' : 'badge-error'}`} style={{ fontSize: '10px' }}>
                                                {log.status || 'UNKNOWN'}
                                            </span>
                                        </td>
                                        <td style={modalTdStyle}>
                                            <div style={{ fontSize: '10px', color: 'rgba(255,255,255,0.4)', fontFamily: 'monospace' }}>
                                                {log.message_id || 'N/A'}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <div style={{ textAlign: 'center', padding: '100px 0' }}>
                            <div style={{ fontSize: '40px', marginBottom: '15px', opacity: 0.3 }}>🔍</div>
                            <p style={{ color: 'var(--text-secondary)' }}>No detailed logs found for this campaign.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const modalThStyle = { padding: '12px 15px', fontWeight: '700', borderBottom: '1px solid var(--glass-border)' };
const modalTdStyle = { padding: '12px 15px', fontSize: '13px', color: 'var(--text-secondary)' };
