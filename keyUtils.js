// Utility functions for key management
window.encryptWithPin = (data, pin) => {
  const pinHash = Array.from(pin).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  
  let encrypted = '';
  for (let i = 0; i < data.length; i++) {
    const charCode = data.charCodeAt(i) ^ (pinHash % 256);
    encrypted += String.fromCharCode(charCode);
  }
  
  return btoa(encrypted);
};

window.decryptWithPin = (encrypted, pin) => {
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

window.verifySignature = (message, signature, publicKeyPEM) => {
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

window.generateKeyPair = () => {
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

window.handleFileUpload = (file, setFileError, setSelectedFile, setPrivateKey) => {
  setFileError('');
  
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