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
  const [userPublicKey, setUserPublicKey] = useState('');
  const [selectedPublicKeyFile, setSelectedPublicKeyFile] = useState(null);
  const [publicKeyError, setPublicKeyError] = useState('');
  const [hasStoredKeys, setHasStoredKeys] = useState(false);
  const [showPinInput, setShowPinInput] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [keyGenerating, setKeyGenerating] = useState(false);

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
        } else {
          const encryptedPrivateKey = localStorage.getItem('userPrivateKey');
          const storedPublicKey = localStorage.getItem('userPublicKey');
          if (encryptedPrivateKey && storedPublicKey) {
            setHasStoredKeys(true);
            setUserPublicKey(storedPublicKey);
          }
        }
      } catch (error) {
        console.error('Error checking creator status:', error);
      }
    }
    
    checkIfCreator();
  }, []);

  const generateKeyPair = () => {
    if (!pin || pin.length < 4) {
      setPinError('PIN must be at least 4 characters');
      return;
    }

    if (pin !== confirmPin) {
      setPinError('PINs do not match');
      return;
    }

    setPinError('');
    setKeyGenerating(true);

    try {
      const keyPair = KEYUTIL.generateKeypair("RSA", 2048);
      
      const publicKeyPEM = KEYUTIL.getPEM(keyPair.pubKeyObj);
      const privateKeyPEM = KEYUTIL.getPEM(keyPair.prvKeyObj, "PKCS8PRV");
      
      const encryptedPrivateKey = encryptWithPin(privateKeyPEM, pin);
      
      localStorage.setItem('userPublicKey', publicKeyPEM);
      localStorage.setItem('userPrivateKey', encryptedPrivateKey);
      
      setUserPublicKey(publicKeyPEM);
      setHasStoredKeys(true);
      setShowPinInput(false);
      setKeyGenerating(false);
    } catch (error) {
      console.error('Error generating key pair:', error);
      setPinError('Failed to generate keys. Please try again.');
      setKeyGenerating(false);
    }
  };

  const encryptWithPin = (data, pin) => {
    const pinHash = Array.from(pin).reduce((acc, char) => acc + char.charCodeAt(0), 0);
    
    let encrypted = '';
    for (let i = 0; i < data.length; i++) {
      const charCode = data.charCodeAt(i) ^ (pinHash % 256);
      encrypted += String.fromCharCode(charCode);
    }
    
    return btoa(encrypted);
  };

  const decryptWithPin = (encrypted, pin) => {
    const pinHash = Array.from(pin).reduce((acc, char) => acc + char.charCodeAt(0), 0);
    
    try {
      const data = atob(encrypted);
      
      let decrypted = '';
      for (let i = 0; i < data.length; i++) {
        const charCode = data.charCodeAt(i) ^ (pinHash % 256);
        decrypted += String.fromCharCode(charCode);
      }
      
      return decrypted;
    } catch (error) {
      console.error('Decryption error:', error);
      return null;
    }
  };

  const unlockPrivateKey = () => {
    if (!pin || pin.length < 4) {
      setPinError('Please enter your PIN');
      return;
    }
    
    setPinError('');
    
    try {
      const encryptedPrivateKey = localStorage.getItem('userPrivateKey');
      const decryptedKey = decryptWithPin(encryptedPrivateKey, pin);
      
      try {
        const sig = new KJUR.crypto.Signature({ alg: 'SHA256withRSA' });
        sig.init(decryptedKey);
        
        setPrivateKey(decryptedKey);
        setShowPinInput(false);
        setPin('');
      } catch (error) {
        setPinError('Incorrect PIN');
      }
    } catch (error) {
      console.error('Error unlocking private key:', error);
      setPinError('Failed to unlock private key');
    }
  };

  const logoutKeys = () => {
    setPrivateKey('');
    setShowPinInput(false);
  };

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

    if (!isCreator && !userPublicKey.trim()) {
      setError('Public key is required for community posts');
      return;
    }

    try {
      setError('');
      
      const sig = new KJUR.crypto.Signature({ alg: 'SHA256withRSA' });
      
      try {
        sig.init(privateKey);
      } catch (error) {
        setError('Invalid private key format');
        return;
      }
      
      sig.updateString(message);
      const signature = sig.sign();
      
      await room.collection('signed_message').create({
        message: message,
        signature: signature,
        publicKey: isCreator ? null : userPublicKey
      });
      
      setMessage('');
      setPrivateKey('');
      setUserPublicKey('');
      setSelectedFile(null);
      setSelectedPublicKeyFile(null);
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

  const handlePublicKeyUpload = (event) => {
    setPublicKeyError('');
    const file = event.target.files[0];
    
    if (!file) {
      setSelectedPublicKeyFile(null);
      setUserPublicKey('');
      return;
    }
    
    if (!file.name.endsWith('.pem')) {
      setPublicKeyError('Please upload a .pem file');
      setSelectedPublicKeyFile(null);
      setUserPublicKey('');
      return;
    }
    
    setSelectedPublicKeyFile(file.name);
    
    const reader = new FileReader();
    reader.onload = (e) => {
      setUserPublicKey(e.target.result);
    };
    reader.onerror = () => {
      setPublicKeyError('Error reading file');
      setSelectedPublicKeyFile(null);
    };
    reader.readAsText(file);
  };

  const verifiedMessages = messages.filter(msg => {
    if (!msg.publicKey) {
      return verifySignature(msg.message, msg.signature, publicKeyPEM);
    }
    return verifySignature(msg.message, msg.signature, msg.publicKey);
  });
  
  const unverifiedMessages = messages.filter(msg => {
    if (!msg.publicKey) {
      return !verifySignature(msg.message, msg.signature, publicKeyPEM);
    }
    return !verifySignature(msg.message, msg.signature, msg.publicKey);
  });

  const ownerVerifiedMessages = verifiedMessages.filter(msg => !msg.publicKey);
  const userVerifiedMessages = verifiedMessages.filter(msg => msg.publicKey);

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
          <button 
            className={activeTab === 'sign' ? 'active' : ''} 
            onClick={() => setActiveTab('sign')}
          >
            Sign New Post
          </button>
          {hasStoredKeys && !showPinInput && privateKey === '' && (
            <button onClick={() => setShowPinInput(true)}>
              Unlock Your Keys
            </button>
          )}
          {hasStoredKeys && privateKey !== '' && (
            <button onClick={logoutKeys}>
              Lock Keys
            </button>
          )}
        </div>
      )}
      
      {!isCreator && showPinInput && (
        <div className="form-container">
          <h2>{hasStoredKeys ? 'Enter your PIN' : 'Create a PIN'}</h2>
          
          <div>
            <label htmlFor="pin">PIN:</label>
            <input
              type="password"
              id="pin"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter your PIN"
              className="pin-input"
            />
          </div>
          
          {!hasStoredKeys && (
            <div>
              <label htmlFor="confirmPin">Confirm PIN:</label>
              <input
                type="password"
                id="confirmPin"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Confirm your PIN"
                className="pin-input"
              />
            </div>
          )}
          
          {pinError && <div className="pin-error">{pinError}</div>}
          
          {hasStoredKeys ? (
            <div>
              <button onClick={unlockPrivateKey} disabled={keyGenerating}>
                Unlock
              </button>
              <button onClick={() => setShowPinInput(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <div>
              <button onClick={generateKeyPair} disabled={keyGenerating}>
                {keyGenerating ? 'Generating...' : 'Generate New Keys'}
              </button>
              <button onClick={() => setShowPinInput(false)}>
                Cancel
              </button>
            </div>
          )}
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
          {ownerVerifiedMessages.length === 0 ? (
            <p>No verified posts yet.</p>
          ) : (
            [...ownerVerifiedMessages].reverse().map(msg => (
              <div key={msg.id} className={`message-card verified`}>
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
                  <span className="verified-badge">
                    ✓ Owner Verified
                  </span>
                </div>
                <div className="message-content">
                  {msg.message}
                </div>
              </div>
            ))
          )}
        </div>
      )}
      
      {(isCreator || !isCreator) && activeTab === 'community' && (
        <div className="message-list">
          <h2>Community Posts</h2>
          
          {userVerifiedMessages.length > 0 && (
            <>
              <h3>User Verified Posts</h3>
              {[...userVerifiedMessages].reverse().map(msg => (
                <div key={msg.id} className="message-card user-verified">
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
                    <span className="verified-badge">✓ User Verified</span>
                  </div>
                  <div className="message-content">
                    {msg.message}
                  </div>
                </div>
              ))}
            </>
          )}
          
          <h3>Unverified Posts</h3>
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
      
      {!isCreator && activeTab === 'sign' && (
        <div className="form-container">
          <h2>Sign a New Community Post</h2>
          
          {!hasStoredKeys && !showPinInput && (
            <div className="key-generation-prompt">
              <p>You need a cryptographic key pair to sign posts.</p>
              <button onClick={() => setShowPinInput(true)}>
                Generate Keys
              </button>
            </div>
          )}
          
          {hasStoredKeys && privateKey === '' && !showPinInput && (
            <div className="key-generation-prompt">
              <p>You need to unlock your private key with your PIN.</p>
              <button onClick={() => setShowPinInput(true)}>
                Unlock Keys
              </button>
            </div>
          )}
          
          {(privateKey !== '' || (!hasStoredKeys && selectedFile)) && (
            <>
              {!hasStoredKeys && (
                <>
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
                    <label htmlFor="publicKeyFile">Your Public Key (PEM format):</label>
                    <div className="file-upload">
                      <input 
                        type="file" 
                        id="publicKeyFile"
                        accept=".pem" 
                        onChange={handlePublicKeyUpload} 
                      />
                      {publicKeyError && <div className="file-error">{publicKeyError}</div>}
                      {selectedPublicKeyFile && <div className="file-selected">File selected: {selectedPublicKeyFile}</div>}
                    </div>
                  </div>
                </>
              )}
              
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
            </>
          )}
        </div>
      )}
    </div>
  );
}

const root = createRoot(document.getElementById('app'));
root.render(<App />);