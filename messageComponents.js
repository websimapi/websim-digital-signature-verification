import React from 'react';

// LivestreamBroadcast component for the page owner to stream video content
export const LivestreamBroadcast = ({ isCreator, publicKeyPEM, privateKey, username }) => {
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [mediaStream, setMediaStream] = React.useState(null);
  const videoRef = React.useRef(null);
  const canvasRef = React.useRef(null);
  const animationRef = React.useRef(null);
  const room = new WebsimSocket();

  // Start screen capture and broadcasting
  const startBroadcast = async () => {
    try {
      // Request screen capture
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: 640,
          height: 480,
          frameRate: 15
        }
      });
      
      setMediaStream(stream);
      setIsStreaming(true);
      
      // Set the stream to the video element
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      
      // Start the frame capture loop
      captureAndSendFrames();
      
      // Handle stream stopping
      stream.getVideoTracks()[0].onended = () => {
        stopBroadcast();
      };
    } catch (error) {
      console.error('Error starting broadcast:', error);
    }
  };
  
  // Stop broadcasting
  const stopBroadcast = () => {
    if (mediaStream) {
      mediaStream.getTracks().forEach(track => track.stop());
    }
    
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    
    setMediaStream(null);
    setIsStreaming(false);
  };
  
  // Capture frames from video and send them to all clients
  const captureAndSendFrames = () => {
    if (!videoRef.current || !canvasRef.current || !isStreaming) return;
    
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    // Draw the current video frame to the canvas
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    // Get the frame as a data URL
    const frameData = canvas.toDataURL('image/jpeg', 0.5);
    
    // Sign the frame data
    const sig = new KJUR.crypto.Signature({ alg: 'SHA256withRSA' });
    try {
      sig.init(privateKey);
      sig.updateString(frameData);
      const signature = sig.sign();
      
      // Broadcast the frame
      room.collection('livestream_frame').create({
        frame: frameData,
        signature: signature,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error signing frame:', error);
    }
    
    // Schedule the next frame capture
    animationRef.current = requestAnimationFrame(captureAndSendFrames);
  };
  
  React.useEffect(() => {
    // Clean up on component unmount
    return () => {
      if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
      }
      
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, []);
  
  // Only render for the page creator
  if (!isCreator) return null;
  
  return (
    <div className="livestream-broadcast">
      <h2>Livestream Broadcast</h2>
      
      {!isStreaming ? (
        <button onClick={startBroadcast}>Start Broadcasting</button>
      ) : (
        <>
          <button onClick={stopBroadcast}>Stop Broadcasting</button>
          <div className="livestream-preview">
            <p>You are currently broadcasting (preview below)</p>
            <video 
              ref={videoRef} 
              width="320" 
              height="240" 
              autoPlay 
              muted
            />
          </div>
        </>
      )}
      
      {/* Hidden canvas for frame capture */}
      <canvas 
        ref={canvasRef} 
        width="640" 
        height="480" 
        style={{ display: 'none' }}
      />
    </div>
  );
};

// LivestreamViewer component for viewing the livestream
export const LivestreamViewer = ({ publicKeyPEM }) => {
  const [currentFrame, setCurrentFrame] = React.useState(null);
  const [lastFrameTime, setLastFrameTime] = React.useState(0);
  const room = new WebsimSocket();
  
  React.useEffect(() => {
    // Subscribe to frame updates
    const unsubscribe = room.collection('livestream_frame')
      .subscribe(frames => {
        if (frames.length === 0) return;
        
        // Get the most recent frame
        const latestFrame = frames.reduce((latest, current) => {
          return current.timestamp > latest.timestamp ? current : latest;
        }, frames[0]);
        
        // Only process frames newer than our last displayed frame
        if (latestFrame.timestamp <= lastFrameTime) return;
        
        // Verify the signature
        try {
          const isVerified = window.verifySignature(
            latestFrame.frame, 
            latestFrame.signature, 
            publicKeyPEM
          );
          
          if (isVerified) {
            setCurrentFrame(latestFrame.frame);
            setLastFrameTime(latestFrame.timestamp);
          } else {
            console.warn('Received unverified frame - ignoring');
          }
        } catch (error) {
          console.error('Error verifying frame:', error);
        }
      });
    
    return () => unsubscribe();
  }, [publicKeyPEM, lastFrameTime]);
  
  if (!currentFrame) {
    return (
      <div className="livestream-viewer">
        <h2>Livestream</h2>
        <div className="livestream-placeholder">
          <p>No active broadcast</p>
        </div>
      </div>
    );
  }
  
  return (
    <div className="livestream-viewer">
      <h2>Livestream</h2>
      <div className="livestream-container">
        <img 
          src={currentFrame} 
          alt="Live broadcast" 
          width="640" 
          height="480" 
        />
      </div>
    </div>
  );
};