const { useState, useEffect } = React;
const { createRoot } = ReactDOM;

// Initialize WebsimSocket for database operations
const room = new WebsimSocket();

// Fetch the public key from the pem file
let publicKeyPEM = '';
fetch('/public_key.pem')
  .then(response => response.text())
  .then(data => {
    publicKeyPEM = data;
  })
  .catch(error => console.error('Error loading public key:', error));

function App() {
  const [privateKey, setPrivateKey] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  const messages = React.useSyncExternalStore(
    room.collection('signed_message').subscribe,
    room.collection('signed_message').getList
  );

  const verifySignature = (message, signature, publicKeyPEM) => {
    try {
      const sig = new KJUR.crypto.Signature({ alg: 'SHA256withRSA' });
      sig.init(publicKeyPEM);
      sig.updateString(message);
      return sig.verify(signature);
    } catch (error) {
      console.error('Verification error:', error);
      return false;
    }
  };

  const handleSign = async () => {
    if (!privateKey.trim() || !message.trim()) {
      setError('Private key and message are required');
      return;
    }

    try {
      setError('');
      
      // Create signature using private key
      const sig = new KJUR.crypto.Signature({ alg: 'SHA256withRSA' });
      
      try {
        sig.init(privateKey);
      } catch (error) {
        setError('Invalid private key format');
        return;
      }
      
      sig.updateString(message);
      const signature = sig.sign();
      
      // Store message and signature in database
      await room.collection('signed_message').create({
        message: message,
        signature: signature
      });
      
      // Clear form
      setMessage('');
      setPrivateKey('');
      
    } catch (error) {
      console.error('Signing error:', error);
      setError(`Error signing message: ${error.message}`);
    }
  };

  const handleFileUpload = (event) => {
    setFileError('');
    const file = event.target.files[0];
    
    if (!file) {
      setSelectedFile(null);
      setPrivateKey('');
      return;
    }
    
    if (!file.name.endsWith('.pem')) {
      setFileError('Please upload a .pem file');
      setSelectedFile(null);
      setPrivateKey('');
      return;
    }
    
    setSelectedFile(file.name);
    
    const reader = new FileReader();
    reader.onload = (e) => {
      setPrivateKey(e.target.result);
    };
    reader.onerror = () => {
      setFileError('Error reading file');
      setSelectedFile(null);
    };
    reader.readAsText(file);
  };

  return (
    <div className="container">
      <h1>Digital Signature Verifier</h1>
      
      <div className="form-container">
        <h2>Sign a Message</h2>
        
        <div>
          <label htmlFor="privateKeyFile">Your Private Key (PEM format):</label>
          <div className="file-upload">
            <input 
              type="file" 
              id="privateKeyFile"
              accept=".pem" 
              onChange={handleFileUpload} 
            />
            {fileError && <div className="file-error">{fileError}</div>}
            {selectedFile && <div className="file-selected">File selected: {selectedFile}</div>}
          </div>
        </div>
        
        <div>
          <label htmlFor="message">Message:</label>
          <textarea 
            id="message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Enter your message here"
          />
        </div>
        
        {error && <div style={{ color: 'red', marginBottom: '10px' }}>{error}</div>}
        
        <button onClick={handleSign}>Sign and Post</button>
      </div>
      
      <div className="message-list">
        <h2>Messages</h2>
        {messages.length === 0 ? (
          <p>No messages yet. Be the first to post!</p>
        ) : (
          [...messages].reverse().map(msg => {
            const isVerified = verifySignature(msg.message, msg.signature, publicKeyPEM);
            
            return (
              <div 
                key={msg.id} 
                className={`message-card ${isVerified ? 'verified' : ''}`}
              >
                <div className="message-header">
                  <img 
                    src={`https://images.websim.ai/avatar/${msg.username}`} 
                    alt={msg.username} 
                    className="user-avatar" 
                  />
                  <span className="username">{msg.username}</span>
                  <span className="timestamp">
                    {new Date(msg.created_at).toLocaleString()}
                  </span>
                  {isVerified && <span className="verified-badge">✓ Verified</span>}
                </div>
                <div className="message-content">
                  {msg.message}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

const root = createRoot(document.getElementById('app'));
root.render(<App />);