import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import ReactQuill, { Quill } from 'react-quill-new';
import 'react-quill/dist/quill.snow.css';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

// Register custom image blot to allow responsive styles and preserve them in Delta/HTML
if (Quill) {
    const ImageBlot = Quill.import('formats/image');
    class StyledImage extends ImageBlot {
        static create(value) {
            let node = super.create(value);
            node.setAttribute('style', 'max-width: 100%; height: auto; border-radius: 8px; margin: 10px 0; display: block;');
            node.setAttribute('alt', 'Email Image');
            return node;
        }
        static formats(node) {
            return {
                style: node.getAttribute('style'),
                alt: node.getAttribute('alt')
            };
        }
    }
    StyledImage.blotName = 'image'; // Override standard image blot
    StyledImage.tagName = 'img';
    Quill.register(StyledImage, true);
}

const CommandCenter = ({ 
    viewMode = 'dashboard',
    emailSubject,
    setEmailSubject,
    emailMessage,
    setEmailMessage,
    campaigns = []
}) => {
    // Stats State with defensive defaults
    const [stats, setStats] = useState({ 
        total_emails: 0, 
        sent_count: 0, 
        error_count: 0,
        s3_storage_mb: 0,
        campaign_name: '' 
    });
    const [speed, setSpeed] = useState("0.0");
    const [chartData, setChartData] = useState([]);
    const [isFinished, setIsFinished] = useState(false);
    const previousSentRef = useRef(0);

    // Form States - Initialized with empty strings to avoid uncontrolled warning
    // Form States - Handled via props from App.js for reuse logic
    const [recipientEmail, setRecipientEmail] = useState('');
    const [isHtmlMode, setIsHtmlMode] = useState(false);
    const [csvFile, setCsvFile] = useState(null);
    const [actionStatus, setActionStatus] = useState({ type: '', message: '' });
    const [activeTab, setActiveTab] = useState('single');

    const INVOKE_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com';

    // --- Memoized Stats Fetcher ---
    const fetchLiveStats = useCallback(async () => {
        try {
            const response = await fetch(`${INVOKE_URL}/campaign-stats`);
            const rawData = await response.json();
            
            let data = rawData;
            if (rawData.body) {
                data = typeof rawData.body === 'string' ? JSON.parse(rawData.body) : rawData.body;
            }

            if (!data) return;

            let lifetimeStats = { total_emails: 0, sent_count: 0, error_count: 0 };
            let activeCampaign = null;

            // Handle Structured Object (Direct from updated Backend)
            if (data.global_stats && data.latest_campaign) {
                lifetimeStats = {
                    total_emails: Number(data.global_stats.total_emails?.N || data.global_stats.total_emails || 0),
                    sent_count: Number(data.global_stats.sent_count?.N || data.global_stats.sent_count || 0),
                    error_count: Number(data.global_stats.error_count?.N || data.global_stats.error_count || 0),
                    s3_storage_mb: Number(data.global_stats.s3_storage_mb?.N || data.global_stats.s3_storage_mb || 0)
                };
                activeCampaign = data.latest_campaign;
            } 
            // Handle Array of Campaigns (Manual Aggregation)
            else if (Array.isArray(data) && data.length > 0) {
                lifetimeStats = data.reduce((acc, camp) => {
                    const total = Number(camp.total_emails?.N || camp.total_emails || 0);
                    const sent = Number(camp.sent_count?.N || camp.sent_count || 0);
                    const errors = Number(camp.error_count?.N || camp.error_count || 0);
                    return {
                        total_emails: acc.total_emails + total,
                        sent_count: acc.sent_count + sent,
                        error_count: acc.error_count + errors
                    };
                }, { total_emails: 0, sent_count: 0, error_count: 0 });
                activeCampaign = [...data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
            }

            if (activeCampaign) {
                const activeSent = Number(activeCampaign.sent_count?.N || activeCampaign.sent_count || 0);
                const activeTotal = Number(activeCampaign.total_emails?.N || activeCampaign.total_emails || 0);
                const activeErrors = Number(activeCampaign.error_count?.N || activeCampaign.error_count || 0);
                const activeName = activeCampaign.campaign_name?.S || activeCampaign.campaign_name || 'Active Campaign';

                setStats({ 
                    ...lifetimeStats, 
                    campaign_name: activeName,
                    active_total: activeTotal,
                    active_sent: activeSent,
                    active_errors: activeErrors
                });

                const diff = activeSent - previousSentRef.current;
                const currentSpeed = (diff > 0 ? (diff / 2) : 0).toFixed(1);
                setSpeed(currentSpeed);
                previousSentRef.current = activeSent;

                setChartData(prev => [
                    ...prev.slice(-14),
                    { time: new Date().toLocaleTimeString().split(' ')[0], Speed: Number(currentSpeed) }
                ]);

                if (activeTotal > 0 && (activeSent + activeErrors) >= activeTotal) {
                    setIsFinished(true);
                    setSpeed("0.0");
                } else {
                    setIsFinished(false);
                }
            }
        } catch (error) {
            console.error("Dashboard Sync Error:", error);
        }
    }, [INVOKE_URL]);

    // --- Polling Lifecycle ---
    useEffect(() => {
        fetchLiveStats(); // Immediate fetch
        
        const intervalId = setInterval(() => {
            if (!isFinished) {
                fetchLiveStats();
            }
        }, 2000);

        return () => clearInterval(intervalId);
    }, [fetchLiveStats, isFinished]);

    // --- Global Failure Download ---
    const downloadAllFailures = async () => {
        try {
            setActionStatus({ type: 'info', message: 'Generating global failure report...' });
            const response = await fetch(`${INVOKE_URL}/failed-emails`);
            const data = await response.json();
            
            if (!data || data.length === 0) {
                setActionStatus({ type: 'error', message: 'No system-wide failures found.' });
                return;
            }

            const headers = ['Email Address', 'Error Reason', 'Timestamp', 'Campaign ID'];
            const csvRows = [headers.join(',')];

            data.forEach(item => {
                const email = `"${item.email || ''}"`;
                const reason = `"${item.error_reason || ''}"`;
                const time = `"${item.timestamp || ''}"`;
                const campId = `"${item.campaign_id || ''}"`;
                csvRows.push([email, reason, time, campId].join(','));
            });

            const csvString = csvRows.join('\n');
            const blob = new Blob([csvString], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.setAttribute('hidden', '');
            a.setAttribute('href', url);
            a.setAttribute('download', `global_failures_${new Date().getTime()}.csv`);
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            setActionStatus({ type: 'success', message: '✅ Global failure report downloaded.' });
        } catch (error) {
            console.error("Global download error:", error);
            setActionStatus({ type: 'error', message: '❌ System error during report generation.' });
        }
    };
    // --- Per-Campaign Failure Download ---
    const downloadFailedEmails = useCallback(async () => {
        try {
            setActionStatus({ type: 'info', message: 'Fetching campaign failures...' });
            const response = await fetch(`${INVOKE_URL}/failed-emails`);
            const rawData = await response.json();
            
            let data = rawData;
            if (rawData.body) {
                data = typeof rawData.body === 'string' ? JSON.parse(rawData.body) : rawData.body;
            }

            if (!data || data.length === 0) {
                setActionStatus({ type: 'error', message: 'No failed emails found.' });
                return;
            }

            const currentCampaignName = stats.campaign_name;
            const campaignData = data.filter(item => item.campaign_name === currentCampaignName || !currentCampaignName);

            if (campaignData.length === 0) {
                setActionStatus({ type: 'error', message: 'No failures found for this campaign.' });
                return;
            }

            const headers = ['Email Address', 'Error Reason', 'Timestamp'];
            const csvRows = [headers.join(',')];

            campaignData.forEach(item => {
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
            a.setAttribute('download', `failures_${currentCampaignName || 'campaign'}_${new Date().getTime()}.csv`);
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            setActionStatus({ type: 'success', message: '✅ Campaign failure report downloaded.' });
        } catch (error) {
            console.error("Error downloading failures:", error);
            setActionStatus({ type: 'error', message: '❌ Download failed.' });
        }
    }, [INVOKE_URL, stats.campaign_name]);

    // --- Handlers ---
    const handleSingleSubmit = async (e) => {
        e.preventDefault();
        setActionStatus({ type: 'info', message: 'Sending single email...' });
        try {
            const response = await fetch(`${INVOKE_URL}/send-email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    email: recipientEmail,
                    subject: emailSubject,
                    message: emailMessage
                }),
            });
            if (response.ok) {
                setActionStatus({ type: 'success', message: '✅ Success! Email added to queue.' });
                setRecipientEmail('');
                setEmailSubject('');
                setEmailMessage('');
            } else {
                setActionStatus({ type: 'error', message: '❌ Failed to send email.' });
            }
        } catch (error) {
            setActionStatus({ type: 'error', message: '❌ Connection error.' });
        }
    };

    const handleCsvUpload = async (e) => {
        e.preventDefault();
        
        // Validation for required fields
        if (!csvFile) {
            setActionStatus({ type: 'error', message: 'Please select a CSV file.' });
            return;
        }
        if (!emailSubject || !emailMessage) {
            setActionStatus({ type: 'error', message: 'Subject and HTML Template are required for Bulk Campaign.' });
            return;
        }

        try {
            // 1. Create Campaign Metadata and get ID
            setActionStatus({ type: 'info', message: 'Initializing campaign setup...' });
            const metaResponse = await fetch(`${INVOKE_URL}/create-campaign`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    subject: emailSubject,
                    html_template: emailMessage,
                    campaign_name: csvFile.name
                })
            });

            if (!metaResponse.ok) throw new Error('Failed to create campaign metadata');
            const metaData = await metaResponse.json();
            const campaignId = metaData.campaign_id;

            // 2. Rename CSV file to Campaign ID
            const renamedFile = new File([csvFile], `${campaignId}.csv`, { type: csvFile.type });

            // 3. Get S3 Upload URL and upload
            setActionStatus({ type: 'info', message: 'Getting secure upload authorization...' });
            const res = await fetch(`${INVOKE_URL}/get-upload-url?filename=${campaignId}.csv`); 
            const { uploadURL } = await res.json();
            
            setActionStatus({ type: 'info', message: 'Uploading contact list to S3...' });
            const uploadRes = await fetch(uploadURL, {
                method: 'PUT',
                headers: { 'Content-Type': 'text/csv' },
                body: renamedFile,
            });

            if (uploadRes.ok) {
                setActionStatus({ type: 'success', message: '✅ Bulk campaign started successfully!' });
                setCsvFile(null);
                setEmailSubject('');
                setEmailMessage('');
            } else {
                setActionStatus({ type: 'error', message: '❌ S3 Upload failed.' });
            }
        } catch (error) {
            console.error("Bulk Upload Error:", error);
            setActionStatus({ type: 'error', message: '❌ System error during bulk initialization.' });
        }
    };

    const handleReuseCampaign = (campaign) => {
        // Since we are already in CommandCenter, we just update the props
        setEmailSubject(campaign.subject?.S || campaign.subject || '');
        setEmailMessage(campaign.html_template?.S || campaign.html_template || '');
        
        // Smooth scroll to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const progress = stats.active_total > 0 
        ? Math.round(((stats.active_sent + stats.active_errors) / stats.active_total) * 100) 
        : 0;

    return (
        <div style={{ maxWidth: '1400px', margin: 'auto' }}>
            {viewMode === 'dashboard' ? (
                <>
                    {/* Stats Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', marginBottom: '40px' }}>
                        <StatCard title="Total Queued" value={stats.total_emails} icon="📥" color="var(--accent-primary)" trend="+12.5%" />
                        <StatCard title="Delivered" value={stats.sent_count} icon="✅" color="var(--accent-success)" trend="+98.2%" />
                        <StatCard title="Failures" value={stats.error_count} icon="⚠️" color="var(--accent-error)" trend="-2.1%" />
                        <StatCard title="Throughput" value={`${speed}/s`} icon="⚡" color="var(--accent-secondary)" trend="Steady" />
                        <StatCard title="S3 Storage Used" value={`${stats.s3_storage_mb} MB`} icon="🗄️" color="var(--accent-primary)" trend="Real-time" />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '30px', marginBottom: '40px' }}>
                        {/* Activity Chart Card */}
                        <div className="glass-card" style={{ padding: '30px', minHeight: '400px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px' }}>
                                <div>
                                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <span style={{ fontSize: '20px' }}>📈</span> Transmission Throughput
                                    </h3>
                                    <p style={{ margin: '5px 0 0 0', color: 'var(--text-secondary)', fontSize: '13px' }}>Real-time AWS SES delivery metrics</p>
                                </div>
                                <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', padding: '4px' }}>
                                    {['1H', '24H', '7D'].map(range => (
                                        <button 
                                            key={range}
                                            className={`btn-secondary ${range === '1H' ? 'active' : ''}`} 
                                            style={{ 
                                                padding: '6px 12px', fontSize: '11px', border: 'none', 
                                                background: range === '1H' ? 'rgba(255,255,255,0.1)' : 'transparent',
                                                minWidth: '45px'
                                            }}
                                        >
                                            {range}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div style={{ width: '100%', height: '320px' }}>
                                <ResponsiveContainer>
                                    <LineChart data={chartData}>
                                        <defs>
                                            <linearGradient id="colorSpeed" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.2}/>
                                                <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0}/>
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                        <XAxis dataKey="time" stroke="var(--text-secondary)" fontSize={10} axisLine={false} tickLine={false} />
                                        <YAxis stroke="var(--text-secondary)" fontSize={10} axisLine={false} tickLine={false} allowDecimals={false} />
                                        <Tooltip 
                                            contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--glass-border)', borderRadius: '12px', backdropFilter: 'blur(10px)' }}
                                            itemStyle={{ fontSize: '12px', color: 'white' }}
                                        />
                                        <Line 
                                            type="monotone" 
                                            dataKey="Speed" 
                                            stroke="#8b5cf6" 
                                            strokeWidth={3} 
                                            dot={false}
                                            activeDot={{ r: 6, fill: '#8b5cf6', stroke: 'white', strokeWidth: 2 }} 
                                            isAnimationActive={true} 
                                        />
                                    </LineChart>
                                </ResponsiveContainer>
                            </div>
                        </div>

                        {/* Recent Alerts / Quick Info */}
                        <div className="glass-card" style={{ padding: '30px' }}>
                            <h3 style={{ margin: '0 0 20px 0' }}>Infrastructure Health</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                                <HealthRow label="Service Connectivity" status={stats.total_emails > 0 ? "Linked" : "Idle"} color="var(--accent-success)" />
                                <HealthRow 
                                    label="Delivery Success Rate" 
                                    status={`${stats.sent_count > 0 ? ((stats.sent_count / (stats.sent_count + stats.error_count)) * 100).toFixed(1) : "100"}%`} 
                                    color={stats.error_count === 0 ? "var(--accent-success)" : "var(--accent-primary)"} 
                                />
                                <HealthRow label="Transmission Protocol" status="AWS SES" color="var(--accent-secondary)" />
                                <HealthRow label="Gateway Latency" status="Nominal" color="var(--accent-success)" />
                            </div>
                            
                            <hr style={{ border: 'none', borderTop: '1px solid var(--glass-border)', margin: '25px 0' }} />
                            
                            <button 
                                onClick={downloadAllFailures}
                                className="btn-secondary"
                                style={{ width: '100%', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                            >
                                📁 Generate Diagnostic Data
                            </button>
                        </div>
                    </div>

                    {/* Campaign Progress Card */}
                    <div className="glass-card" style={{ padding: '30px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px', alignItems: 'flex-end' }}>
                            <div>
                                <h3 style={{ margin: 0 }}>Active Distribution Flow</h3>
                                <p style={{ margin: '5px 0 0 0', color: 'var(--text-secondary)', fontSize: '14px' }}>
                                    {stats.active_sent + stats.active_errors} of {stats.active_total} processed for <b>"{stats.campaign_name || 'Standby'}"</b>
                                </p>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: '700', marginBottom: '5px' }}>Batch Progress</div>
                                <div style={{ fontSize: '28px', fontWeight: '800', color: isFinished ? 'var(--accent-success)' : 'var(--accent-primary)' }}>{progress}%</div>
                            </div>
                        </div>
                        <div style={{ width: '100%', background: 'rgba(255,255,255,0.02)', borderRadius: '20px', height: '14px', overflow: 'hidden', padding: '2px', border: '1px solid var(--glass-border)' }}>
                            <div style={{ 
                                width: `${progress}%`, 
                                background: `linear-gradient(90deg, #8b5cf6, var(--accent-primary))`,
                                height: '100%', 
                                borderRadius: '20px',
                                transition: 'width 1s cubic-bezier(0.4, 0, 0.2, 1)',
                                boxShadow: '0 0 15px rgba(139, 92, 246, 0.3)'
                            }}></div>
                        </div>
                    </div>
                </>
            ) : (
                <div className="glass-card" style={{ padding: '0', overflow: 'hidden' }}>
                    <div style={{ display: 'flex', borderBottom: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.02)' }}>
                        <button 
                            className={`nav-item ${activeTab === 'single' ? 'active' : ''}`}
                            onClick={() => setActiveTab('single')}
                            style={{ border: 'none', borderRadius: '0', margin: '0', padding: '20px 40px', background: activeTab === 'single' ? 'rgba(59, 130, 246, 0.1)' : 'transparent' }}
                        >
                            Single Dispatch
                        </button>
                        <button 
                            className={`nav-item ${activeTab === 'bulk' ? 'active' : ''}`}
                            onClick={() => setActiveTab('bulk')}
                            style={{ border: 'none', borderRadius: '0', margin: '0', padding: '20px 40px', background: activeTab === 'bulk' ? 'rgba(59, 130, 246, 0.1)' : 'transparent' }}
                        >
                            Bulk CSV Mode
                        </button>
                    </div>

                    <div style={{ padding: '40px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '40px' }}>
                            {/* Left Side: Form */}
                            <div>
                                {activeTab === 'single' ? (
                                    <form onSubmit={handleSingleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '25px' }}>
                                        <div>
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
                                        <ComposerFields 
                                            emailSubject={emailSubject} 
                                            setEmailSubject={setEmailSubject} 
                                            emailMessage={emailMessage} 
                                            setEmailMessage={setEmailMessage}
                                            isHtmlMode={isHtmlMode}
                                            setIsHtmlMode={setIsHtmlMode}
                                            hint={false}
                                            activeTab={activeTab}
                                            campaigns={campaigns}
                                        />
                                        <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: '10px', height: '50px' }}>Dispatch Single Email</button>
                                    </form>
                                ) : (
                                    <form onSubmit={handleCsvUpload} style={{ display: 'flex', flexDirection: 'column', gap: '25px' }}>
                                        <div className="glass-card" style={{ padding: '30px', background: 'rgba(0,0,0,0.2)', borderStyle: 'dashed' }}>
                                            <label style={{ display: 'block', marginBottom: '15px', color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 'bold' }}>Step 1: Upload Recipient List</label>
                                            <input 
                                                type="file" 
                                                accept=".csv"
                                                onChange={(e) => setCsvFile(e.target.files[0])}
                                                style={{ width: '100%', cursor: 'pointer' }}
                                            />
                                            <p style={{ marginTop: '10px', fontSize: '12px', color: 'var(--text-secondary)' }}>Supported formats: .csv only. Max 100k rows.</p>
                                        </div>
                                        <div style={{ marginTop: '10px' }}>
                                            <label style={{ display: 'block', marginBottom: '15px', color: 'var(--text-secondary)', fontSize: '14px', fontWeight: 'bold' }}>Step 2: Compose Template</label>
                                            <ComposerFields 
                                                emailSubject={emailSubject} 
                                                setEmailSubject={setEmailSubject} 
                                                emailMessage={emailMessage} 
                                                setEmailMessage={setEmailMessage}
                                                isHtmlMode={isHtmlMode}
                                                setIsHtmlMode={setIsHtmlMode}
                                                hint={true}
                                                activeTab={activeTab}
                                                campaigns={campaigns}
                                            />
                                        </div>
                                        <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: '10px', height: '50px' }}>Initialize Bulk Distribution</button>
                                    </form>
                                )}

                                {actionStatus.message && (
                                    <div style={{ 
                                        marginTop: '30px', padding: '15px', borderRadius: '12px', 
                                        background: actionStatus.type === 'error' ? 'rgba(244, 63, 94, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                                        color: actionStatus.type === 'error' ? 'var(--accent-error)' : 'var(--accent-success)',
                                        fontSize: '14px', border: `1px solid ${actionStatus.type === 'error' ? 'rgba(244, 63, 94, 0.2)' : 'rgba(16, 185, 129, 0.2)'}`,
                                        fontWeight: '500'
                                    }}>
                                        {actionStatus.message}
                                    </div>
                                )}
                            </div>

                            {/* Right Side: Live Preview */}
                            <div className="preview-pane">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                                    <label style={{ color: 'var(--text-secondary)', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                                        Live Inbox Preview
                                    </label>
                                    <span className="badge badge-blue" style={{ fontSize: '10px' }}>Mock View</span>
                                </div>
                                <div className="email-mock-container" style={{ borderRadius: '16px', border: '1px solid var(--glass-border)' }}>
                                    <div className="email-mock-header">
                                        <div className="email-mock-header-row">
                                            <span className="email-mock-label">From:</span>
                                            <span className="email-mock-value">hello@pasindubanuka.dev</span>
                                        </div>
                                        <div className="email-mock-header-row">
                                            <span className="email-mock-label">To:</span>
                                            <span className="email-mock-value">{activeTab === 'single' ? (recipientEmail || 'recipient@domain.com') : 'CSV Recipient List'}</span>
                                        </div>
                                        <div className="email-mock-subject">
                                            {emailSubject || '(Untitled Campaign)'}
                                        </div>
                                    </div>
                                    <div className="email-mock-body" style={{ minHeight: '400px' }}>
                                        {emailMessage ? (
                                            <div dangerouslySetInnerHTML={{ __html: emailMessage }} />
                                        ) : (
                                            <div style={{ color: '#94a3b8', fontStyle: 'italic', textAlign: 'center', marginTop: '100px' }}>
                                                Start composing to see the preview...
                                            </div>
                                        )}
                                    </div>
                                    <div className="email-mock-footer">
                                        <p>© 2026 Enterprise Email Cloud. All rights reserved.</p>
                                        <p style={{ marginTop: '8px' }}>
                                            <a href="#" style={{ color: 'var(--accent-primary)', textDecoration: 'none' }}>Privacy Policy</a> | 
                                            <a href="#" style={{ color: 'var(--accent-primary)', textDecoration: 'none', marginLeft: '10px' }}>Unsubscribe</a>
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Error Actions Section */}
            {stats.error_count > 0 && viewMode === 'dashboard' && (
                <div style={{ 
                    marginTop: '40px', padding: '40px', textAlign: 'center', 
                    background: 'rgba(244, 63, 94, 0.03)', border: '1px solid rgba(244, 63, 94, 0.1)', 
                    borderRadius: '24px', backdropFilter: 'blur(10px)'
                }}>
                    <div style={{ fontSize: '48px', marginBottom: '20px' }}>🚨</div>
                    <h3 style={{ color: 'var(--accent-error)', margin: '0 0 10px 0', fontSize: '1.5rem', fontWeight: '800' }}>Critical Delivery Failures Detected</h3>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '30px', maxWidth: '600px', margin: '0 auto 30px auto' }}>
                        The system encountered errors for <b>{stats.error_count}</b> recipients. Please download the diagnostic report to identify and resolve these issues.
                    </p>
                    <button 
                        onClick={downloadFailedEmails}
                        className="btn-primary"
                        style={{ padding: '16px 32px', background: 'var(--accent-error)', boxShadow: '0 8px 24px rgba(244, 63, 94, 0.3)' }}
                    >
                        ⬇️ Download Diagnostic Report (CSV)
                    </button>
                    <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'center', gap: '15px' }}>
                          <p style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
                             💡 Tip: Use the <b>Smart Suggestions</b> in the composer to reuse past templates.
                          </p>
                     </div>
                </div>
            )}
        </div>
    );
};

