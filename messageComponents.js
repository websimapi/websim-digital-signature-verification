const { useState } = React;

// Message display components
const MessageCard = ({ message, type }) => {
  const getBadgeText = () => {
    if (type === 'owner') return '✓ Owner Verified';
    if (type === 'user') return '✓ User Verified';
    return '⚠ Unverified';
  };

  const getCardClass = () => {
    if (type === 'owner') return 'message-card verified';
    if (type === 'user') return 'message-card user-verified';
    return 'message-card unverified';
  };

  const getBadgeClass = () => {
    if (type === 'owner' || type === 'user') return 'verified-badge';
    return 'unverified-badge';
  };

  return (
    <div className={getCardClass()}>
      <div className="message-header">
        <img 
          src={`https://images.websim.ai/avatar/${message.username}`} 
          alt={message.username} 
          className="user-avatar" 
        />
        <span className="username">{message.username}</span>
        <span className="timestamp">
          {new Date(message.created_at).toLocaleString()}
        </span>
        <span className={getBadgeClass()}>
          {getBadgeText()}
        </span>
      </div>
      <div className="message-content">
        {message.message}
      </div>
    </div>
  );
};

const PostsTab = ({ ownerVerifiedMessages }) => (
  <div className="message-list">
    <h2>Verified Posts</h2>
    {ownerVerifiedMessages.length === 0 ? (
      <p>No verified posts yet.</p>
    ) : (
      [...ownerVerifiedMessages].reverse().map(msg => (
        <MessageCard key={msg.id} message={msg} type="owner" />
      ))
    )}
  </div>
);

const CommunityTab = ({ userVerifiedMessages, unverifiedMessages }) => (
  <div className="message-list">
    <h2>Community Posts</h2>
    
    {userVerifiedMessages.length > 0 && (
      <>
        <h3>User Verified Posts</h3>
        {[...userVerifiedMessages].reverse().map(msg => (
          <MessageCard key={msg.id} message={msg} type="user" />
        ))}
      </>
    )}
    
    <h3>Unverified Posts</h3>
    {unverifiedMessages.length === 0 ? (
      <p>No unverified posts.</p>
    ) : (
      [...unverifiedMessages].reverse().map(msg => (
        <MessageCard key={msg.id} message={msg} type="unverified" />
      ))
    )}
  </div>
);

const PinInput = ({ hasStoredKeys, pin, setPin, confirmPin, setConfirmPin, pinError, keyGenerating, unlockPrivateKey, generateKeyPair, setShowPinInput }) => (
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
        autoComplete="off"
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
          autoComplete="off"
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
);

const SignFormOwner = ({ handleFileUpload, fileError, selectedFile, message, setMessage, error, handleSign }) => (
  <div className="form-container">
    <h2>Sign a New Post</h2>
    
    <div>
      <label htmlFor="privateKeyFile">Your Private Key (PEM format):</label>
      <div className="file-upload">
        <input 
          type="file" 
          id="privateKeyFile"
          accept=".pem" 
          onChange={(e) => handleFileUpload(e.target.files[0])} 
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
        autoComplete="off"
      />
    </div>
    
    {error && <div style={{ color: 'red', marginBottom: '10px' }}>{error}</div>}
    
    <button onClick={handleSign}>Sign and Post</button>
  </div>
);

const SignFormUser = ({ hasStoredKeys, showPinInput, privateKey, setShowPinInput, handleFileUpload, fileError, selectedFile, handlePublicKeyUpload, publicKeyError, selectedPublicKeyFile, message, setMessage, error, handleSign }) => (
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
                  onChange={(e) => handleFileUpload(e.target.files[0])} 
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
                  onChange={(e) => handlePublicKeyUpload(e.target.files[0])} 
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
            autoComplete="off"
          />
        </div>
        
        {error && <div style={{ color: 'red', marginBottom: '10px' }}>{error}</div>}
        
        <button onClick={handleSign}>Sign and Post</button>
      </>
    )}
  </div>
);