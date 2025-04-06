const { useState, useEffect } = React;
const { createRoot } = ReactDOM;

// Initialize WebsimSocket for database operations
const room = new WebsimSocket();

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
  const [publicKeyPEM, setPublicKeyPEM] = useState('');

  const messages = React.useSyncExternalStore(
    room.collection('signed_message').subscribe,
    room.collection('signed_message').getList
  );

  // Load public key from file
  useEffect(() => {
    fetch('/public_key.pem')
      .then(response => response.text())
      .then(data => {
        setPublicKeyPEM(data);
      })
      .catch(error => console.error('Error loading public key:', error));
  }, []);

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

  const generateKeyPairWithPin = () => {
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
      const keyResult = generateKeyPair();
      if (!keyResult) {
        setPinError('Failed to generate keys. Please try again.');
        setKeyGenerating(false);
        return;
      }
      
      const { publicKeyPEM, privateKeyPEM } = keyResult;
      
      const encryptedPrivateKey = encryptWithPin(privateKeyPEM, pin);
      
      localStorage.setItem('userPublicKey', publicKeyPEM);
      localStorage.setItem('userPrivateKey', encryptedPrivateKey);
      
      setUserPublicKey(publicKeyPEM);
      setPrivateKey(privateKeyPEM);
      setHasStoredKeys(true);
      setShowPinInput(false);
      setKeyGenerating(false);
    } catch (error) {
      console.error('Error generating key pair:', error);
      setPinError('Failed to generate keys. Please try again.');
      setKeyGenerating(false);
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
        // Verify the key is valid before setting it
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
    // Don't clear userPublicKey - we keep that available
  };

  const handleFileUploadWrapper = (event) => {
    const file = event.target.files[0];
    handleFileUpload(file, setFileError, setSelectedFile, setPrivateKey);
  };

  const handleFileUpload = (file, setFileError, setSelectedFile, setPrivateKey) => {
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

  const handleSign = async () => {
    if (!message.trim()) {
      setError('Message is required');
      return;
    }

    if (isCreator && !privateKey.trim()) {
      setError('Private key is required for owner posts');
      return;
    }

    if (!isCreator && !userPublicKey.trim()) {
      setError('Public key is required for community posts');
      return;
    }
    
    if (!isCreator && !privateKey.trim()) {
      setError('Private key is required to sign posts');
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
      setActiveTab('posts');
      
      // Don't clear privateKey or userPublicKey here
      // Only clear file selection state
      setSelectedFile(null);
      setSelectedPublicKeyFile(null);
      
    } catch (error) {
      console.error('Signing error:', error);
      setError(`Error signing message: ${error.message}`);
    }
  };

  const verifiedMessages = messages.filter(msg => {
    if (!msg.publicKey) {
      return window.verifySignature(msg.message, msg.signature, publicKeyPEM);
    }
    return window.verifySignature(msg.message, msg.signature, msg.publicKey);
  });
  
  const unverifiedMessages = messages.filter(msg => {
    if (!msg.publicKey) {
      return !window.verifySignature(msg.message, msg.signature, publicKeyPEM);
    }
    return !window.verifySignature(msg.message, msg.signature, msg.publicKey);
  });

  const ownerVerifiedMessages = verifiedMessages.filter(msg => !msg.publicKey);
  const userVerifiedMessages = verifiedMessages.filter(msg => msg.publicKey);

  const generateKeyPair = () => {
    try {
      const keyPair = KEYUTIL.generateKeypair("RSA", 2048);
      
      const publicKeyPEM = KEYUTIL.getPEM(keyPair.pubKeyObj);
      const privateKeyPEM = KEYUTIL.getPEM(keyPair.prvKeyObj, "PKCS8PRV");
      
      return { publicKeyPEM, privateKeyPEM };
    } catch (error) {
      console.error('Error generating key pair:', error);
      return null;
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

  const PinInput = (props) => {
    return (
      <div className="form-container">
        <h2>{props.hasStoredKeys ? 'Enter your PIN' : 'Create a PIN'}</h2>
        
        <div>
          <label htmlFor="pin">PIN:</label>
          <input
            type="password"
            id="pin"
            value={props.pin}
            onChange={(e) => props.setPin(e.target.value)}
            placeholder="Enter your PIN"
            className="pin-input"
          />
        </div>
        
        {!props.hasStoredKeys && (
          <div>
            <label htmlFor="confirmPin">Confirm PIN:</label>
            <input
              type="password"
              id="confirmPin"
              value={props.confirmPin}
              onChange={(e) => props.setConfirmPin(e.target.value)}
              placeholder="Confirm your PIN"
              className="pin-input"
            />
          </div>
        )}
        
        {props.pinError && <div className="pin-error">{props.pinError}</div>}
        
        {props.hasStoredKeys ? (
          <div>
            <button onClick={props.unlockPrivateKey} disabled={props.keyGenerating}>
              Unlock
            </button>
            <button onClick={() => props.setShowPinInput(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <div>
            <button onClick={props.generateKeyPair} disabled={props.keyGenerating}>
              {props.keyGenerating ? 'Generating...' : 'Generate New Keys'}
            </button>
            <button onClick={() => props.setShowPinInput(false)}>
              Cancel
            </button>
          </div>
        )}
      </div>
    );
  };

  const PostsTab = (props) => {
    return (
      <div className="message-list">
        <h2>Verified Posts</h2>
        {props.ownerVerifiedMessages.length === 0 ? (
          <p>No verified posts yet.</p>
        ) : (
          [...props.ownerVerifiedMessages].reverse().map(msg => (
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
    );
  };

  const CommunityTab = (props) => {
    return (
      <div className="message-list">
        <h2>Community Posts</h2>
        
        {props.userVerifiedMessages.length > 0 && (
          <>
            <h3>User Verified Posts</h3>
            {[...props.userVerifiedMessages].reverse().map(msg => (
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
        {props.unverifiedMessages.length === 0 ? (
          <p>No unverified posts.</p>
        ) : (
          [...props.unverifiedMessages].reverse().map(msg => (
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
    );
  };

  const SignFormOwner = (props) => {
    return (
      <div className="form-container">
        <h2>Sign a New Post</h2>
        
        <div>
          <label htmlFor="privateKeyFile">Your Private Key (PEM format):</label>
          <div className="file-upload">
            <input 
              type="file" 
              id="privateKeyFile"
              accept=".pem" 
              onChange={props.handleFileUpload} 
            />
            {props.fileError && <div className="file-error">{props.fileError}</div>}
            {props.selectedFile && <div className="file-selected">File selected: {props.selectedFile}</div>}
          </div>
        </div>
        
        <div>
          <label htmlFor="message">Message:</label>
          <textarea 
            id="message"
            value={props.message}
            onChange={(e) => props.setMessage(e.target.value)}
            placeholder="Enter your message here"
          />
        </div>
        
        {props.error && <div style={{ color: 'red', marginBottom: '10px' }}>{props.error}</div>}
        
        <button onClick={props.handleSign}>Sign and Post</button>
      </div>
    );
  };

  const SignFormUser = (props) => {
    return (
      <div className="form-container">
        <h2>Sign a New Community Post</h2>
        
        {!props.hasStoredKeys && !props.showPinInput && (
          <div className="key-generation-prompt">
            <p>You need a cryptographic key pair to sign posts.</p>
            <button onClick={() => props.setShowPinInput(true)}>
              Generate Keys
            </button>
          </div>
        )}
        
        {props.hasStoredKeys && props.privateKey === '' && !props.showPinInput && (
          <div className="key-generation-prompt">
            <p>You need to unlock your private key with your PIN.</p>
            <button onClick={() => props.setShowPinInput(true)}>
              Unlock Keys
            </button>
          </div>
        )}
        
        {(props.privateKey !== '' || (!props.hasStoredKeys && props.selectedFile)) && (
          <>
            {!props.hasStoredKeys && (
              <>
                <div>
                  <label htmlFor="privateKeyFile">Your Private Key (PEM format):</label>
                  <div className="file-upload">
                    <input 
                      type="file" 
                      id="privateKeyFile"
                      accept=".pem" 
                      onChange={props.handleFileUpload} 
                    />
                    {props.fileError && <div className="file-error">{props.fileError}</div>}
                    {props.selectedFile && <div className="file-selected">File selected: {props.selectedFile}</div>}
                  </div>
                </div>
                
                <div>
                  <label htmlFor="publicKeyFile">Your Public Key (PEM format):</label>
                  <div className="file-upload">
                    <input 
                      type="file" 
                      id="publicKeyFile"
                      accept=".pem" 
                      onChange={props.handlePublicKeyUpload} 
                    />
                    {props.publicKeyError && <div className="file-error">{props.publicKeyError}</div>}
                    {props.selectedPublicKeyFile && <div className="file-selected">File selected: {props.selectedPublicKeyFile}</div>}
                  </div>
                </div>
              </>
            )}
            
            <div>
              <label htmlFor="message">Message:</label>
              <textarea 
                id="message"
                value={props.message}
                onChange={(e) => props.setMessage(e.target.value)}
                placeholder="Enter your message here"
              />
            </div>
            
            {props.error && <div style={{ color: 'red', marginBottom: '10px' }}>{props.error}</div>}
            
            <button onClick={props.handleSign}>Sign and Post</button>
          </>
        )}
      </div>
    );
  };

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
        {!isCreator && hasStoredKeys && !showPinInput && privateKey === '' && (
          <button onClick={() => setShowPinInput(true)}>
            Unlock Your Keys
          </button>
        )}
        {!isCreator && hasStoredKeys && privateKey !== '' && (
          <button onClick={logoutKeys}>
            Lock Keys
          </button>
        )}
      </div>
      
      {!isCreator && showPinInput && (
        <PinInput 
          hasStoredKeys={hasStoredKeys}
          pin={pin}
          setPin={setPin}
          confirmPin={confirmPin}
          setConfirmPin={setConfirmPin}
          pinError={pinError}
          keyGenerating={keyGenerating}
          unlockPrivateKey={unlockPrivateKey}
          generateKeyPair={generateKeyPairWithPin}
          setShowPinInput={setShowPinInput}
        />
      )}
      
      {activeTab === 'posts' && (
        <PostsTab ownerVerifiedMessages={ownerVerifiedMessages} />
      )}
      
      {activeTab === 'community' && (
        <CommunityTab 
          userVerifiedMessages={userVerifiedMessages} 
          unverifiedMessages={unverifiedMessages}
        />
      )}
      
      {isCreator && activeTab === 'sign' && (
        <SignFormOwner 
          handleFileUpload={handleFileUploadWrapper}
          fileError={fileError}
          selectedFile={selectedFile}
          message={message}
          setMessage={setMessage}
          error={error}
          handleSign={handleSign}
        />
      )}
      
      {!isCreator && activeTab === 'sign' && (
        <SignFormUser 
          hasStoredKeys={hasStoredKeys}
          showPinInput={showPinInput}
          privateKey={privateKey}
          setShowPinInput={setShowPinInput}
          handleFileUpload={handleFileUploadWrapper}
          fileError={fileError}
          selectedFile={selectedFile}
          handlePublicKeyUpload={handlePublicKeyUpload}
          publicKeyError={publicKeyError}
          selectedPublicKeyFile={selectedPublicKeyFile}
          message={message}
          setMessage={setMessage}
          error={error}
          handleSign={handleSign}
        />
      )}
    </div>
  );
}

const root = createRoot(document.getElementById('app'));
root.render(<App />);