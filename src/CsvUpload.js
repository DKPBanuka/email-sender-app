import React, { useState } from 'react';

const CsvUpload = () => {
    const [file, setFile] = useState(null);
    const [status, setStatus] = useState('');

    const handleFileChange = (e) => {
        setFile(e.target.files[0]);
    };

    const handleUpload = async (e) => {
        e.preventDefault();
        if (!file) {
            setStatus('Please select a CSV file.');
            return;
        }

        try {
            // 1. Request Presigned URL from API
            setStatus('Getting upload URL...');
            const API_URL = 'https://yc6rxelyh2.execute-api.ap-southeast-2.amazonaws.com/get-upload-url'; 
            
            const response = await fetch(API_URL, { method: 'GET' });
            const data = await response.json();
            
            if (!response.ok) throw new Error('Could not get upload URL.');
            
            const { uploadURL } = data;

            // 2. Use the URL to upload directly to S3
            setStatus('Uploading to S3...');
            const uploadResponse = await fetch(uploadURL, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'text/csv',
                },
                body: file,
            });

            if (uploadResponse.ok) {
                setStatus('✅ Success! CSV uploaded. System will start sending emails.');
                setFile(null); // Clear file input
            } else {
                setStatus('❌ S3 Upload failed.');
            }

        } catch (error) {
            console.error('Error:', error);
            setStatus('❌ Error: Connection error.');
        }
    };

    return (
        <div style={{ padding: '30px', border: '1px solid #ccc', borderRadius: '10px', maxWidth: '400px', margin: '20px auto' }}>
            <h2 style={{ color: '#2563eb' }}>Bulk Email Sender (CSV)</h2>
            <form onSubmit={handleUpload}>
                <div style={{ marginBottom: '15px' }}>
                    <input
                        type="file"
                        accept=".csv"
                        onChange={handleFileChange}
                        style={{ width: '100%', padding: '10px', marginTop: '5px' }}
                    />
                </div>
                <button type="submit" style={{ background: '#1e3a8a', color: 'white', padding: '10px 20px', border: 'none', borderRadius: '5px', cursor: 'pointer', width: '100%' }}>
                    Upload & Start Sending
                </button>
            </form>
            {status && <p style={{ marginTop: '20px', fontWeight: 'bold' }}>{status}</p>}
        </div>
    );
};

export default CsvUpload;
