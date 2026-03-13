import React, { useState, useEffect } from 'react';
import CommandCenter from './CommandCenter';
import CampaignHistory from './CampaignHistory';

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(true);
  const [campaigns, setCampaigns] = useState([]);

  const INVOKE_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com';

  useEffect(() => {
    fetchHistory();
    // Poll every 30 seconds for new data
    const interval = setInterval(fetchHistory, 30000);
    return () => clearInterval(interval);
  }, []);

  const fetchHistory = async () => {
    try {
      const response = await fetch(`${INVOKE_URL}/campaign-history`);
      const data = await response.json();
      setCampaigns(data || []);
    } catch (error) {
      console.error("Error fetching history:", error);
    }
  };

  const handleReuse = (campaign) => {
    setEmailSubject(campaign.subject?.S || campaign.subject || '');
    setEmailMessage(campaign.html_template?.S || campaign.html_template || '');
    setActiveTab('composer');
    // Smooth scroll is handled by switching tabs, but we can also ensure it:
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className={`app-wrapper ${!isSidebarExpanded ? 'sidebar-collapsed' : ''}`}>
      {/* Sidebar Navigation */}
      <aside className={`sidebar ${!isSidebarExpanded ? 'collapsed' : ''}`}>
        <button 
          className="sidebar-toggle" 
          onClick={() => setIsSidebarExpanded(!isSidebarExpanded)}
          title={isSidebarExpanded ? "Collapse Sidebar" : "Expand Sidebar"}
        >
          {isSidebarExpanded ? '◀' : '▶'}
        </button>
        <div className="sidebar-logo">
          EMAIL PRO
        </div>
        
        <nav>
          <div 
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <span style={{ fontSize: '20px' }}>📊</span>
            <span>Dashboard</span>
          </div>
          
          <div 
            className={`nav-item ${activeTab === 'composer' ? 'active' : ''}`}
            onClick={() => setActiveTab('composer')}
          >
            <span style={{ fontSize: '20px' }}>✉️</span>
            <span>Email Composer</span>
          </div>
          
          <div 
            className={`nav-item ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <span style={{ fontSize: '20px' }}>📜</span>
            <span>Campaign History</span>
          </div>

          <div 
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span style={{ fontSize: '20px' }}>⚙️</span>
            <span>Settings</span>
          </div>
        </nav>

        {isSidebarExpanded && (
          <div style={{ marginTop: 'auto', padding: '20px', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--accent-primary)', fontWeight: '600' }}>Cloud Status</p>
            <p style={{ margin: '4px 0 0 0', fontSize: '14px', color: 'white' }}>AWS Serverless: Online</p>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className={`main-container ${!isSidebarExpanded ? 'sidebar-collapsed' : ''}`}>
        {/* Dynamic header could go here if needed per section */}
        
        {activeTab === 'dashboard' && (
          <div className="fade-in">
             <header className="top-header">
                <div>
                  <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: '800' }}>System Dashboard</h1>
                  <p style={{ margin: '5px 0 0 0', color: 'var(--text-secondary)' }}>Real-time overview of your email infrastructure</p>
                </div>
             </header>
              <CommandCenter 
                viewMode="dashboard" 
                emailSubject={emailSubject} 
                setEmailSubject={setEmailSubject}
                emailMessage={emailMessage}
                setEmailMessage={setEmailMessage}
                campaigns={campaigns}
              />
          </div>
        )}

        {activeTab === 'composer' && (
          <div className="fade-in">
             <header className="top-header">
                <div>
                  <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: '800' }}>Email Composer</h1>
                  <p style={{ margin: '5px 0 0 0', color: 'var(--text-secondary)' }}>Design and dispatch professional campaigns</p>
                </div>
             </header>
              <CommandCenter 
                viewMode="composer" 
                emailSubject={emailSubject} 
                setEmailSubject={setEmailSubject}
                emailMessage={emailMessage}
                setEmailMessage={setEmailMessage}
              />
          </div>
        )}

        {activeTab === 'history' && (
          <div className="fade-in">
             <header className="top-header">
                <div>
                  <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: '800' }}>Campaign History</h1>
                  <p style={{ margin: '5px 0 0 0', color: 'var(--text-secondary)' }}>Review and analyze past distribution performance</p>
                </div>
             </header>
              <CampaignHistory onReuse={handleReuse} campaigns={campaigns} fetchHistory={fetchHistory} />
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="fade-in" style={{ textAlign: 'center', marginTop: '100px' }}>
            <div className="glass-card" style={{ padding: '60px', maxWidth: '500px', margin: 'auto' }}>
              <span style={{ fontSize: '64px' }}>⚙️</span>
              <h2 style={{ marginTop: '20px' }}>System Settings</h2>
              <p style={{ color: 'var(--text-secondary)' }}>Configuration options for AWS SES and Lambda gateways will appear here.</p>
              <button className="btn-secondary" style={{ marginTop: '20px' }} onClick={() => setActiveTab('dashboard')}>Back to Dashboard</button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