export default CommandCenter;

const StatCard = ({ title, value, icon, color, trend }) => (
    <div className="glass-card" style={{ padding: '25px', position: 'relative', overflow: 'hidden' }}>
        <div style={{ 
            position: 'absolute', top: '-10px', right: '-10px', fontSize: '60px', 
            opacity: '0.05', transform: 'rotate(-15deg)', color: color 
        }}>
            {icon}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '15px' }}>
            <div style={{ background: `${color}20`, padding: '10px', borderRadius: '12px' }}>
                <span style={{ fontSize: '24px' }}>{icon}</span>
            </div>
            {trend && (
                <span style={{ 
                    fontSize: '12px', fontWeight: '600', padding: '4px 8px', borderRadius: '6px',
                    background: trend.startsWith('+') ? 'rgba(16, 185, 129, 0.1)' : 'rgba(244, 63, 94, 0.1)',
                    color: trend.startsWith('+') ? 'var(--accent-success)' : 'var(--accent-error)'
                }}>
                    {trend}
                </span>
            )}
        </div>
        <div style={{ color: 'var(--text-secondary)', fontSize: '13px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '5px' }}>{title}</div>
        <div style={{ fontSize: '32px', fontWeight: '800', letterSpacing: '-0.5px' }}>{value}</div>
    </div>
);

const HealthRow = ({ label, status, color }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0' }}>
        <span style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: color, boxShadow: `0 0 10px ${color}` }}></div>
            <span style={{ fontSize: '14px', fontWeight: '600', color: 'white' }}>{status}</span>
        </div>
    </div>
);

