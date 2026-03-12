import React, { useState } from 'react';

const EmailForm = () => {
    // 1. දත්ත රඳවා ගැනීමට State සැකසීම
    const [email, setEmail] = useState('');
    const [status, setStatus] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        setStatus('Sending...');

        // 2. Put your API Gateway Invoke URL here
        const API_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com/send-email'; 

        try {
            const response = await fetch(API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ email: email }), 
            });

            if (response.ok) {
                setStatus('✅ Success! Email added to queue (SQS).');
                setEmail(''); // Clear input
            } else {
                setStatus('❌ Failed. Please check the API.');
            }
        } catch (error) {
            console.error('Error:', error);
            setStatus('❌ Error: Could not connect to API.');
        }
    };

    return (
        <div style={{ padding: '30px', border: '1px solid #ccc', borderRadius: '10px', maxWidth: '400px', margin: 'auto' }}>
            <h2 style={{ color: '#1e3a8a' }}>Cloud Email Dispatcher</h2>
            <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: '15px' }}>
                    <label>Recipient Email:</label>
                    <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="example@mail.com"
                        required
                        style={{ width: '100%', padding: '10px', marginTop: '5px' }}
                    />
                </div>
                <button type="submit" style={{ background: '#2563eb', color: 'white', padding: '10px 20px', border: 'none', borderRadius: '5px', cursor: 'pointer' }}>
                    Send Single Email
                </button>
            </form>
            {status && <p style={{ marginTop: '20px', fontWeight: 'bold' }}>{status}</p>}
        </div>
    );
};

export default EmailForm;
