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
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [keyGenMode, setKeyGenMode] = useState(false);
  const [showPinPrompt, setShowPinPrompt] = useState(false);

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
          // Check if keys exist in localStorage for non-creators
          const encryptedPrivateKey = localStorage.getItem('encryptedPrivateKey');
          const publicKey = localStorage.getItem('publicKey');
          
          if (encryptedPrivateKey && publicKey) {
            setHasStoredKeys(true);
            setUserPublicKey(publicKey);
            setShowPinPrompt(true);
          }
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

  // Generate new RSA key pair
  const generateKeyPair = () => {
    try {
      // Generate 2048 bit RSA key pair
      const keyPair = KEYUTIL.generateKeypair("RSA", 2048);
      
      // Convert to PEM format
      const privateKeyPEM = KEYUTIL.getPEM(keyPair.prvKeyObj, "PKCS8PRV");
      const publicKeyPEM = KEYUTIL.getPEM(keyPair.pubKeyObj);
      
      return { privateKeyPEM, publicKeyPEM };
    } catch (error) {
      console.error('Key generation error:', error);
      return null;
    }
  };

  // Simple encryption using PIN
  const encryptWithPin = (text, pin) => {
    try {
      // This is a simple XOR encryption - not production quality
      // For demonstration purposes only
      let result = '';
      for (let i = 0; i < text.length; i++) {
        result += String.fromCharCode(text.charCodeAt(i) ^ pin.charCodeAt(i % pin.length));
      }
      return btoa(result); // Base64 encode
    } catch (error) {
      console.error('Encryption error:', error);
      return null;
    }
  };

  // Simple decryption using PIN
  const decryptWithPin = (encrypted, pin) => {
    try {
      const text = atob(encrypted); // Base64 decode
      let result = '';
      for (let i = 0; i < text.length; i++) {
        result += String.fromCharCode(text.charCodeAt(i) ^ pin.charCodeAt(i % pin.length));
      }
      return result;
    } catch (error) {
      console.error('Decryption error:', error);
      return null;
    }
  };

  const handleCreateKeys = () => {
    if (pin !== confirmPin) {
      setPinError('PINs do not match');
      return;
    }
    
    if (pin.length < 4) {
      setPinError('PIN must be at least 4 digits');
      return;
    }
    
    const keys = generateKeyPair();
    if (!keys) {
      setPinError('Failed to generate keys');
      return;
    }
    
    // Encrypt private key with PIN
    const encryptedPrivateKey = encryptWithPin(keys.privateKeyPEM, pin);
    
    // Store in localStorage
    localStorage.setItem('encryptedPrivateKey', encryptedPrivateKey);
    localStorage.setItem('publicKey', keys.publicKeyPEM);
    
    // Update state
    setUserPublicKey(keys.publicKeyPEM);
    setPrivateKey(keys.privateKeyPEM);
    setHasStoredKeys(true);
    setKeyGenMode(false);
    setPinError('');
    setPin('');
    setConfirmPin('');
  };

  const handleUnlockKeys = () => {
    const encryptedPrivateKey = localStorage.getItem('encryptedPrivateKey');
    if (!encryptedPrivateKey) {
      setPinError('No stored keys found');
      return;
    }
    
    try {
      const decryptedPrivateKey = decryptWithPin(encryptedPrivateKey, pin);
      
      // Verify the decrypted key is valid
      try {
        const sig = new KJUR.crypto.Signature({ alg: 'SHA256withRSA' });
        sig.init(decryptedPrivateKey);
        
        // If we got here, the key is valid
        setPrivateKey(decryptedPrivateKey);
        setShowPinPrompt(false);
        setPinError('');
        setPin('');
      } catch (e) {
        setPinError('Invalid PIN');
      }
    } catch (error) {
      setPinError('Failed to decrypt private key');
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
        signature: signature,
        publicKey: isCreator ? null : userPublicKey // Only store public key for non-creator users
      });
      
      // Clear form
      setMessage('');
      // Don't clear private key if using generated keys
      if (!hasStoredKeys) {
        setPrivateKey('');
      }
      // Don't clear user public key if using generated keys
      if (!hasStoredKeys) {
        setUserPublicKey('');
        setSelectedPublicKeyFile(null);
      }
      setSelectedFile(null);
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

  // Separate verified and unverified messages
  const verifiedMessages = messages.filter(msg => {
    // For creator's messages, use the site's public key
    if (!msg.publicKey) {
      return verifySignature(msg.message, msg.signature, publicKeyPEM);
    }
    // For community messages, use their own provided public key
    return verifySignature(msg.message, msg.signature, msg.publicKey);
  });
  
  const unverifiedMessages = messages.filter(msg => {
    if (!msg.publicKey) {
      return !verifySignature(msg.message, msg.signature, publicKeyPEM);
    }
    return !verifySignature(msg.message, msg.signature, msg.publicKey);
  });

  // Separate owner messages and user verified messages
  const ownerVerifiedMessages = verifiedMessages.filter(msg => !msg.publicKey);
  const userVerifiedMessages = verifiedMessages.filter(msg => msg.publicKey);

  // UI elements for key generation and PIN entry
  const KeyGenerationUI = () => (
    <div className="key-generation">
      <h3>Create Your Keys</h3>
      <p>Generate a public/private key pair protected by a PIN.</p>
      
      <div className="pin-input">
        <label>
          Create PIN (min 4 digits):
          <input 
            type="password" 
            value={pin} 
            onChange={(e) => setPin(e.target.value)} 
            placeholder="Enter PIN" 
          />
        </label>
      </div>
      
      <div className="pin-input">
        <label>
          Confirm PIN:
          <input 
            type="password" 
            value={confirmPin} 
            onChange={(e) => setConfirmPin(e.target.value)} 
            placeholder="Confirm PIN" 
          />
        </label>
      </div>
      
      {pinError && <div className="pin-error">{pinError}</div>}
      
      <div className="key-gen-buttons">
        <button onClick={handleCreateKeys}>Generate Keys</button>
        <button onClick={() => setKeyGenMode(false)}>Cancel</button>
      </div>
    </div>
  );

  const PinPromptUI = () => (
    <div className="pin-prompt">
      <h3>Enter Your PIN</h3>
      <p>Enter your PIN to unlock your private key for signing messages.</p>
      
      <div className="pin-input">
        <label>
          PIN:
          <input 
            type="password" 
            value={pin} 
            onChange={(e) => setPin(e.target.value)} 
            placeholder="Enter PIN" 
          />
        </label>
      </div>
      
      {pinError && <div className="pin-error">{pinError}</div>}
      
      <div className="pin-buttons">
        <button onClick={handleUnlockKeys}>Unlock</button>
        <button onClick={() => setShowPinPrompt(false)}>Cancel</button>
      </div>
    </div>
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
          <button 
            className={activeTab === 'sign' ? 'active' : ''} 
            onClick={() => setActiveTab('sign')}
          >
            Sign New Post
          </button>
        </div>
      )}
      
      {/* Show PIN prompt if needed */}
      {!isCreator && showPinPrompt && (
        <div className="overlay">
          <PinPromptUI />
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
          
          {keyGenMode ? (
            <KeyGenerationUI />
          ) : showPinPrompt ? (
            <p>Please enter your PIN in the prompt above.</p>
          ) : (
            <>
              {!hasStoredKeys ? (
                <div className="key-options">
                  <p>You need a public/private key pair to sign posts:</p>
                  <button onClick={() => setKeyGenMode(true)} className="generate-keys-btn">
                    Generate Key Pair
                  </button>
                  <p>- OR -</p>
                  <p>Use your existing key files:</p>
                </div>
              ) : (
                <div className="using-stored-keys">
                  <p>Using your stored keys. Your private key is PIN-protected.</p>
                </div>
              )}
              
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