const ComposerFields = ({ 
    emailSubject, setEmailSubject, 
    emailMessage, setEmailMessage, 
    isHtmlMode, setIsHtmlMode,
    hint, activeTab,
    campaigns = []
}) => {
    const [isImageModalOpen, setIsImageModalOpen] = useState(false);
    const [tempImageUrl, setTempImageUrl] = useState('');
    const [activeSuggestionField, setActiveSuggestionField] = useState(null); // 'subject' or 'message'
    const quillRef = useRef(null);

    const recentCampaigns = useMemo(() => {
        return campaigns.slice(0, 3);
    }, [campaigns]);

    const handleSelectSuggestion = (camp) => {
        setEmailSubject(camp.subject?.S || camp.subject || '');
        setEmailMessage(camp.html_template?.S || camp.html_template || '');
        setActiveSuggestionField(null);
    };

    const imageHandler = useCallback(() => {
        setIsImageModalOpen(true);
    }, []);

    const quillModules = useMemo(() => ({
        toolbar: {
            container: [
                [{ 'header': [1, 2, false] }],
                ['bold', 'italic', 'underline', 'strike'],
                [{ 'list': 'ordered' }, { 'list': 'bullet' }],
                ['link', 'image'],
                ['clean']
            ],
            handlers: {
                image: imageHandler
            }
        }
    }), [imageHandler]);

    const quillFormats = [
        'header', 'bold', 'italic', 'underline', 'strike',
        'list', 'bullet', 'link', 'image'
    ];

    const insertImage = () => {
        if (!tempImageUrl) return;
        const editor = quillRef.current.getEditor();
        const range = editor.getSelection();
        const index = range ? range.index : editor.getLength();
        
        // Use insertEmbed with the overridden 'image' blot
        editor.insertEmbed(index, 'image', tempImageUrl, 'user');
        editor.setSelection(index + 1);
        
        setIsImageModalOpen(false);
        setTempImageUrl('');
    };

    const formatBytes = (bytes, decimals = 2) => {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
    };

    const messageSize = new Blob([emailMessage || '']).size;
    const totalSize = messageSize;

    const getSizeBadgeColor = () => {
        if (totalSize > 10 * 1024 * 1024) return 'var(--accent-error)';
        if (totalSize > 100 * 1024) return '#f59e0b'; // Amber warning
        return 'var(--accent-primary)';
    };


    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Image URL Modal */}
            {isImageModalOpen && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(8px)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    zIndex: 10000, padding: '20px'
                }}>
                    <div className="glass-card" style={{ width: '100%', maxWidth: '450px', padding: '30px' }}>
                        <h3 style={{ margin: '0 0 20px 0' }}>Insert Image URL</h3>
                        <input 
                            type="text" 
                            placeholder="https://example.com/image.jpg"
                            value={tempImageUrl}
                            onChange={(e) => setTempImageUrl(e.target.value)}
                            autoFocus
                            style={{ width: '100%', marginBottom: '20px', boxSizing: 'border-box' }}
                        />
                        <div style={{ display: 'flex', gap: '15px' }}>
                            <button 
                                onClick={insertImage}
                                className="btn-primary" 
                                style={{ flex: 1, height: '45px' }}
                            >
                                Insert Image
                            </button>
                            <button 
                                onClick={() => { setIsImageModalOpen(false); setTempImageUrl(''); }}
                                className="btn-secondary" 
                                style={{ flex: 1, height: '45px' }}
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div style={{ position: 'relative' }}>
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--text-secondary)', fontSize: '14px' }}>Subject</label>
                <input 
                    type="text" 
                    placeholder="Enter email subject..." 
                    value={emailSubject || ''}
                    onChange={(e) => {
                        setEmailSubject(e.target.value);
                        setActiveSuggestionField(null);
                    }}
                    onFocus={() => setActiveSuggestionField('subject')}
                    onBlur={() => setTimeout(() => setActiveSuggestionField(null), 200)}
                    required 
                    style={{ width: '100%', boxSizing: 'border-box' }}
                />
                {activeSuggestionField === 'subject' && recentCampaigns.length > 0 && (
                    <SmartSuggestions 
                        data={recentCampaigns} 
                        type="subject" 
                        onSelect={handleSelectSuggestion} 
                    />
                )}
            </div>

            <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>Message Body</label>
                    <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '6px', padding: '2px' }}>
                        <button 
                            type="button"
                            onClick={() => setIsHtmlMode(false)}
                            style={{ 
                                padding: '4px 10px', fontSize: '12px', border: 'none', borderRadius: '4px', cursor: 'pointer',
                                background: !isHtmlMode ? 'var(--accent-primary)' : 'transparent',
                                color: 'white'
                            }}
                        >
                            Rich Text
                        </button>
                        <button 
                            type="button"
                            onClick={() => setIsHtmlMode(true)}
                            style={{ 
                                padding: '4px 10px', fontSize: '12px', border: 'none', borderRadius: '4px', cursor: 'pointer',
                                background: isHtmlMode ? 'var(--accent-primary)' : 'transparent',
                                color: 'white'
                            }}
                        >
                            Raw HTML
                        </button>
                    </div>
                </div>

                <div style={{ minHeight: '300px', position: 'relative' }}>
                    {activeSuggestionField === 'message' && recentCampaigns.length > 0 && (
                        <SmartSuggestions 
                            data={recentCampaigns} 
                            type="message" 
                            onSelect={handleSelectSuggestion} 
                        />
                    )}

                    {!isHtmlMode ? (
                        <div onFocus={() => setActiveSuggestionField('message')} onBlur={() => setTimeout(() => setActiveSuggestionField(null), 200)}>
                            <ReactQuill 
                                ref={quillRef}
                                theme="snow" 
                                value={emailMessage} 
                                onChange={(content, delta, source) => {
                                    if (source === 'user') {
                                        setEmailMessage(content);
                                        setActiveSuggestionField(null);
                                    } else {
                                        setEmailMessage(content);
                                    }
                                }}
                                modules={quillModules}
                                formats={quillFormats}
                                placeholder="Compose your email here..."
                            />
                        </div>
                    ) : (
                        <textarea 
                            value={emailMessage}
                            onChange={(e) => {
                                setEmailMessage(e.target.value);
                                setActiveSuggestionField(null);
                            }}
                            onFocus={() => setActiveSuggestionField('message')}
                            onBlur={() => setTimeout(() => setActiveSuggestionField(null), 200)}
                            placeholder="Paste your raw HTML here..."
                            style={{ 
                                width: '100%', height: '300px', boxSizing: 'border-box',
                                background: 'rgba(0,0,0,0.2)', color: 'white', border: '1px solid var(--glass-border)',
                                borderRadius: '8px', padding: '12px', fontFamily: 'monospace', fontSize: '14px',
                                resize: 'vertical'
                            }}
                        />
                    )}
                    
                    <div style={{ 
                        position: 'absolute', bottom: '10px', right: '10px', 
                        padding: '4px 8px', borderRadius: '6px', fontSize: '10px', fontWeight: 'bold',
                        background: getSizeBadgeColor(), color: 'white', backdropFilter: 'blur(5px)',
                        transition: 'background 0.3s'
                    }}>
                        Total Size: {formatBytes(totalSize)}
                    </div>
                </div>
                {totalSize > 10 * 1024 * 1024 && (
                    <p style={{ color: 'var(--accent-error)', fontSize: '11px', marginTop: '5px', fontWeight: 'bold' }}>
                        ⚠️ Warning: Total payload exceeds 10MB. Large emails may be rejected.
                    </p>
                )}
                {hint && (
                    <p style={{ marginTop: '10px', color: 'var(--text-secondary)', fontSize: '12px', fontStyle: 'italic' }}>
                        💡 Tip: Use <b>{"{{email}}"}</b> or <b>{"{{name}}"}</b> placeholders to personalize your message.
                    </p>
                )}
            </div>
        </div>
    );
};

const SmartSuggestions = ({ data, type, onSelect }) => {
    const stripHtml = (html) => {
        const tmp = document.createElement("DIV");
        tmp.innerHTML = html;
        return tmp.textContent || tmp.innerText || "";
    };

    return (
        <div className="suggestions-dropdown glass-card">
            <div style={{ padding: '8px 12px', fontSize: '10px', fontWeight: '700', color: 'var(--accent-primary)', textTransform: 'uppercase', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                Recent Templates
            </div>
            {data.map((camp, idx) => (
                <div 
                    key={idx} 
                    className="suggestion-item"
                    onClick={() => onSelect(camp)}
                >
                    <div className="suggestion-title">
                        {camp.subject?.S || camp.subject || '(No Subject)'}
                    </div>
                    <div className="suggestion-preview">
                        {stripHtml(camp.html_template?.S || camp.html_template || '').substring(0, 60)}...
                    </div>
                </div>
            ))}
        </div>
    );
};
