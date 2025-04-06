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
  const [isCreator, setIsCreator] = useState(false);
  const [creatorUsername, setCreatorUsername] = useState('');
  const [activeTab, setActiveTab] = useState('posts'); // 'posts', 'community', 'sign'

  const messages = React.useSyncExternalStore(
    room.collection('signed_message').subscribe,
    room.collection('signed_message').getList
  );

  useEffect(() => {
    async function checkIfCreator() {
      try {
        const creator = await window.websim.getCreatedBy();
        const currentUser = await window.websim.getUser();
        
        setCreatorUsername(creator.username);
        
        if (currentUser && creator && currentUser.username === creator.username) {
          setIsCreator(true);
        }
      } catch (error) {
        console.error('Error checking creator status:', error);
      }
    }
    
    checkIfCreator();
  }, []);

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
      setActiveTab('posts');
      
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

  // Separate verified and unverified messages
  const verifiedMessages = messages.filter(msg => 
    verifySignature(msg.message, msg.signature, publicKeyPEM)
  );
  
  const unverifiedMessages = messages.filter(msg => 
    !verifySignature(msg.message, msg.signature, publicKeyPEM)
  );

  return (
    <div className="container">
      <header className="profile-header">
        <img 
          src={`https://images.websim.ai/avatar/${creatorUsername}`} 
          alt={creatorUsername} 
          className="profile-avatar" 
        />
        <h1>{creatorUsername}'s Profile</h1>
      </header>
      
      {isCreator && (
        <div className="admin-tabs">
          <button 
            className={activeTab === 'posts' ? 'active' : ''} 
            onClick={() => setActiveTab('posts')}
          >
            Posts
          </button>
          <button 
            className={activeTab === 'community' ? 'active' : ''} 
            onClick={() => setActiveTab('community')}
          >
            Community ({unverifiedMessages.length})
          </button>
          <button 
            className={activeTab === 'sign' ? 'active' : ''} 
            onClick={() => setActiveTab('sign')}
          >
            Sign New Post
          </button>
        </div>
      )}
      
      {!isCreator && (
        <div className="admin-tabs">
          <button 
            className={activeTab === 'posts' ? 'active' : ''} 
            onClick={() => setActiveTab('posts')}
          >
            Posts
          </button>
          <button 
            className={activeTab === 'community' ? 'active' : ''} 
            onClick={() => setActiveTab('community')}
          >
            Community ({unverifiedMessages.length})
          </button>
        </div>
      )}
      
      {isCreator && activeTab === 'sign' && (
        <div className="form-container">
          <h2>Sign a New Post</h2>
          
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
      )}
      
      {activeTab === 'posts' && (
        <div className="message-list">
          <h2>Verified Posts</h2>
          {verifiedMessages.length === 0 ? (
            <p>No verified posts yet.</p>
          ) : (
            [...verifiedMessages].reverse().map(msg => (
              <div key={msg.id} className="message-card verified">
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
                  <span className="verified-badge">✓ Verified</span>
                </div>
                <div className="message-content">
                  {msg.message}
                </div>
              </div>
            ))
          )}
        </div>
      )}
      
      {isCreator && activeTab === 'community' && (
        <div className="message-list trash-list">
          <h2>Unverified Posts</h2>
          {unverifiedMessages.length === 0 ? (
            <p>No unverified posts.</p>
          ) : (
            [...unverifiedMessages].reverse().map(msg => (
              <div key={msg.id} className="message-card unverified">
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
                  <span className="unverified-badge">⚠ Unverified</span>
                </div>
                <div className="message-content">
                  {msg.message}
                </div>
              </div>
            ))
          )}
        </div>
      )}
      
      {!isCreator && activeTab === 'community' && (
        <div className="message-list trash-list">
          <h2>Unverified Posts</h2>
          {unverifiedMessages.length === 0 ? (
            <p>No unverified posts.</p>
          ) : (
            [...unverifiedMessages].reverse().map(msg => (
              <div key={msg.id} className="message-card unverified">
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
                  <span className="unverified-badge">⚠ Unverified</span>
                </div>
                <div className="message-content">
                  {msg.message}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const root = createRoot(document.getElementById('app'));
root.render(<App />);